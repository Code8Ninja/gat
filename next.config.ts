import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@orao-network/solana-vrf",
    "@anchor-lang/core",
    "@solana/web3.js",
    "@metaplex-foundation/mpl-core-candy-machine",
    "@metaplex-foundation/mpl-core",
    "@metaplex-foundation/umi-bundle-defaults",
  ],
};

export default nextConfig;
