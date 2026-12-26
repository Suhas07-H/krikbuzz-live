import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reserveCloudRequest, cloudChoose } from "../cloud-ai.ts";

test("background budget persists across restarts and does not consume moderation allowance", () => {
  const dir = mkdtempSync(join(tmpdir(), "quota-"));
  const path = join(dir, "usage.db");
  const start = 100_000_000;
  try {
    let db = new DatabaseSync(path);
    for (let i = 0; i < 12; i++) assert.equal(reserveCloudRequest(db, "commentary", start+i*120000), true);
    db.close();
    db = new DatabaseSync(path);
    assert.equal(reserveCloudRequest(db, "commentary", start+12*120000), false);
    assert.equal(reserveCloudRequest(db, "moderation", start+12*120000), true);
    assert.equal(reserveCloudRequest(db, "commentary", start+86400000), true);
    db.close();
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test("cloud requests use server-only auth and reject invalid structured output", async t => {
  const origFetch = globalThis.fetch;
  const savedKey = process.env.GROQ_API_KEY, savedPath = process.env.DB_PATH;
  process.env.GROQ_API_KEY = "test-key";
  process.env.DB_PATH = ":memory:";
  t.after(()=>{
    globalThis.fetch = origFetch;
    if(savedKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = savedKey;
    if(savedPath === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = savedPath;
  });
  let calls=0;
  globalThis.fetch=async (url, init)=>{
    assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
    assert.equal(new Headers(init?.headers).get("Authorization"),"Bearer test-key");
    const body=JSON.parse(String(init?.body));
    assert.equal(body.response_format.json_schema.strict,true);
    return Response.json({choices:[{message:{content:JSON.stringify({decision: ++calls===1?"ALLOW":"INVALID"})}}]});
  };
  assert.deepEqual(await cloudChoose("classify",{}, {decision:["ALLOW","BLOCK"]}, 1000, "moderation"),{decision:"ALLOW"});
  await assert.rejects(cloudChoose("classify",{}, {decision:["ALLOW","BLOCK"]},1000,"moderation"),/Unexpected model output/);
});
