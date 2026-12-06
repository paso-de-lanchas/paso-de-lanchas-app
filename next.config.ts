import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  redirects() {
    return [
      {
        source: "/admin/flota/:path*",
        destination: "/superadmin/flota/:path*",
        permanent: true,
      },
      {
        source: "/admin/choferes/:path*",
        destination: "/superadmin/choferes/:path*",
        permanent: true,
      },
      {
        source: "/admin/reportes/:path*",
        destination: "/superadmin/reportes/:path*",
        permanent: true,
      },
      {
        source: "/admin/tarifas/:path*",
        destination: "/superadmin/tarifas/:path*",
        permanent: true,
      },
      {
        source: "/admin/avisos/:path*",
        destination: "/superadmin/avisos/:path*",
        permanent: true,
      },
    ];
  },
};

export default withSerwist(nextConfig);
