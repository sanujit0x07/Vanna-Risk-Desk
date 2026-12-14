#!/usr/bin/env bash
# One-shot, after Postgres and the validator are up: schema, registry, demo wallet.
# The validator starts from a fresh ledger every time, so this runs on every `docker compose up`.
set -euo pipefail
cd /app

npm run db:migrate
npm run registry:init -w @riskdesk/worker

# The demo wallet's keypair lives in the shared keys volume, so its address stays the same;
# the web container reads it from there.
npx tsx scripts/demo-wallet.mts | tee /tmp/demo.txt
grep -o 'DEMO_WALLET=[A-Za-z0-9]*' /tmp/demo.txt | tail -1 | cut -d= -f2 > /root/.config/solana/demo_wallet
echo "setup done, demo wallet $(cat /root/.config/solana/demo_wallet)"
