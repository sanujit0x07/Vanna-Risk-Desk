import { PublicKey } from "@solana/web3.js";
import { getTokens, getWallet } from "@/lib/data";

export const dynamic = "force-dynamic";

/** Balances of the tracked tokens in ?address=. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address") ?? "";
  try {
    new PublicKey(address);
  } catch {
    return Response.json({ error: "That isn't a Solana address." }, { status: 400 });
  }
  const tokens = await getTokens();
  try {
    const holdings = await getWallet(address, tokens.map((t) => t.mint));
    return Response.json({ address, holdings });
  } catch {
    return Response.json({ error: "Couldn't reach the Solana RPC." }, { status: 502 });
  }
}
