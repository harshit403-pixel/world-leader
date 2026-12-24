import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  async headers() {
    return [{ source: "/flag-sprites/flags-:hash([a-f0-9]{16}).svg", headers: [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ] }];
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
};
export default config;
