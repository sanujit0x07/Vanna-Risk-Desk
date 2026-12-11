-- Risk Desk core tables. Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS assets (
  mint        text PRIMARY KEY,
  symbol      text NOT NULL,
  decimals    smallint NOT NULL,
  kind        text NOT NULL DEFAULT 'token' CHECK (kind IN ('token', 'stable', 'rwa')),
  rwa_id      text,
  added_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pools (
  address      text PRIMARY KEY,
  mint         text NOT NULL REFERENCES assets(mint),
  name         text NOT NULL,
  dex          text NOT NULL,
  base_mint    text NOT NULL,
  quote_mint   text NOT NULL,
  reserve_usd  numeric NOT NULL,
  volume_24h_usd numeric,
  created_at   timestamptz,
  rank         smallint NOT NULL,          -- 1 = deepest pool for this mint
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pools_mint_rank ON pools (mint, rank);

-- Reserve history, so the replay can rebuild pool depth on past days.
CREATE TABLE IF NOT EXISTS pool_reserves (
  pool        text NOT NULL REFERENCES pools(address),
  ts          timestamptz NOT NULL,
  reserve_usd numeric NOT NULL,
  PRIMARY KEY (pool, ts)
);

CREATE TABLE IF NOT EXISTS candles (
  pool       text NOT NULL REFERENCES pools(address),
  timeframe  text NOT NULL CHECK (timeframe IN ('minute', 'hour', 'day')),
  ts         timestamptz NOT NULL,
  o numeric NOT NULL, h numeric NOT NULL, l numeric NOT NULL, c numeric NOT NULL,
  v numeric NOT NULL,
  PRIMARY KEY (pool, timeframe, ts)
);

CREATE TABLE IF NOT EXISTS token_info (
  mint             text PRIMARY KEY REFERENCES assets(mint),
  mint_authority   text,
  freeze_authority text,
  gt_score         numeric,
  holders_count    bigint,
  top10_pct        numeric,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- Every parameter set the engine publishes, with the inputs behind it (audit trail).
CREATE TABLE IF NOT EXISTS snapshots (
  id            bigserial PRIMARY KEY,
  mint          text NOT NULL REFERENCES assets(mint),
  ts            timestamptz NOT NULL DEFAULT now(),
  model_version text NOT NULL,
  inputs        jsonb NOT NULL,
  params        jsonb NOT NULL,
  inputs_hash   text NOT NULL
);
CREATE INDEX IF NOT EXISTS snapshots_mint_ts ON snapshots (mint, ts DESC);

CREATE TABLE IF NOT EXISTS job_runs (
  job        text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ok         boolean,
  detail     text
);
