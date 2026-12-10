import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { createSerwistRoute } from "@serwist/turbopack";

// Versión de la página sin conexión precargada: cambia en cada despliegue para que el celular
// descargue la nueva. En Vercel no siempre hay `.git`, así que primero se usa su variable.
function resolveRevision(): string {
  const fromVercel = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (fromVercel) return fromVercel;
  const fromGit = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim();
  return fromGit || randomUUID();
}

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    additionalPrecacheEntries: [{ url: "/~offline", revision: resolveRevision() }],
    swSrc: "src/app/sw.ts",
    // esbuild nativo (dependencia de desarrollo); `withSerwist` lo deja fuera del empaquetado.
    useNativeEsbuild: true,
  },
);
