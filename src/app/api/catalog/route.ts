import { manifest, card } from "../../inventory";
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const e = (await manifest()).find(
    (r) =>
      r.network === Number(q.get("network")) &&
      r.tier === Number(q.get("tier")) &&
      r.index === Number(q.get("index")),
  );
  if (!e) return new Response(null, { status: 404 });
  return Response.json({
    card: card(e, e.id, ""),
    hash: process.env.MANIFEST_SHA256,
  });
}
