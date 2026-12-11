import { getOnchain, getTokens } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Latest parameters per token, with what the registry holds onchain (null when the RPC is down). */
export async function GET() {
  const tokens = await getTokens();
  const onchain = await getOnchain(tokens.map((t) => t.mint));
  return Response.json({ tokens, onchain });
}
