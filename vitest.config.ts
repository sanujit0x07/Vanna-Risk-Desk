import { defineConfig } from "vitest/config";

// `npm test`: unit tests only. Tests that need a running validator end in .chain.test.ts
// and run with `npm run test:chain` (see vitest.chain.config.ts).
export default defineConfig({
  test: {
    exclude: ["**/node_modules/**", "**/dist/**", "**/target/**", "**/*.chain.test.ts"],
  },
});
