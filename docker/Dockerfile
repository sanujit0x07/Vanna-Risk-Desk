# One image for every Risk Desk service: Node 22 + the Solana CLI (validator, keygen, airdrops)
# + the workspace with the web app built. The registry program is not compiled here: run
# `anchor build` first, so target/deploy/risk_registry.so exists (see the README).
FROM node:22-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl bzip2 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
ENV PATH="/root/.local/share/solana/install/active_release/bin:${PATH}"

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/cg/package.json packages/cg/
COPY packages/engine/package.json packages/engine/
COPY packages/registry/package.json packages/registry/
RUN npm ci

COPY . .
RUN test -f target/deploy/risk_registry.so || (echo "missing target/deploy/risk_registry.so: run anchor build first" && exit 1)
RUN npm run build -w @riskdesk/web
