import { randomUUID } from "node:crypto";

export async function connectRelay(receive: (payload: string) => void) {
  if (!process.env.REDIS_URL) return null;
  const { createClient } = await import("redis");
  const sender = randomUUID();
  const channel = process.env.REDIS_CHANNEL || "krikbuzz:demo";
  const pub = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,
  });
  const sub = pub.duplicate();
  for (const client of [pub, sub])
    client.on("error", () => console.warn("Redis connection interrupted"));
  await Promise.all([pub.connect(), sub.connect()]);
  await sub.subscribe(channel, (wire) => {
    try {
      const event = JSON.parse(wire);
      if (event.sender !== sender && typeof event.payload === "string")
        receive(event.payload);
    } catch {
      console.warn("Invalid relay event");
    }
  });
  return (payload: string) => {
    if (pub.isReady)
      void pub
        .publish(channel, JSON.stringify({ sender, payload }))
        .catch(() => console.warn("Redis publication failed"));
  };
}
