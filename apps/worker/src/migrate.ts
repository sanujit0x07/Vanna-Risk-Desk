import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { db } from "./env.js";

const dir = fileURLToPath(new URL("../../../db/migrations/", import.meta.url));

for (const f of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
  await db.query(await readFile(dir + f, "utf8"));
  console.log(`applied ${f}`);
}
await db.end();
