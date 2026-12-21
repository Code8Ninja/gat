import {
  createPublicClient,
  createWalletClient,
  http,
  getContract,
  parseEther,
} from "viem";
import { foundry } from "viem/chains";
import { readFileSync } from "node:fs";
import solc from "solc";
import assert from "node:assert/strict";
const content =
  readFileSync("contracts/Rift.sol", "utf8") +
  `
contract TestCoordinator is Coordinator {
 uint256 serial;
 function requestRandomWords(Request calldata) external returns(uint256){return ++serial;}
 function fulfill(Rift r,uint id,uint word) external {uint[] memory words=new uint[](1);words[0]=word;r.rawFulfillRandomWords(id,words);}
}`;
const compiled = JSON.parse(
  solc.compile(
    JSON.stringify({
      language: "Solidity",
      sources: { "T.sol": { content } },
      settings: {
        evmVersion: "shanghai",
        outputSelection: { "*": { "*": ["abi", "evm.bytecode"] } },
      },
    }),
    {
      import: (path) => ({
        contents: readFileSync("node_modules/" + path, "utf8"),
      }),
    },
  ),
);
const contracts = compiled.contracts["T.sol"];
const params = { chain: foundry, transport: http("http://127.0.0.1:8545") };
const pub = createPublicClient(params),
  w = createWalletClient(params);
const [account, other] = await w.getAddresses();
const client = { public: pub, wallet: w };
const receipt = async (hash) => {
  const r = await pub.waitForTransactionReceipt({ hash: await hash });
  assert.equal(r.status, "success");
  return r;
};
async function deploy(name, args) {
  const { abi, evm } = contracts[name];
  const tx = await receipt(
    w.deployContract({
      abi,
      bytecode: "0x" + evm.bytecode.object,
      args,
      account,
    }),
  );
  return getContract({ address: tx.contractAddress, abi, client });
}
const coord = await deploy("TestCoordinator", []),
  digest = "0x" + "10".repeat(32),
  value = parseEther("0.001");
const nft = await deploy("Rift", [
  coord.address,
  1n,
  digest,
  value,
  digest,
  [3n, 2n, 1n, 1n],
  "ipfs://sample/",
  account,
]);
const buy = () => receipt(nft.write.buyPack({ account, value }));
const result = new Set();
await assert.rejects(receipt(nft.write.buyPack({ account, value: 0n })));
for (let i = 1n; i <= 7n; i++) {
  await buy();
  assert.equal(await nft.read.pending(), i);
  await assert.rejects(buy());
  await assert.rejects(
    receipt(nft.write.rawFulfillRandomWords([i, [12n]], { account })),
  );
  await receipt(coord.write.fulfill([nft.address, i, 17n * i], { account }));
  const index = await nft.read.revealed([i]);
  result.add(index);
  await receipt(coord.write.fulfill([nft.address, i, 0n], { account }));
  assert.equal(index, await nft.read.revealed([i]));
}
assert.equal(result.size, 7);
await assert.rejects(buy());
assert.deepEqual(await nft.read.inventory(), [0n, 0n, 0n, 0n]);
await receipt(nft.write.transferFrom([account, other, 1n], { account }));
assert.equal((await nft.read.ownerOf([1n])).toLowerCase(), other.toLowerCase());
console.log(
  "PASS: price, pending lock, coordinator authorization, idempotence, unique supply, sellout and transfer",
);
