import { getReplay } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Latest replay for ?mint=, downsampled for drawing. */
export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get("mint");
  if (!mint) return Response.json({ error: "mint is required" }, { status: 400 });
  const replay = await getReplay(mint);
  return replay ? Response.json(replay) : Response.json({ error: "no replay for this mint" }, { status: 404 });
}
