import { requireRole } from "@/lib/auth/require-role";
import { prisma } from "@/infrastructure/db/prisma";
import { PrismaDepartureRepository } from "@/infrastructure/departures/prisma-departure-repository";
import { OperationClient } from "./operation-client";
import { Suspense } from "react";
import { DockTrips } from "./dock-trips";

interface OperacionPageProps {
  searchParams: Promise<{ dockId?: string }>;
}

export default async function OperacionPage({ searchParams }: OperacionPageProps) {
  const user = await requireRole("ADMIN");
  const params = await searchParams;
  const repo = new PrismaDepartureRepository(prisma);

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { dockId: true },
  });
  const userDockId = dbUser?.dockId ?? null;

  const docks = await repo.listDocks();
  const lockDock = Boolean(userDockId);
  const selectedDockId =
    userDockId ??
    (params.dockId && docks.some((d) => d.id === params.dockId)
      ? params.dockId
      : (docks[0]?.id ?? ""));

  const [vessels, departures, waitlist] = selectedDockId
    ? await Promise.all([
        repo.listEligibleVessels(),
        repo.listDeparturesByDock(selectedDockId),
        repo.listWaitlistByDock(selectedDockId),
      ])
    : [[], [], []];

  const boarding = departures.find((d) => d.status === "BOARDING") ?? null;
  const queued = departures.filter((d) => d.status === "QUEUED");

  return (
    <main className="text-ink mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="text-ink text-2xl font-bold">Operación del muelle</h1>
        <p className="text-ink/70 text-sm">
          Gestión de fila de embarcaciones, apertura/cierre de abordaje y lista de espera.
        </p>
      </div>

      {selectedDockId ? (
        <OperationClient
          docks={docks}
          selectedDockId={selectedDockId}
          lockDock={lockDock}
          vessels={vessels}
          boarding={boarding}
          queued={queued}
          waitlist={waitlist}
        />
      ) : (
        <p className="text-ink/60 text-sm">No hay muelles configurados en el sistema.</p>
      )}
      {lockDock && selectedDockId && (
        <Suspense fallback={<p className="text-ink-muted text-sm">Cargando viajes…</p>}>
          <DockTrips dockId={selectedDockId} />
        </Suspense>
      )}
    </main>
  );
}
