#!/usr/bin/env bash
# Start a local validator with risk_registry deployed as an upgradeable program, owned by
# your Solana CLI wallet, plus stand-in mint accounts at the starting tokens' real addresses
# (a plain validator has no mainnet state). The stand-ins' mint authority is your wallet, so
# `spl-token mint` can fund a demo wallet. Same RPC port as Surfpool (8899), so the same
# commands work on both.
#
#   anchor build && scripts/localnet.sh
#
# Surfpool instead (mainnet fork, real mints):  surfpool start   then   anchor deploy
set -euo pipefail
cd "$(dirname "$0")/.."

WALLET="${SOLANA_WALLET:-$HOME/.config/solana/id.json}"
SO=target/deploy/risk_registry.so
[ -f "$SO" ] || { echo "missing $SO: run anchor build first"; exit 1; }
[ -f "$WALLET" ] || solana-keygen new --no-bip39-passphrase --silent -o "$WALLET"

# The address declared in the program (and in the IDL the client reads). The validator loads the
# program there directly, so no program keypair is needed: a fresh clone works as is.
PROGRAM_ID=$(sed -n 's/^declare_id!("\(.*\)");/\1/p' programs/risk_registry/src/lib.rs)
AUTHORITY=$(solana-keygen pubkey "$WALLET")
echo "program $PROGRAM_ID, upgrade authority $AUTHORITY"

MINTS=test-ledger-accounts
npx tsx scripts/mint-accounts.mts "$MINTS" "$AUTHORITY"
ACCOUNTS=()
for f in "$MINTS"/*.json; do
  PUBKEY=$(node -e "process.stdout.write(require('./$f').pubkey)")
  ACCOUNTS+=(--account "$PUBKEY" "$f")
done

exec solana-test-validator --reset --quiet --ledger test-ledger \
  --upgradeable-program "$PROGRAM_ID" "$SO" "$AUTHORITY" \
  "${ACCOUNTS[@]}" \
  "$@"
