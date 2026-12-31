import { resolve } from "node:path";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function nextConfig(
  phase: string,
  { defaultConfig }: { defaultConfig: Required<Pick<NextConfig, "pageExtensions">> },
): NextConfig {
  return {
    agentRules: false, // The workspace root owns the sole AGENTS.md.
    trailingSlash: true,
    turbopack: {
      root: resolve(__dirname, "../.."),
    },
    // A runtime 404 still ships client chunks for recognized App Router pages.
    // Only opted-in dev may recognize page.preview.tsx as a route entry.
    ...(phase === PHASE_DEVELOPMENT_SERVER && process.env.DEV_INSPECTION === "1"
      ? { pageExtensions: ["preview.tsx", ...defaultConfig.pageExtensions] }
      : {}),
  };
}
