import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const assets = [
  "/",
  "/manifest.webmanifest",
  "/krikbuzz.svg",
  "/icon-192.png",
  "/icon-512.png",
  ...readdirSync("dist/assets").map((name) => "/assets/" + name),
];
const worker = readFileSync("worker.js", "utf8");
const hash = createHash("sha256").update(worker);
for (const url of assets)
  hash.update(readFileSync(url === "/" ? "dist/index.html" : "dist" + url));
writeFileSync(
  "dist/sw.js",
  "const assets=" +
    JSON.stringify(assets) +
    ";\nconst version='krikbuzz-" +
    hash.digest("hex").slice(0, 16) +
    "';\n" +
    worker,
);
