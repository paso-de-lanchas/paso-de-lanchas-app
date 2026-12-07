import type {
  CreateDiscountRequestData,
  DiscountRepository,
  ListAdminDiscountsOptions,
  PendingDiscountItem,
} from "@/application/account/discount-repository";
import type { ManagePendingDiscountRepository } from "@/application/account/manage-pending-discount";
import { uploadValidatedImage } from "@/application/files/file-storage";
import {
  type DiscountRequest,
  type DiscountRequestStatus,
  type DiscountType,
  getMexicoTodayUtcMidnight,
} from "@/domain/account/discount";
import { DomainError } from "@/domain/shared/domain-error";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";
import { prisma } from "@/infrastructure/db/prisma";
import { getFileStorage } from "@/infrastructure/files/file-storage-factory";

export async function savePrivateCredentialFile(file: File): Promise<string> {
  return uploadValidatedImage(getFileStorage(), "credentials", file);
}

export async function deletePrivateCredentialFile(relativePath: string): Promise<void> {
  await getFileStorage().delete(relativePath);
}

export async function readPrivateCredentialFile(
  relativePath: string,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  return getFileStorage().getBuffer(relativePath);
}

interface PrismaDiscountRow {
  id: string;
  userId: string;
  discountType: DiscountType;
  credentialPhotoUrl: string;
  status: DiscountRequestStatus;
  reviewedById: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  validUntil: Date | null;
  createdAt: Date;
}

function mapToDomain(row: PrismaDiscountRow): DiscountRequest {
  return {
    id: row.id,
    userId: row.userId,
    discountType: row.discountType,
    credentialPhotoPath: row.credentialPhotoUrl,
    status: row.status,
    reviewedById: row.reviewedById,
    reviewedAt: row.reviewedAt,
    rejectionReason: row.rejectionReason,
    validUntil: row.validUntil,
    createdAt: row.createdAt,
  };
}

export class PrismaDiscountRepository
  implements DiscountRepository, ManagePendingDiscountRepository
{
  async findLatestByUserId(userId: string): Promise<DiscountRequest | null> {
    const row = await prisma.discountRequest.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return row ? mapToDomain(row) : null;
  }

  async hasPendingByUserId(userId: string): Promise<boolean> {
    const count = await prisma.discountRequest.count({
      where: { userId, status: "PENDING" },
    });
    return count > 0;
  }

  async findById(requestId: string): Promise<DiscountRequest | null> {
    const row = await prisma.discountRequest.findUnique({
      where: { id: requestId },
    });
    return row ? mapToDomain(row) : null;
  }

  async listPending(): Promise<PendingDiscountItem[]> {
    const rows = await prisma.discountRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: {
        user: {
          select: {
            fullName: true,
            email: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      ...mapToDomain(row),
      passengerName: row.user.fullName,
      passengerEmail: row.user.email,
    }));
  }

  async listAllForAdmin(options?: ListAdminDiscountsOptions): Promise<PendingDiscountItem[]> {
    const search = options?.search?.trim();
    const rows = await prisma.discountRequest.findMany({
      where: search
        ? {
            user: {
              OR: [
                { fullName: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
              ],
            },
          }
        : undefined,
      orderBy: [{ createdAt: "desc" }],
      take: 150,
      include: {
        user: { select: { fullName: true, email: true } },
        reviewedBy: { select: { fullName: true } },
      },
    });

    return rows.map((row) => ({
      ...mapToDomain(row),
      passengerName: row.user.fullName,
      passengerEmail: row.user.email,
      reviewedByName: row.reviewedBy?.fullName ?? null,
    }));
  }

  async create(data: CreateDiscountRequestData): Promise<DiscountRequest> {
    const row = await prisma.discountRequest.create({
      data: {
        userId: data.userId,
        discountType: data.discountType,
        credentialPhotoUrl: data.credentialPhotoPath,
        status: "PENDING",
      },
    });
    return mapToDomain(row);
  }

  async approve(
    requestId: string,
    adminId: string,
    validUntil: Date,
    reviewedAt: Date,
  ): Promise<DiscountRequest> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.discountRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: {
          status: "APPROVED",
          reviewedById: adminId,
          reviewedAt,
          validUntil,
          rejectionReason: null,
        },
      });

      if (updated.count === 0) {
        throw new DomainError(
          "DISCOUNT_ALREADY_REVIEWED",
          "Esta solicitud ya fue revisada anteriormente.",
        );
      }

      const row = await tx.discountRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: adminId,
          action: "DISCOUNT_APPROVED",
          entity: "discount_requests",
          entityId: requestId,
          details: {
            passengerId: row.userId,
            discountType: row.discountType,
            validUntil: validUntil.toISOString().slice(0, 10),
          },
        }),
      });

      return mapToDomain(row);
    });
  }

  async reject(
    requestId: string,
    adminId: string,
    rejectionReason: string,
    reviewedAt: Date,
  ): Promise<DiscountRequest> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.discountRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: {
          status: "REJECTED",
          reviewedById: adminId,
          reviewedAt,
          rejectionReason,
          validUntil: null,
        },
      });

      if (updated.count === 0) {
        throw new DomainError(
          "DISCOUNT_ALREADY_REVIEWED",
          "Esta solicitud ya fue revisada anteriormente.",
        );
      }

      const row = await tx.discountRequest.findUniqueOrThrow({
        where: { id: requestId },
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: adminId,
          action: "DISCOUNT_REJECTED",
          entity: "discount_requests",
          entityId: requestId,
          details: {
            passengerId: row.userId,
            discountType: row.discountType,
            rejectionReason,
          },
        }),
      });

      return mapToDomain(row);
    });
  }

  async markExpiredBefore(now: Date): Promise<number> {
    const todayMexicoUtc = getMexicoTodayUtcMidnight(now);
    const result = await prisma.discountRequest.updateMany({
      where: {
        status: "APPROVED",
        validUntil: { lt: todayMexicoUtc },
      },
      data: {
        status: "EXPIRED",
      },
    });
    return result.count;
  }

  async findPendingByIdAndOwner(
    requestId: string,
    userId: string,
  ): Promise<DiscountRequest | null> {
    const row = await prisma.discountRequest.findFirst({
      where: { id: requestId, userId, status: "PENDING" },
    });
    return row ? mapToDomain(row) : null;
  }

  async replacePendingCredential(params: {
    requestId: string;
    userId: string;
    newCredentialPhotoPath: string;
  }): Promise<{ previousPhotoPath: string; updated: DiscountRequest }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.discountRequest.findFirst({
        where: { id: params.requestId, userId: params.userId, status: "PENDING" },
      });

      if (!existing) {
        throw new DomainError(
          "DISCOUNT_NOT_PENDING",
          "Tu solicitud ya fue revisada o no existe, por lo que no se puede modificar.",
        );
      }

      const updated = await tx.discountRequest.updateMany({
        where: { id: params.requestId, userId: params.userId, status: "PENDING" },
        data: { credentialPhotoUrl: params.newCredentialPhotoPath },
      });

      if (updated.count === 0) {
        throw new DomainError(
          "DISCOUNT_NOT_PENDING",
          "Tu solicitud ya fue revisada y no se puede modificar.",
        );
      }

      const row = await tx.discountRequest.findUniqueOrThrow({
        where: { id: params.requestId },
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.userId,
          action: "DISCOUNT_CREDENTIAL_UPDATED",
          entity: "discount_requests",
          entityId: params.requestId,
          details: { discountType: row.discountType },
        }),
      });

      return {
        previousPhotoPath: existing.credentialPhotoUrl,
        updated: mapToDomain(row),
      };
    });
  }

  async withdrawPending(params: {
    requestId: string;
    userId: string;
  }): Promise<{ removedPhotoPath: string }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.discountRequest.findFirst({
        where: { id: params.requestId, userId: params.userId, status: "PENDING" },
      });

      if (!existing) {
        throw new DomainError(
          "DISCOUNT_NOT_PENDING",
          "Tu solicitud ya fue revisada o no existe, por lo que no se puede retirar.",
        );
      }

      const deleted = await tx.discountRequest.deleteMany({
        where: { id: params.requestId, userId: params.userId, status: "PENDING" },
      });

      if (deleted.count === 0) {
        throw new DomainError(
          "DISCOUNT_NOT_PENDING",
          "Tu solicitud ya fue revisada y no se puede retirar.",
        );
      }

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.userId,
          action: "DISCOUNT_REQUEST_WITHDRAWN",
          entity: "discount_requests",
          entityId: params.requestId,
          details: { discountType: existing.discountType },
        }),
      });

      return { removedPhotoPath: existing.credentialPhotoUrl };
    });
  }
}
