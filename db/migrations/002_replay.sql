-- Replay backtests: each policy's results over the same history, and the hourly series for the chart.
CREATE TABLE IF NOT EXISTS replay_runs (
  id            bigserial PRIMARY KEY,
  mint          text NOT NULL REFERENCES assets(mint),
  ts            timestamptz NOT NULL DEFAULT now(),
  model_version text NOT NULL,
  market        jsonb NOT NULL,   -- borrower and liquidator assumptions, and where depth came from
  summary       jsonb NOT NULL,   -- one ReplaySummary per policy
  series        jsonb NOT NULL,   -- hourly arrays: ts, price, and per policy open debt / bad debt / LTV / threshold
  inputs_hash   text NOT NULL     -- SHA-256 of the candles, depth, token info and assumptions replayed
);
CREATE INDEX IF NOT EXISTS replay_runs_mint_ts ON replay_runs (mint, ts DESC);
