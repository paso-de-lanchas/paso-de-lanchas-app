import type { DriverPhotoRecord, DriverPhotoRepository } from "@/application/drivers/driver-photo";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";

export class PrismaDriverPhotoRepository implements DriverPhotoRepository {
  async findById(driverId: string): Promise<DriverPhotoRecord | null> {
    return prisma.user.findUnique({
      where: { id: driverId },
      select: { id: true, fullName: true, role: true, deletedAt: true, photoUrl: true },
    });
  }

  async updatePhotoWithAudit(params: {
    driverId: string;
    photoUrl: string | null;
    actorUserId: string;
    action: "DRIVER_PHOTO_UPDATED" | "DRIVER_PHOTO_REMOVED";
    details: Record<string, unknown>;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: params.driverId },
        data: { photoUrl: params.photoUrl },
      });
      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: params.action,
          entity: "user",
          entityId: params.driverId,
          details: params.details,
        }),
      });
    });
  }
}
