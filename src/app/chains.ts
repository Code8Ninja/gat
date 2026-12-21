import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { Connection, VersionedTransaction } from "@solana/web3.js";
import {
  createConfig,
  injected,
  connect,
  disconnect,
  switchChain,
  getWalletClient,
} from "@wagmi/core";
import {
  createPublicClient,
  parseAbi,
  http,
  getContract,
  formatEther,
  parseEther,
  parseEventLogs,
  Address,
  Hex,
} from "viem";
import { baseSepolia, polygonAmoy, bscTestnet } from "viem/chains";
import type { Card, ChainAdapter } from "./model";
const pause = () => new Promise((r) => setTimeout(r, 4000));
const abi = parseAbi([
  "function buyPack() payable",
  "function revealed(uint256) view returns (uint256)",
  "function price() view returns(uint256)",
  "function inventory() view returns(uint256[4])",
  "function manifest() view returns(bytes32)",
  "function transferFrom(address,address,uint256)",
  "function balanceOf(address) view returns(uint256)",
  "function tokenOfOwnerByIndex(address,uint256) view returns(uint256)",
  "event Bought(uint256 indexed request,address indexed buyer)",
  "event Revealed(uint256 indexed request,uint256 index)",
]);
async function sol(action: string, fields: object = {}) {
  const r = await fetch("/api/sol", {
    method: "POST",
    body: JSON.stringify({ tier: 0, ...fields, action }),
  });
  const res = await r.json();
  if (!r.ok) throw Error(res.error);
  if (!res) throw Error("Sales offline");
  return res;
}
function phantom(): ChainAdapter {
  const wallet = new PhantomWalletAdapter(),
    rpc = new Connection("https://api.devnet.solana.com", "confirmed");
  let owner = "";
  async function send(data: number[]) {
    if (wallet.publicKey?.toString() !== owner) throw Error("Reconnect wallet");
    const signed = await wallet.signTransaction(
      VersionedTransaction.deserialize(Uint8Array.from(data)),
    );
    return rpc.sendRawTransaction(signed.serialize());
  }
  return {
    recent: () => sol("feed"),
    async connect() {
      if (wallet.readyState === "NotDetected")
        throw Error(
          "Install Phantom, enable Devnet in testnet mode, then reconnect. No payment submitted.",
        );
      await wallet.connect();
      owner = wallet.publicKey!.toString();
      return owner;
    },
    disconnect: () => wallet.disconnect(),
    getPrice: (tier) => sol("price", { tier }),
    async buyPack(tier) {
      const { tx, asset } = await sol("mint", { tier, owner });
      const sig = await send(tx);
      return asset + ":" + sig;
    },
    async watchReveal(id) {
      const [asset, sig] = id.split(":");
      for (let i = 0; i < 24; i++) {
        const result = await rpc.getSignatureStatus(sig, {
          searchTransactionHistory: true,
        });
        if (result.value?.err)
          throw Error("Transaction failed. Network fees may apply.");
        if (result.value?.confirmationStatus === "finalized") {
          const c = await sol("reveal", { asset });
          if (!c.waiting) return c;
        }
        await pause();
      }
      throw Error("Awaiting finalization or VRF; check explorer for bot tax.");
    },
    listCards: () => sol("list", { owner }),
    async transfer(c, to) {
      const { tx } = await sol("transfer", { owner, to, asset: c.id });
      const sig = await send(tx);
      if ((await rpc.confirmTransaction(sig, "finalized")).value.err)
        throw Error("Transfer failed; fees may apply.");
    },
  };
}
const chains = [baseSepolia, polygonAmoy, bscTestnet] as const;
export function make(net: number): ChainAdapter {
  if (!net) return phantom();
  const chain = chains[net - 1],
    client = createPublicClient({ chain, transport: http() });
  const config = createConfig({
    chains,
    transports: { 84532: http(), 80002: http(), 97: http() },
    connectors: [injected()],
  });
  let owner: Address;
  const addresses = (process.env.NEXT_PUBLIC_RIFT_ADDRESSES || "")
    .split(";")
    [net - 1]?.split(",") as Address[];
  function contract(tier: number) {
    const address = addresses?.[tier];
    if (!address) throw Error("Testnet not deployed");
    return getContract({ address, abi, client });
  }
  async function wallet() {
    await switchChain(config, { chainId: chain.id });
    const w = await getWalletClient(config, { chainId: chain.id });
    if (w.account.address.toLowerCase() !== owner.toLowerCase())
      throw Error("Reconnect after account change");
    return w;
  }
  async function lookup(tier: number, id: bigint) {
    const nft = contract(tier),
      index = await nft.read.revealed([id]);
    if (!index) return;
    const r = await fetch(
      `/api/catalog?network=${net}&tier=${tier}&index=${index}`,
    );
    const data = await r.json();
    if ("0x" + data.hash !== (await nft.read.manifest()))
      throw Error("Manifest mismatch");
    return {
      ...data.card,
      id: tier + ":" + id,
      url: `${chain.blockExplorers.default.url}/token/${nft.address}?a=${id}`,
    } as Card;
  }
  return {
    async recent() {
      const block = await client.getBlockNumber();
      const logs = await client.getLogs({
        address: addresses,
        event: abi[9],
        fromBlock: block - BigInt(500),
        toBlock: block,
      });
      return logs
        .reverse()
        .slice(0, 6)
        .map((l) => ({
          name: "Revealed #" + l.args.index,
          url: chain.blockExplorers.default.url + "/tx/" + l.transactionHash,
        }));
    },
    async connect() {
      if (!("ethereum" in window))
        throw Error(
          "Install an injected EVM wallet to connect. No payment submitted.",
        );
      const c = await connect(config, { connector: config.connectors[0] });
      owner = c.accounts[0];
      if (c.chainId !== chain.id)
        await switchChain(config, { chainId: chain.id });
      return owner;
    },
    async disconnect() {
      await disconnect(config);
    },
    async getPrice(tier) {
      const c = contract(tier);
      const [price, counts, hash, meta] = await Promise.all([
        c.read.price(),
        c.read.inventory(),
        c.read.manifest(),
        fetch(`/api/catalog?network=${net}&tier=${tier}&index=1`).then((r) =>
          r.json(),
        ),
      ]);
      return {
        price: formatEther(price),
        counts: counts.map(Number),
        hash,
        ready: hash === "0x" + meta.hash && counts.some((n) => n > BigInt(0)),
      };
    },
    async buyPack(tier, pool) {
      const w = await wallet(),
        nft = contract(tier);
      const { request } = await client.simulateContract({
        address: nft.address,
        abi,
        functionName: "buyPack",
        value: parseEther(pool.price),
        account: owner,
      });
      return tier + ":" + (await w.writeContract(request));
    },
    async watchReveal(id) {
      const [t, hash] = id.split(":");
      const tx = await client.waitForTransactionReceipt({
        hash: hash as Hex,
        confirmations: 3,
      });
      if (tx.status !== "success") throw Error("Reverted; only gas charged.");
      const log = parseEventLogs({
        abi,
        logs: tx.logs,
        eventName: "Bought",
      }).find(
        (l) => l.address.toLowerCase() === contract(+t).address.toLowerCase(),
      );
      if (!log || log.args.buyer.toLowerCase() !== owner.toLowerCase())
        throw Error("Receipt mismatch");
      for (let i = 0; i < 30; i++) {
        const c = await lookup(+t, log.args.request);
        if (c) return c;
        await pause();
      }
      throw Error("VRF pending");
    },
    async listCards() {
      const out: Card[] = [];
      for (let t = 0; t < 3; t++) {
        const c = contract(t);
        const n = await c.read.balanceOf([owner]);
        for (let j = 0; j < Number(n); j++) {
          const card = await lookup(
            t,
            await c.read.tokenOfOwnerByIndex([owner, BigInt(j)]),
          );
          if (card) out.push(card);
        }
      }
      return out;
    },
    async transfer(c, to) {
      const [t, id] = c.id.split(":"),
        w = await wallet();
      const { request } = await client.simulateContract({
        address: contract(+t).address,
        abi,
        functionName: "transferFrom",
        args: [owner, to as Address, BigInt(id)],
        account: owner,
      });
      const hash = await w.writeContract(request);
      if (
        (await client.waitForTransactionReceipt({ hash })).status !== "success"
      )
        throw Error("Transfer reverted; gas charged.");
    },
  };
}
