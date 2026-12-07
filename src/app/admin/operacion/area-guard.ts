import { assertCanOperateKind, type StaffArea } from "@/domain/auth/staff-area";
import { uuidSchema } from "@/domain/shared/validators";
import { prisma } from "@/infrastructure/db/prisma";
import { getCurrentStaffPost } from "@/lib/auth/auth";

/** Obtiene muelle, computadora y área efectiva del administrador desde la sesión/BD. */
export async function getAdminArea(userId: string): Promise<StaffArea> {
  const post = await getCurrentStaffPost(userId);
  return post.area;
}

/** Verifica en servidor que la salida pertenezca al área del administrador. */
export async function assertDepartureInArea(departureId: string, area: StaffArea): Promise<void> {
  if (!area) return;
  const parsed = uuidSchema().safeParse(departureId);
  if (!parsed.success) return;
  const departure = await prisma.departure.findUnique({
    where: { id: parsed.data },
    select: { vesselKind: true },
  });
  if (departure) {
    assertCanOperateKind(area, departure.vesselKind);
  }
}

/** Verifica en servidor que la embarcación pertenezca al área del administrador. */
export async function assertVesselInArea(vesselId: string, area: StaffArea): Promise<void> {
  if (!area) return;
  const parsed = uuidSchema().safeParse(vesselId);
  if (!parsed.success) return;
  const vessel = await prisma.vessel.findUnique({
    where: { id: parsed.data },
    select: { kind: true },
  });
  if (vessel) {
    assertCanOperateKind(area, vessel.kind);
  }
}
