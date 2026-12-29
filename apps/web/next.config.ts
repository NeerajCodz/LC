import { resolve } from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false, // The workspace root owns the sole AGENTS.md.
  trailingSlash: true,
  turbopack: {
    root: resolve(__dirname, "../.."),
  },
};

export default nextConfig;
