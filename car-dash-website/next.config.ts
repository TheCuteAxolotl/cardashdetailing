import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: "/loyalty/:path*",
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }];
  },
  async redirects() {
    return [
      {
        source: "/services",
        destination: "/car-detailing-packages",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
