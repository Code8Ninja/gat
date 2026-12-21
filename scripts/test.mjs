import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import sharp from "sharp";
import { createHash } from "node:crypto";
const tmp = await mkdtemp("/tmp/rift-"),
  out = tmp + "-out";
const run = () =>
  execFileSync("node", ["scripts/assets.mjs", tmp, out], {
    stdio: ["ignore", "pipe", "pipe"],
  }).toString();
try {
  for (let i = 0; i < 1000; i++) {
    await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 3,
        background: { r: i % 256, g: i >> 8, b: 20 },
      },
    })
      .png()
      .toFile(`${tmp}/${i}.png`);
    await writeFile(
      `${tmp}/${i}.json`,
      JSON.stringify({
        name: `Test ${i}`,
        attributes: [{ trait_type: "Index", value: i }],
      }),
    );
  }
  const first = run();
  console.log(first);
  assert.equal(first, run());
  let text = await readFile(out + "/manifest.json", "utf8"),
    data = JSON.parse(text);
  assert.equal(
    createHash("sha256").update(text).digest("hex"),
    await readFile(out + "/manifest.sha256", "utf8"),
  );
  assert.equal(new Set(data.map((d) => d.hash)).size, 1000);
  for (let i = 0; i < 12; i++) {
    const p = data.filter((d) => d.network * 3 + d.tier === i);
    assert(p.length && p.every((d, i) => d.index === i + 1));
    [75, 20, 4, 1].forEach((w, n) =>
      assert(
        Math.abs(p.filter((d) => d.rank === n).length - (p.length * w) / 100) <=
          1,
      ),
    );
  }
  await writeFile(tmp + "/1.png", await readFile(tmp + "/0.png"));
  assert.throws(run, /Duplicate artwork/);
  console.log(
    "PASS: deterministic manifest, unique artworks, isolated pools, quotas, duplicate rejection",
  );
} finally {
  await rm(tmp, { recursive: true });
  await rm(out, { recursive: true, force: true });
}
