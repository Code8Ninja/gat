import { cookies } from "next/headers";
import { db } from "@/db";
import { previews } from "@/db/schema";
import { eq } from "drizzle-orm";
import { samples } from "../../model";
async function session() {
  const jar = await cookies();
  let key = jar.get("rift")?.value;
  if (!key) {
    key = crypto.randomUUID();
    jar.set("rift", key, {
      httpOnly: true,
      sameSite: "strict",
      maxAge: 31536000,
    });
  }
  return key;
}
function fixture(slot: number, tier: number) {
  const card = samples[[1, 2, 0, 3][(slot + tier + 3) % 4]];
  return { ...card, id: card.id + "-D" + (slot + 1) };
}
export async function GET() {
  if (!db)
    return Response.json(
      { error: "Demo storage is not configured (DATABASE_URL is missing)." },
      { status: 503 },
    );
  let key = await session();
  const rows = await db
    .select()
    .from(previews)
    .where(eq(previews.session, key))
    .orderBy(previews.slot);
  return Response.json(rows.map((r) => fixture(r.slot, r.tier)));
}
export async function POST(req: Request) {
  if (!db)
    return Response.json(
      { error: "Demo storage is not configured (DATABASE_URL is missing)." },
      { status: 503 },
    );
  const { slot, tier } = await req.json();
  if (
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= 100 ||
    ![0, 1, 2].includes(tier)
  )
    return new Response(null, { status: 400 });
  const key = await session();
  await db
    .insert(previews)
    .values({ session: key, slot, tier })
    .onConflictDoNothing();
  const rows = await db
    .select()
    .from(previews)
    .where(eq(previews.session, key));
  return Response.json(fixture(slot, rows.find((r) => r.slot === slot)!.tier));
}
