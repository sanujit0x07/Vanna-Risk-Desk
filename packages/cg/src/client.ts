import { RateLimiter, sleep } from "./limiter.js";
import type { Candle, Holder, Pool, Timeframe, TokenInfo } from "./types.js";

const BASE = "https://pro-api.coingecko.com/api/v3";
const NET = "solana";

export interface CgOptions {
  apiKey: string;
  perMinute?: number;
  fetch?: typeof fetch;
  maxRetries?: number;
}

export class CgError extends Error {
  constructor(public readonly status: number, public readonly path: string, body: string) {
    super(`CoinGecko ${status} on ${path}: ${body.slice(0, 200)}`);
  }
}

/** Strip CoinGecko's "solana_" prefix from a relationship id. */
const addr = (id: string | undefined) => (id ?? "").replace(/^solana_/, "");
const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
/** GeckoTerminal reports authorities as "yes" / "no" (or an address). "no" means revoked. */
const authority = (v: unknown) => (v == null || v === "" || String(v).toLowerCase() === "no" ? null : String(v));

export class CoinGecko {
  private readonly limiter: RateLimiter;
  private readonly f: typeof fetch;
  private readonly maxRetries: number;

  constructor(private readonly opts: CgOptions) {
    if (!opts.apiKey) throw new Error("CG_KEY missing");
    this.limiter = new RateLimiter(opts.perMinute ?? 250);
    this.f = opts.fetch ?? fetch;
    this.maxRetries = opts.maxRetries ?? 4;
  }

  async get<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.set(k, String(v));
    const url = `${BASE}${path}${qs.size ? `?${qs}` : ""}`;

    for (let attempt = 0; ; attempt++) {
      await this.limiter.take();
      const res = await this.f(url, {
        headers: { "x-cg-pro-api-key": this.opts.apiKey, accept: "application/json" },
      });
      if (res.ok) return (await res.json()) as T;

      const body = await res.text();
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= this.maxRetries) throw new CgError(res.status, path, body);
      const ra = res.headers.get("retry-after");
      await sleep(ra !== null && Number.isFinite(Number(ra)) ? Number(ra) * 1000 : 1000 * 2 ** attempt);
    }
  }

  /** Top pools for a mint, deepest first. */
  async tokenPools(mint: string, page = 1): Promise<Pool[]> {
    const r = await this.get<{ data: RawPool[] }>(`/onchain/networks/${NET}/tokens/${mint}/pools`, {
      page,
      sort: "h24_volume_usd_liquidity_desc",
    });
    return r.data.map(toPool).sort((a, b) => b.reserveUsd - a.reserveUsd);
  }

  /** Current state for up to 30 pools in one call. */
  async pools(addresses: string[]): Promise<Pool[]> {
    const out: Pool[] = [];
    for (let i = 0; i < addresses.length; i += 30) {
      const chunk = addresses.slice(i, i + 30).join(",");
      const r = await this.get<{ data: RawPool[] }>(`/onchain/networks/${NET}/pools/multi/${chunk}`);
      out.push(...r.data.map(toPool));
    }
    return out;
  }

  /**
   * Candles for `mint` priced in USD from one pool, oldest first.
   * Pages backwards with before_timestamp until `sinceTs` (unix seconds) or the pool's start.
   */
  async ohlcv(
    pool: string,
    mint: string,
    timeframe: Timeframe,
    sinceTs: number,
    opts: { aggregate?: number; beforeTs?: number } = {},
  ): Promise<Candle[]> {
    const byTs = new Map<number, Candle>();
    let before = opts.beforeTs;

    for (;;) {
      const r = await this.get<RawOhlcv>(`/onchain/networks/${NET}/pools/${pool}/ohlcv/${timeframe}`, {
        aggregate: opts.aggregate ?? 1,
        limit: 1000,
        currency: "usd",
        token: mint,
        before_timestamp: before,
      });
      const rows = r.data?.attributes?.ohlcv_list ?? [];
      if (rows.length === 0) break;

      let oldest = Infinity;
      for (const [ts, o, h, l, c, v] of rows) {
        oldest = Math.min(oldest, ts);
        if (ts >= sinceTs) byTs.set(ts, { ts, o, h, l, c, v });
      }
      if (oldest <= sinceTs || rows.length < 1000) break;
      before = oldest - 1;
    }
    return [...byTs.values()].sort((a, b) => a.ts - b.ts);
  }

  async tokenInfo(mint: string): Promise<TokenInfo> {
    const r = await this.get<{ data: { attributes: Record<string, any> } }>(
      `/onchain/networks/${NET}/tokens/${mint}/info`,
    );
    const a = r.data.attributes;
    return {
      mint,
      symbol: a.symbol ?? "",
      name: a.name ?? "",
      mintAuthority: authority(a.mint_authority),
      freezeAuthority: authority(a.freeze_authority),
      gtScore: num(a.gt_score),
      holdersCount: num(a.holders?.count),
      top10Pct: num(a.holders?.distribution_percentage?.top_10),
    };
  }

  async topHolders(mint: string): Promise<Holder[]> {
    const r = await this.get<{ data: { attributes: { holders: Array<Record<string, any>> } } }>(
      `/onchain/networks/${NET}/tokens/${mint}/top_holders`,
    );
    return (r.data.attributes.holders ?? []).map((h) => ({
      address: h.address,
      pct: Number(h.percentage ?? 0),
    }));
  }

  /** Live USD price per mint, up to 100 mints per call. */
  async prices(mints: string[]): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (let i = 0; i < mints.length; i += 100) {
      const chunk = mints.slice(i, i + 100).join(",");
      const r = await this.get<{ data: { attributes: { token_prices: Record<string, string> } } }>(
        `/onchain/simple/networks/${NET}/token_price/${chunk}`,
      );
      for (const [m, p] of Object.entries(r.data.attributes.token_prices)) out[m] = Number(p);
    }
    return out;
  }
}

interface RawPool {
  attributes: Record<string, any>;
  relationships: Record<string, { data?: { id?: string } }>;
}

interface RawOhlcv {
  data?: { attributes?: { ohlcv_list?: [number, number, number, number, number, number][] } };
}

function toPool(p: RawPool): Pool {
  const a = p.attributes;
  return {
    address: a.address,
    name: a.name,
    dex: p.relationships.dex?.data?.id ?? "unknown",
    baseMint: addr(p.relationships.base_token?.data?.id),
    quoteMint: addr(p.relationships.quote_token?.data?.id),
    reserveUsd: Number(a.reserve_in_usd ?? 0),
    createdAt: a.pool_created_at ?? null,
    priceUsdBase: num(a.base_token_price_usd),
    volume24hUsd: num(a.volume_usd?.h24),
  };
}
