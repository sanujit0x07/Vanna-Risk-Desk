import type { NextConfig } from "next";

const config: NextConfig = {
  // Workspace packages ship TypeScript source with NodeNext-style ".js" imports.
  transpilePackages: ["@riskdesk/engine", "@riskdesk/registry"],
  serverExternalPackages: ["pg"],
  webpack: (cfg) => {
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
