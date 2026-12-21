import "dotenv/config";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { mplCore, createCollection } from "@metaplex-foundation/mpl-core";
import {
  mplCandyMachine,
  create,
} from "@metaplex-foundation/mpl-core-candy-machine";
import {
  generateSigner,
  keypairIdentity,
  publicKey,
  sol,
  some,
  none,
} from "@metaplex-foundation/umi";
import { manifest } from "../src/app/inventory";
import { prices, tiers } from "../src/app/model";
import assert from "node:assert/strict";
async function main() {
  const rows = await manifest(),
    tier = Number(process.argv[2]),
    env = process.env;
  assert(
    [0, 1, 2].includes(tier) &&
      env.SEALED_URI &&
      env.CORE_AUTHORITY &&
      env.TREASURY &&
      env.GUARD_KEY &&
      env.MANIFEST_SHA256,
  );
  const umi = createUmi("https://api.devnet.solana.com")
    .use(mplCore())
    .use(mplCandyMachine());
  const secret = (s: string) =>
    umi.eddsa.createKeypairFromSecretKey(Uint8Array.from(JSON.parse(s)));
  umi.use(keypairIdentity(secret(env.CORE_AUTHORITY)));
  const candyMachine = generateSigner(umi),
    collection = generateSigner(umi),
    itemsAvailable = rows.filter((r) => !r.network && r.tier === tier).length;
  assert(itemsAvailable > 0 && env.SOL_DEVNET_ENABLED !== "true");
  const tx = await create(umi, {
    candyMachine,
    collection: collection.publicKey,
    collectionUpdateAuthority: umi.identity,
    itemsAvailable,
    isMutable: true,
    configLineSettings: none(),
    hiddenSettings: some({
      name: "SEALED",
      uri: env.SEALED_URI,
      hash: Buffer.from(env.MANIFEST_SHA256, "hex"),
    }),
    guards: {
      thirdPartySigner: some({ signerKey: secret(env.GUARD_KEY).publicKey }),
      solPayment: some({
        lamports: sol(Number(prices[tier])),
        destination: publicKey(env.TREASURY),
      }),
      botTax: some({ lamports: sol(0.001), lastInstruction: true }),
    },
  });
  console.log({
    tier,
    itemsAvailable,
    collection: collection.publicKey,
    machine: candyMachine.publicKey,
  });
  if (process.argv[3] !== "--send") return;
  const init = await createCollection(umi, {
    collection,
    name: "Riftvault " + tiers[tier],
    uri: env.SEALED_URI,
  }).sendAndConfirm(umi);
  assert.equal(init.result.value.err, null);
  const result = await tx.sendAndConfirm(umi);
  assert.equal(result.result.value.err, null);
  console.log("Devnet confirmed");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
