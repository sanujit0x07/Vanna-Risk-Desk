import { createHash } from "node:crypto";

/** JSON with object keys sorted at every level, so equal data always hashes equal. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && !Number.isFinite(v)) throw new Error(`cannot hash ${v}`);
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}

/** Hex SHA-256 of the canonical JSON: 32 bytes, the size of the registry's inputs_hash. */
export function sha256(v: unknown): string {
  return createHash("sha256").update(canonicalJson(v)).digest("hex");
}
