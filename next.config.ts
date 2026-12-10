import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    serverActions: {
      // Fotos: el navegador las reduce antes de enviarlas (src/lib/images/prepare-image.ts) a
      // ≤ 3.5 MB; Vercel corta en 4.5 MB. El 1 MB predeterminado rompía las fotos de cámara.
      bodySizeLimit: "4mb",
    },
  },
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
