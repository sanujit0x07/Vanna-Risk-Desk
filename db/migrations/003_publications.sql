-- Every parameter set sent to the risk_registry program, with the snapshot it came from.
CREATE TABLE IF NOT EXISTS publications (
  id          bigserial PRIMARY KEY,
  mint        text NOT NULL REFERENCES assets(mint),
  snapshot_id bigint NOT NULL REFERENCES snapshots(id),
  ts          timestamptz NOT NULL DEFAULT now(),
  cluster     text NOT NULL,      -- RPC URL it was sent to
  signature   text NOT NULL,
  slot        bigint,
  params      jsonb NOT NULL,     -- what was written: listable, bps values, supply cap, as_of
  inputs_hash text NOT NULL
);
CREATE INDEX IF NOT EXISTS publications_mint_ts ON publications (mint, ts DESC);
