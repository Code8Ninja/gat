export const rarity = ["Common", "Uncommon", "Rare", "Epic"];
export const colors = ["#bdc2da", "#4de5ad", "#4dbaff", "#cd84ff"];
export const networks = [
  "Solana Devnet",
  "Base Sepolia",
  "Polygon Amoy",
  "BNB Testnet",
];
export const tiers = ["Core", "Genesis", "Apex"];
export const prices = ["0.05", "0.15", "0.5"];
export type Card = {
  name: string;
  image: string;
  rank: number;
  id: string;
  network: string;
  traits: string[];
  url?: string;
};
export const samples: Card[] = [
  "Inferno Oni",
  "Violet Ronin",
  "Zero Specter",
  "Jade Wyrm",
].map((name, i) => ({
  name,
  image: `/card${i}.webp`,
  rank: [3, 3, 2, 1][i],
  network: "Demo",
  id: ["0842", "0217", "1094", "0503"][i],
  traits: [
    ["Fire", "Void", "Storm", "Earth"][i],
    ["Oni", "Samurai", "Phantom", "Dragon"][i],
  ],
}));
export type Inventory = {
  counts: number[];
  price: string;
  hash?: string;
  ready: boolean;
};
export interface ChainAdapter {
  recent(): Promise<{ name: string; url: string }[]>;
  connect(): Promise<string>;
  disconnect(): Promise<void>;
  getPrice(tier: number): Promise<Inventory>;
  buyPack(tier: number, inventory: Inventory): Promise<string>;
  watchReveal(id: string): Promise<Card>;
  listCards(): Promise<Card[]>;
  transfer(card: Card, to: string): Promise<void>;
}
