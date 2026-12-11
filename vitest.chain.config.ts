import { defineConfig } from "vitest/config";

// Against a local validator or Surfpool with risk_registry deployed: scripts/localnet.sh first.
export default defineConfig({
  test: {
    include: ["**/*.chain.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**", "**/target/**"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
