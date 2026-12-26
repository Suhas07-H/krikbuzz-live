// Hosted inference is opt-in; local Ollama remains the default.
import { DatabaseSync } from "node:sqlite";

export type CloudPurpose = "commentary" | "recap" | "ask" | "moderation";
const limits: Record<CloudPurpose, number> = {
  commentary: 12, recap: 8, ask: 24, moderation: 36,
};
export const cloudAI = () => process.env.AI_PROVIDER === "groq";

export function reserveCloudRequest(db: DatabaseSync, purpose: CloudPurpose, now = Date.now()) {
  db.exec("CREATE TABLE IF NOT EXISTS cloud_ai_usage(at INTEGER NOT NULL,purpose TEXT NOT NULL); CREATE INDEX IF NOT EXISTS cloud_ai_usage_at ON cloud_ai_usage(at)");
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM cloud_ai_usage WHERE at<=?").run(now - 86400000);
    const recent = Number(db.prepare("SELECT count(*) n FROM cloud_ai_usage WHERE at>?").get(now - 60000)?.n);
    const own = Number(db.prepare("SELECT count(*) n FROM cloud_ai_usage WHERE purpose=?").get(purpose)?.n);
    const all = Number(db.prepare("SELECT count(*) n FROM cloud_ai_usage").get()?.n);
    const last = Number(db.prepare("SELECT coalesce(max(at),0) t FROM cloud_ai_usage WHERE purpose=?").get(purpose)?.t);
    const background = purpose === "commentary" || purpose === "recap";
    const allowed = recent < (background ? 5 : 8) && own < limits[purpose] && all < 80 &&
      (!background || last === 0 || now - last >= (purpose === "commentary" ? 120000 : 600000));
    if (allowed) db.prepare("INSERT INTO cloud_ai_usage VALUES(?,?)").run(now, purpose);
    db.exec("COMMIT");
    return allowed;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

let usageDb: DatabaseSync | undefined;
let retryAfter = 0;
export async function cloudChoose(
  system: string,
  input: unknown,
  fields: Record<string, string[]>,
  timeout: number,
  purpose: CloudPurpose,
) {
  const key = process.env.GROQ_API_KEY;
  if (!key || Date.now() < retryAfter) throw Error("Hosted model unavailable");
  usageDb ??= new DatabaseSync(process.env.DB_PATH || "krikbuzz.db");
  usageDb.exec("PRAGMA busy_timeout=5000");
  if (!reserveCloudRequest(usageDb, purpose)) throw Error("Hosted model quota reserved");
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "qwen/qwen3.8-27b",
      temperature: 0,
      max_completion_tokens: 200,
      reasoning_effort: "none",
      messages: [
        { role: "system", content: system + "\nUse only the allowed values in the supplied JSON schema. Return JSON only." },
        { role: "user", content: JSON.stringify(input) },
      ],
      response_format: { type: "json_schema", json_schema: {
        name: "match_result", strict: true,
        schema: { type: "object", properties: Object.fromEntries(
          Object.entries(fields).map(([name, values]) => [name, { type: "string", enum: values }])
        ), required: Object.keys(fields), additionalProperties: false },
      } },
    }),
  });
  if (!response.ok) {
    if (response.status === 429) retryAfter = Date.now() + Math.max(60, Number(response.headers.get("retry-after")) || 0) * 1000;
    throw Error("Hosted model unavailable");
  }
  const value = JSON.parse((await response.json()).choices?.[0]?.message?.content ?? "");
  for (const [name, values] of Object.entries(fields))
    if (!values.includes(value?.[name])) throw Error("Unexpected model output");
  return value as Record<string, string>;
}
