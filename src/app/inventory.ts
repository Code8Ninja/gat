import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { networks } from "./model";
export type Entry = {
  id: string;
  name: string;
  image: string;
  uri: string;
  rank: number;
  network: number;
  tier: number;
  index: number;
  hash: string;
  attributes: { trait_type: string; value: string | number }[];
};
let cache: Entry[];
export async function manifest() {
  if (cache) return cache;
  const bytes = await readFile("public/manifest.json");
  if (
    !process.env.MANIFEST_SHA256 ||
    createHash("sha256").update(bytes).digest("hex") !==
      process.env.MANIFEST_SHA256
  )
    throw Error("Manifest mismatch");
  const rows: Entry[] = JSON.parse(bytes.toString());
  const keys = new Set<string>(),
    index = new Set<string>();
  for (const r of rows) {
    let key = [r.network, r.tier, r.index].join(":");
    if (
      !r.uri.startsWith("ipfs://") ||
      !r.image.startsWith("ipfs://") ||
      keys.has(r.hash) ||
      index.has(key)
    )
      throw Error("Invalid pool");
    keys.add(r.hash);
    index.add(key);
  }
  cache = rows;
  return rows;
}
export function card(row: Entry, id: string, url: string) {
  return {
    id,
    url,
    name: row.name,
    image: row.image.replace("ipfs://", "https://ipfs.io/ipfs/"),
    network: networks[row.network],
    rank: row.rank,
    traits: row.attributes.map((a) => a.trait_type + ": " + a.value),
  };
}
