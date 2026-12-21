import { Orao, randomnessAccountAddress } from "@orao-network/solana-vrf";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { Keypair, Connection, PublicKey } from "@solana/web3.js";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import {
  createNoopSigner,
  generateSigner,
  publicKey,
  signerIdentity,
  some,
  createSignerFromKeypair,
} from "@metaplex-foundation/umi";
import {
  mplCandyMachine,
  mintV1,
  fetchCandyMachine,
  fetchCandyGuard,
} from "@metaplex-foundation/mpl-core-candy-machine";
import {
  mplCore,
  fetchAsset,
  fetchCollection,
  update,
  transfer,
} from "@metaplex-foundation/mpl-core";
import { db as databaseClient } from "@/db";
import { orders } from "@/db/schema";
import bs58 from "bs58";
import { eq, desc } from "drizzle-orm";
import { manifest, card } from "../../inventory";
import { prices } from "../../model";
const rpc = "https://api.devnet.solana.com";
const json = Response.json.bind(Response);
export async function POST(req: Request) {
  try {
    const { action, owner, tier, asset, to } = await req.json();
    const env = process.env;
    if (action === "price" && env.SOL_DEVNET_ENABLED !== "true")
      return json(null);
    if (env.SOL_DEVNET_ENABLED !== "true" || ![0, 1, 2].includes(tier))
      return json({ error: "Devnet sales disabled" }, { status: 503 });
    const database = databaseClient;
    if (!database)
      return json(
        { error: "Database unavailable (DATABASE_URL is not configured)." },
        { status: 503 },
      );
    const rows = (await manifest()).filter((r) => r.network === 0),
      pool = rows.filter((r) => r.tier === tier);
    const connection = new Connection(rpc, "finalized"),
      umi = createUmi(rpc, { commitment: "finalized" })
        .use(mplCore())
        .use(mplCandyMachine());
    let chosen = tier;
    if (["transfer", "reveal"].includes(action)) {
      const [record] = await database
        .select()
        .from(orders)
        .where(eq(orders.asset, asset));
      if (!record)
        return json(
          { error: "Pack not found. Check your wallet history." },
          { status: 404 },
        );
      chosen = record.tier;
    }
    const collection = publicKey(env.CORE_COLLECTIONS!.split(",")[chosen]),
      machine = publicKey(env.CANDY_MACHINES!.split(",")[chosen]);
    const issuer = Keypair.fromSecretKey(
        Uint8Array.from(JSON.parse(env.CORE_AUTHORITY!)),
      ),
      signer = createSignerFromKeypair(
        umi,
        umi.eddsa.createKeypairFromSecretKey(issuer.secretKey),
      );
    const guard = createSignerFromKeypair(
      umi,
      umi.eddsa.createKeypairFromSecretKey(
        Uint8Array.from(JSON.parse(env.GUARD_KEY!)),
      ),
    );
    const inventory = async () => {
      const used = new Set(
        (
          await database
            .select({ item: orders.item })
            .from(orders)
            .where(eq(orders.tier, tier))
        ).map((o) => o.item),
      );
      return pool.filter((r) => !used.has(r.hash));
    };
    if (action === "price") {
      const available = await inventory();
      return json({
        price: prices[tier],
        counts: [0, 1, 2, 3].map(
          (n) => available.filter((r) => r.rank === n).length,
        ),
        ready: available.length > 0,
        hash: env.MANIFEST_SHA256,
      });
    }
    if (action === "feed") {
      const recent = await database
        .select()
        .from(orders)
        .where(eq(orders.done, 1))
        .orderBy(desc(orders.expiry))
        .limit(6);
      const feed = [];
      for (const o of recent) {
        if (!o.signature) continue;
        const tx = await connection.getTransaction(o.signature, {
          commitment: "finalized",
          maxSupportedTransactionVersion: 0,
        });
        if (
          !tx?.meta ||
          tx.meta.err ||
          !tx.transaction.message.staticAccountKeys.some(
            (k) => k.toBase58() === o.asset,
          )
        )
          continue;
        const r = rows.find((e) => e.hash === o.item);
        if (r)
          feed.push({
            name: r.name,
            url: `https://explorer.solana.com/tx/${o.signature}?cluster=devnet`,
          });
      }
      return json(feed);
    }
    if (action === "list") {
      const results = await database.select().from(orders).where(eq(orders.done, 1));
      const cards = [];
      for (let i = 0; i < results.length; i += 90) {
        const batch = results.slice(i, i + 90);
        const { fetchAllAssetV1 } =
          await import("@metaplex-foundation/mpl-core");
        const data = await fetchAllAssetV1(
          umi,
          batch.map((r) => publicKey(r.asset)),
        );
        for (const a of data) {
          if (action === "list" && a.owner !== owner) continue;
          const row = rows.find((r) => r.uri === a.uri);
          if (row)
            cards.push(
              card(
                row,
                a.publicKey,
                `https://explorer.solana.com/address/${a.publicKey}?cluster=devnet`,
              ),
            );
        }
      }
      return json(cards);
    }
    if (action === "mint" || action === "transfer") {
      const buyer = createNoopSigner(publicKey(owner));
      umi.use(signerIdentity(buyer));
      const block = await umi.rpc.getLatestBlockhash();
      if (action === "transfer") {
        const a = await fetchAsset(umi, publicKey(asset));
        if (a.owner !== owner || a.updateAuthority.address !== collection)
          throw Error();
        const tx = transfer(umi, {
          asset: a,
          collection: await fetchCollection(umi, collection),
          newOwner: publicKey(to),
        })
          .setBlockhash(block)
          .build(umi);
        return json({ tx: Array.from(umi.transactions.serialize(tx)) });
      }
      const cm = await fetchCandyMachine(umi, machine);
      const cg = await fetchCandyGuard(umi, cm.mintAuthority);
      const { solPayment, thirdPartySigner, botTax } = cg.guards;
      if (
        cm.data.hiddenSettings.__option !== "Some" ||
        Buffer.from(cm.data.hiddenSettings.value.hash).toString("hex") !==
          env.MANIFEST_SHA256 ||
        cm.data.hiddenSettings.value.name !== "SEALED" ||
        cg.groups.length ||
        cm.collectionMint !== collection ||
        thirdPartySigner.__option !== "Some" ||
        thirdPartySigner.value.signerKey !== guard.publicKey ||
        botTax.__option !== "Some" ||
        !botTax.value.lastInstruction ||
        botTax.value.lamports.basisPoints > BigInt(1000000) ||
        solPayment.__option !== "Some" ||
        solPayment.value.destination !== env.TREASURY ||
        solPayment.value.lamports.basisPoints !==
          BigInt(Number(prices[tier]) * 1e9)
      )
        throw Error("Invalid guards");
      const [active] = await database
        .select()
        .from(orders)
        .where(eq(orders.active, tier));
      if (active) {
        if (
          (await connection.getBlockHeight()) > active.expiry + 10 &&
          !(await connection.getAccountInfo(new PublicKey(active.asset)))
        )
          await database.delete(orders).where(eq(orders.asset, active.asset));
        else
          return json(
            { error: "Tier busy; a prior mint must settle." },
            { status: 409 },
          );
      }
      if (!(await inventory()).length) throw Error();
      const pack = generateSigner(umi);
      const tx = await mintV1(umi, {
        candyGuard: cm.mintAuthority,
        candyMachine: machine,
        asset: pack,
        collection,
        payer: buyer,
        minter: buyer,
        mintArgs: {
          thirdPartySigner: some({ signer: guard }),
          solPayment: some({ destination: publicKey(env.TREASURY!) }),
        },
      })
        .setBlockhash(block)
        .buildAndSign(umi);
      await database
        .insert(orders)
        .values({
          owner,
          tier,
          active: tier,
          asset: pack.publicKey,
          expiry: Number(block.lastValidBlockHeight),
        });
      return json({
        tx: Array.from(umi.transactions.serialize(tx)),
        asset: pack.publicKey,
      });
    }
    if (action !== "reveal") throw Error();
    const [order] = await database
      .select()
      .from(orders)
      .where(eq(orders.asset, asset));
    if (!order)
      return json(
        { error: "No active mint. Check explorer for fees or bot tax." },
        { status: 404 },
      );
    const seed = new PublicKey(asset).toBuffer();
    if (!(await connection.getAccountInfo(new PublicKey(asset))))
      return json({ waiting: true });
    const a = await fetchAsset(umi, publicKey(asset));
    if (a.updateAuthority.address !== collection) throw Error();
    let item = order.item;
    if (!item) {
      const vrf = new Orao(
        new AnchorProvider(connection, new Wallet(issuer), {
          commitment: "finalized",
        }),
      );
      if (!(await connection.getAccountInfo(randomnessAccountAddress(seed)))) {
        await (await vrf.request(seed)).rpc();
        return json({ waiting: true });
      }
      const word = (
        await vrf.getRandomness(seed, "finalized")
      ).getFulfilledRandomness();
      if (!word) return json({ waiting: true });
      const hex = Buffer.from(word).toString("hex");
      await database.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(orders)
          .where(eq(orders.asset, asset))
          .for("update");
        if (locked.item) {
          item = locked.item;
          return;
        }
        const taken = new Set(
          (
            await tx
              .select({ item: orders.item })
              .from(orders)
              .where(eq(orders.tier, order.tier))
          ).map((r) => r.item),
        );
        const left = rows.filter(
          (r) => r.tier === order.tier && !taken.has(r.hash),
        );
        item = left[Number(BigInt("0x" + hex) % BigInt(left.length))].hash;
        await tx
          .update(orders)
          .set({ item, word: hex })
          .where(eq(orders.asset, asset));
      });
    }
    const entry = rows.find((r) => r.hash === item)!;
    if (a.uri !== entry.uri) {
      if (order.done) throw Error();
      umi.use(signerIdentity(signer));
      const result = await update(umi, {
        asset: a,
        collection: await fetchCollection(umi, collection),
        name: entry.name,
        uri: entry.uri,
      }).sendAndConfirm(umi, { confirm: { commitment: "finalized" } });
      if (!result.result.value.err)
        await database
          .update(orders)
          .set({ signature: bs58.encode(result.signature) })
          .where(eq(orders.asset, asset));
      return json({ waiting: true });
    }
    await database
      .update(orders)
      .set({ active: null, done: 1 })
      .where(eq(orders.asset, asset));
    return json(
      card(
        entry,
        asset,
        `https://explorer.solana.com/address/${asset}?cluster=devnet`,
      ),
    );
  } catch (e) {
    console.error(
      "Solana action failed",
      e instanceof Error ? e.name : "error",
    );
    return json(
      {
        error: "Devnet request unavailable. Check the transaction in Explorer.",
      },
      { status: 503 },
    );
  }
}
