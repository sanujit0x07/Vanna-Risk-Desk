import { describe, expect, it } from "vitest";
import { CoinGecko } from "../src/client.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function mock(handler: (url: URL, init?: RequestInit) => Response) {
  const calls: URL[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    return handler(url, init);
  }) as typeof fetch;
  return { f, calls };
}

describe("CoinGecko client", () => {
  it("sends the key in the header, never in the URL", async () => {
    const { f, calls } = mock((_u, init) => {
      expect((init?.headers as Record<string, string>)["x-cg-pro-api-key"]).toBe("k");
      return json({ data: { attributes: { token_prices: { M: "1.5" } } } });
    });
    const cg = new CoinGecko({ apiKey: "k", fetch: f, perMinute: 6000 });
    expect(await cg.prices(["M"])).toEqual({ M: 1.5 });
    expect(calls[0]!.toString()).not.toContain("k=");
  });

  it("pages OHLCV backwards until the start time and returns oldest first", async () => {
    const hour = 3600;
    const end = 10_000 * hour;
    const page = (before: number) =>
      Array.from({ length: 1000 }, (_, i) => {
        const ts = before - i * hour;
        return [ts, 1, 2, 0.5, 1.5, 100];
      });
    const { f, calls } = mock((u) => {
      const b = u.searchParams.get("before_timestamp");
      const top = b ? Number(b) - (Number(b) % hour) : end;
      return json({ data: { attributes: { ohlcv_list: page(top) } } });
    });
    const cg = new CoinGecko({ apiKey: "k", fetch: f, perMinute: 6000 });
    const since = end - 2159 * hour; // 2,160 hourly candles = 90 days
    const out = await cg.ohlcv("POOL", "MINT", "hour", since);

    expect(calls).toHaveLength(3);
    expect(calls[0]!.searchParams.get("token")).toBe("MINT");
    expect(out).toHaveLength(2160);
    expect(out[0]!.ts).toBe(since);
    expect(out.at(-1)!.ts).toBe(end);
  });

  it("retries 429 and gives up on 401", async () => {
    let n = 0;
    const { f } = mock(() => (++n === 1 ? json({}, 429, { "retry-after": "0" }) : json({ data: [] })));
    const cg = new CoinGecko({ apiKey: "k", fetch: f, perMinute: 6000 });
    expect(await cg.tokenPools("M")).toEqual([]);
    expect(n).toBe(2);

    const bad = new CoinGecko({ apiKey: "k", fetch: mock(() => json({ error: "no" }, 401)).f });
    await expect(bad.tokenPools("M")).rejects.toThrow(/401/);
  });

  it("maps pools and strips the solana_ prefix", async () => {
    const { f } = mock(() =>
      json({
        data: [
          {
            attributes: { address: "P1", name: "WIF / SOL", reserve_in_usd: "5000000", pool_created_at: null },
            relationships: {
              dex: { data: { id: "raydium" } },
              base_token: { data: { id: "solana_WIF" } },
              quote_token: { data: { id: "solana_SOL" } },
            },
          },
        ],
      }),
    );
    const [p] = await new CoinGecko({ apiKey: "k", fetch: f, perMinute: 6000 }).tokenPools("WIF");
    expect(p).toMatchObject({ address: "P1", dex: "raydium", baseMint: "WIF", quoteMint: "SOL", reserveUsd: 5_000_000 });
  });

  it('reads "no" as a revoked authority', async () => {
    const info = (mint: string, freeze: string) =>
      json({ data: { attributes: { symbol: mint, mint_authority: "no", freeze_authority: freeze, holders: { count: 5 } } } });
    const { f } = mock((u) => info(u.pathname.includes("USDC") ? "USDC" : "WIF", u.pathname.includes("USDC") ? "yes" : "no"));
    const cg = new CoinGecko({ apiKey: "k", fetch: f, perMinute: 6000 });
    expect(await cg.tokenInfo("WIF")).toMatchObject({ mintAuthority: null, freezeAuthority: null, holdersCount: 5 });
    expect(await cg.tokenInfo("USDC")).toMatchObject({ mintAuthority: null, freezeAuthority: "yes" });
  });
});
