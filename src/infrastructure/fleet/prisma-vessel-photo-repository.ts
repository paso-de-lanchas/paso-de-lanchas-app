import type { VesselPhotoRecord, VesselPhotoRepository } from "@/application/fleet/vessel-photo";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";

export class PrismaVesselPhotoRepository implements VesselPhotoRepository {
  async findById(vesselId: string): Promise<VesselPhotoRecord | null> {
    return prisma.vessel.findUnique({
      where: { id: vesselId },
      select: { id: true, code: true, name: true, photoUrl: true },
    });
  }

  async updatePhotoWithAudit(params: {
    vesselId: string;
    photoUrl: string | null;
    actorUserId: string;
    action: "VESSEL_PHOTO_UPDATED" | "VESSEL_PHOTO_REMOVED";
    details: Record<string, unknown>;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.vessel.update({
        where: { id: params.vesselId },
        data: { photoUrl: params.photoUrl },
      });
      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: params.action,
          entity: "vessels",
          entityId: params.vesselId,
          details: params.details,
        }),
      });
    });
  }
}
