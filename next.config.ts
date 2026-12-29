import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Floor-plan uploads (image plus original PDF) go through server actions.
    serverActions: { bodySizeLimit: "45mb" },
  },
};

export default nextConfig;
