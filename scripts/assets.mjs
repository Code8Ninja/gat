import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import sharp from "sharp";
import assert from "node:assert/strict";
const [source, out] = process.argv.slice(2),
  sha = (b) => createHash("sha256").update(b).digest("hex");
const weights = JSON.parse(process.env.RARITIES || "[75,20,4,1]");
assert(
  weights.length === 4 &&
    weights.every((x) => Number.isInteger(x) && x >= 0) &&
    weights.reduce((a, b) => a + b) === 100,
);
const upload = process.argv.includes("--upload");
if (upload) assert(process.env.PINATA_JWT);
await fs.mkdir(`${out}/thumbs`, { recursive: true });
await fs.mkdir(`${out}/metadata`, { recursive: true });
await fs.mkdir(`${out}/cids`, { recursive: true });
const files = (await fs.readdir(source)).sort(),
  json = files.filter((f) => f.endsWith(".json")),
  images = new Map(
    files
      .filter((f) => /\.(webp|png|jpe?g)$/i.test(f))
      .map((f) => [f.replace(/\.[^.]*$/, ""), f]),
  );
assert(
  json.length &&
    images.size === json.length &&
    files.length === json.length * 2,
  "expected paired files only",
);
async function pin(b, name) {
  let key = sha(b);
  if (!upload) return "preview:" + key;
  let path = out + "/cids/" + key;
  try {
    return await fs.readFile(path, "utf8");
  } catch {}
  const body = new FormData();
  body.set("file", new Blob([b]), name);
  body.set("network", "public");
  let res = await fetch("https://uploads.pinata.cloud/v3/files", {
    method: "POST",
    body,
    headers: { Authorization: "Bearer " + process.env.PINATA_JWT },
  });
  assert(res.ok, `Pinata ${res.status}; rerun to resume`);
  const uri = "ipfs://" + (await res.json()).data.cid;
  await fs.writeFile(path + ".tmp", uri);
  await fs.rename(path + ".tmp", path);
  return uri;
}
const seen = new Set(),
  pools = Array.from({ length: 12 }, () => []);
for (const file of json) {
  const id = file.slice(0, -5),
    image = images.get(id);
  assert(image && /^[\w-]+$/.test(id), file);
  const { name, attributes } = JSON.parse(
    await fs.readFile(`${source}/${file}`),
  );
  assert(
    typeof name === "string" &&
      name.trim() &&
      Array.isArray(attributes) &&
      attributes.every(
        (a) =>
          typeof a.trait_type === "string" &&
          a.trait_type.trim() &&
          a.trait_type.toLowerCase() !== "rarity" &&
          ["string", "number"].includes(typeof a.value),
      ),
    file,
  );
  const b = await fs.readFile(`${source}/${image}`),
    s = sharp(b).rotate().ensureAlpha();
  const { data, info } = await s
    .clone()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const hash = sha(`${info.width}x${info.height}:${sha(data)}`);
  assert(!seen.has(hash), `Duplicate artwork ${file}`);
  seen.add(hash);
  await s
    .resize(320, 320, { fit: "inside" })
    .webp()
    .toFile(`${out}/thumbs/${id}.webp`);
  pools[parseInt(hash.slice(0, 8), 16) % 12].push({
    hash,
    id,
    name,
    attributes,
    file: image,
    bytes: sha(b),
  });
}
const rows = [];
for (const [p, items] of pools.entries()) {
  items.sort((a, b) => (a.hash < b.hash ? -1 : 1));
  let start = 0;
  for (let rank = 0; rank < 4; rank++) {
    const end = Math.round(
      (items.length * weights.slice(0, rank + 1).reduce((a, b) => a + b)) / 100,
    );
    for (let j = start; j < end; j++)
      rows.push({
        ...items[j],
        network: Math.floor(p / 3),
        tier: p % 3,
        index: j + 1,
        rank,
      });
    start = end;
  }
}
for (let i = 0; i < rows.length; i += 4)
  await Promise.all(
    rows.slice(i, i + 4).map(async (row) => {
      const { file, id, rank, name, attributes } = row;
      const bytes = await fs.readFile(`${source}/${file}`);
      assert.equal(sha(bytes), row.bytes);
      const image = await pin(bytes, file);
      const meta = JSON.stringify({
        name,
        image,
        attributes: [
          ...attributes,
          {
            trait_type: "Rarity",
            value: ["Common", "Uncommon", "Rare", "Epic"][rank],
          },
        ],
      });
      await fs.writeFile(`${out}/metadata/${id}.json`, meta);
      const uri = await pin(meta, id + ".json");
      Object.assign(row, { image, uri });
      delete row.bytes;
      delete row.file;
    }),
  );
const data = JSON.stringify(rows);
await fs.writeFile(out + "/manifest.json", data);
await fs.writeFile(out + "/manifest.sha256", sha(data));
console.log({
  items: rows.length,
  sha256: sha(data),
  manifest: await pin(data, "manifest.json"),
  pools: pools.map((a) => a.length),
});
