import type {
  DockServiceOverrideRecord,
  DockServiceRequestRecord,
  ServiceRequestDockSummary,
  ServiceRequestKind,
  ServiceRequestRepository,
  ServiceRequestStatus,
} from "@/application/schedule/ports";
import type { AuditEntry } from "@/application/shared/ports";
import type { ServiceOverrideType } from "@/domain/schedule/service-hours";
import { DomainError } from "@/domain/shared/domain-error";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { auditLogData } from "@/infrastructure/audit/prisma-audit-logger";

import { applyServiceChangeToDocksInTx } from "./apply-service-override";

const requestInclude = {
  requestingDock: { select: { name: true } },
  targetDock: { select: { name: true } },
  requestedBy: { select: { fullName: true } },
  respondedBy: { select: { fullName: true } },
} as const;

type RequestRowWithRelations = Prisma.DockServiceRequestGetPayload<{
  include: typeof requestInclude;
}>;

function toRecord(row: RequestRowWithRelations): DockServiceRequestRecord {
  return {
    id: row.id,
    kind: row.kind as ServiceRequestKind,
    reason: row.reason,
    extraEndsAt: row.extraEndsAt,
    requestingDockId: row.requestingDockId,
    requestingDockName: row.requestingDock.name,
    targetDockId: row.targetDockId,
    targetDockName: row.targetDock.name,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy.fullName,
    status: row.status as ServiceRequestStatus,
    respondedById: row.respondedById,
    respondedByName: row.respondedBy?.fullName ?? null,
    respondedAt: row.respondedAt,
    responseReason: row.responseReason,
    createdAt: row.createdAt,
  };
}

export class PrismaServiceRequestRepository implements ServiceRequestRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listDocks(): Promise<ServiceRequestDockSummary[]> {
    return this.prisma.dock.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    });
  }

  async listActiveOverridesByDock(dockId: string, now: Date): Promise<DockServiceOverrideRecord[]> {
    const rows = await this.prisma.dockServiceOverride.findMany({
      where: {
        dockId,
        startsAt: { lte: now },
        OR: [{ endsAt: null }, { endsAt: { gt: now } }],
      },
      orderBy: { startsAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      dockId: r.dockId,
      type: r.type as ServiceOverrideType,
      reason: r.reason,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      createdById: r.createdById,
    }));
  }

  async createRequestInTx(params: {
    kind: ServiceRequestKind;
    reason: string;
    extraEndsAt: Date | null;
    requestingDockId: string;
    targetDockId: string;
    requestedById: string;
    audit: AuditEntry;
  }): Promise<DockServiceRequestRecord> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.dockServiceRequest.create({
          data: {
            kind: params.kind,
            reason: params.reason,
            extraEndsAt: params.extraEndsAt,
            requestingDockId: params.requestingDockId,
            targetDockId: params.targetDockId,
            requestedById: params.requestedById,
            status: "PENDING",
          },
          include: requestInclude,
        });

        await tx.auditLog.create({
          data: auditLogData({
            ...params.audit,
            entityId: row.id,
          }),
        });

        return row;
      });

      return toRecord(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new DomainError(
          "SERVICE_REQUEST_PENDING",
          "Tu muelle ya tiene una solicitud de servicio pendiente de respuesta.",
        );
      }
      throw error;
    }
  }

  async findRequestById(requestId: string): Promise<DockServiceRequestRecord | null> {
    const row = await this.prisma.dockServiceRequest.findUnique({
      where: { id: requestId },
      include: requestInclude,
    });
    return row ? toRecord(row) : null;
  }

  async cancelRequestInTx(params: {
    requestId: string;
    requestingDockId: string;
    respondedById: string;
    respondedAt: Date;
    audit: AuditEntry;
  }): Promise<DockServiceRequestRecord> {
    const updatedRow = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.dockServiceRequest.updateMany({
        where: {
          id: params.requestId,
          requestingDockId: params.requestingDockId,
          status: "PENDING",
        },
        data: {
          status: "CANCELLED",
          respondedById: params.respondedById,
          respondedAt: params.respondedAt,
        },
      });

      if (updated.count === 0) {
        throw new DomainError(
          "SERVICE_REQUEST_NOT_PENDING",
          "La solicitud ya fue respondida o retirada.",
        );
      }

      await tx.auditLog.create({
        data: auditLogData({
          ...params.audit,
          entityId: params.requestId,
        }),
      });

      const row = await tx.dockServiceRequest.findUnique({
        where: { id: params.requestId },
        include: requestInclude,
      });
      if (!row) {
        throw new DomainError(
          "SERVICE_REQUEST_NOT_FOUND",
          "No se encontró la solicitud de servicio.",
        );
      }
      return row;
    });

    return toRecord(updatedRow);
  }

  async respondRequestInTx(params: {
    requestId: string;
    targetDockId: string;
    accept: boolean;
    responseReason: string | null;
    respondedById: string;
    respondedAt: Date;
    audit: AuditEntry;
  }): Promise<{
    request: DockServiceRequestRecord;
    appliedDockIds: string[];
  }> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{
          id: string;
          kind: string;
          reason: string;
          extra_ends_at: Date | null;
          requesting_dock_id: string;
          target_dock_id: string;
          status: string;
        }>
      >`
        SELECT id, kind, reason, extra_ends_at, requesting_dock_id, target_dock_id, status
        FROM dock_service_requests
        WHERE id = ${params.requestId}::uuid
        FOR UPDATE
      `;

      const row = locked[0];
      if (!row) {
        throw new DomainError(
          "SERVICE_REQUEST_NOT_FOUND",
          "No se encontró la solicitud de servicio.",
        );
      }

      if (row.target_dock_id !== params.targetDockId) {
        throw new DomainError(
          "DOCK_ACCESS_DENIED",
          "Solo el administrador del muelle destino puede responder esta solicitud.",
        );
      }

      if (row.status !== "PENDING") {
        throw new DomainError(
          "SERVICE_REQUEST_ALREADY_ANSWERED",
          "Esta solicitud ya fue respondida o cancelada.",
        );
      }

      const updated = await tx.dockServiceRequest.updateMany({
        where: {
          id: params.requestId,
          targetDockId: params.targetDockId,
          status: "PENDING",
        },
        data: {
          status: params.accept ? "ACCEPTED" : "REJECTED",
          respondedById: params.respondedById,
          respondedAt: params.respondedAt,
          responseReason: params.responseReason,
        },
      });

      if (updated.count === 0) {
        throw new DomainError(
          "SERVICE_REQUEST_ALREADY_ANSWERED",
          "Esta solicitud ya fue respondida por otro administrador.",
        );
      }

      let appliedDockIds: string[] = [];
      if (params.accept) {
        // Se aplica a los dos muelles de la solicitud (solicitante y destino): son los dos
        // extremos del cruce. Los cambios globales del superadmin sí recorren todos los muelles.
        appliedDockIds = [row.requesting_dock_id, row.target_dock_id];
        await applyServiceChangeToDocksInTx(tx, {
          dockIds: appliedDockIds,
          kind: row.kind as ServiceRequestKind,
          reason: row.reason,
          extraEndsAt: row.extra_ends_at,
          now: params.respondedAt,
          actorUserId: params.respondedById,
        });
      }

      await tx.auditLog.create({
        data: auditLogData({
          ...params.audit,
          entityId: params.requestId,
          details: {
            ...(params.audit.details ?? {}),
            kind: row.kind,
            requestingDockId: row.requesting_dock_id,
            targetDockId: row.target_dock_id,
            appliedDockIds,
          },
        }),
      });

      const finalRow = await tx.dockServiceRequest.findUnique({
        where: { id: params.requestId },
        include: requestInclude,
      });
      if (!finalRow) {
        throw new DomainError(
          "SERVICE_REQUEST_NOT_FOUND",
          "No se encontró la solicitud tras responderla.",
        );
      }

      return {
        request: toRecord(finalRow),
        appliedDockIds,
      };
    });
  }

  async listIncomingPendingByDock(dockId: string): Promise<DockServiceRequestRecord[]> {
    const rows = await this.prisma.dockServiceRequest.findMany({
      where: {
        targetDockId: dockId,
        status: "PENDING",
      },
      orderBy: { createdAt: "asc" },
      include: requestInclude,
    });
    return rows.map(toRecord);
  }

  async findOutgoingPendingByDock(dockId: string): Promise<DockServiceRequestRecord | null> {
    const row = await this.prisma.dockServiceRequest.findFirst({
      where: {
        requestingDockId: dockId,
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
      include: requestInclude,
    });
    return row ? toRecord(row) : null;
  }

  async findRecentRejectedByDock(
    dockId: string,
    since: Date,
  ): Promise<DockServiceRequestRecord | null> {
    const row = await this.prisma.dockServiceRequest.findFirst({
      where: {
        requestingDockId: dockId,
        status: "REJECTED",
        respondedAt: { gte: since },
      },
      orderBy: { respondedAt: "desc" },
      include: requestInclude,
    });
    return row ? toRecord(row) : null;
  }

  async applyGlobalServiceChangeInTx(params: {
    kind: ServiceRequestKind;
    reason: string;
    extraEndsAt: Date | null;
    actorUserId: string;
    now: Date;
    auditAction: string;
  }): Promise<{
    dockIds: string[];
    closedCount: number;
    createdOverrideIds: string[];
    cancelledPendingRequestsCount: number;
  }> {
    return this.prisma.$transaction(async (tx) => {
      const docks = await tx.dock.findMany({
        select: { id: true },
        orderBy: { code: "asc" },
      });
      const dockIds = docks.map((d) => d.id);

      const applied = await applyServiceChangeToDocksInTx(tx, {
        dockIds,
        kind: params.kind,
        reason: params.reason,
        extraEndsAt: params.extraEndsAt,
        now: params.now,
        actorUserId: params.actorUserId,
      });

      const cancelledPending = await tx.dockServiceRequest.updateMany({
        where: {
          kind: params.kind,
          status: "PENDING",
        },
        data: {
          status: "CANCELLED",
          respondedById: params.actorUserId,
          respondedAt: params.now,
          responseReason: "Resuelta por el superadministrador",
        },
      });

      await tx.auditLog.create({
        data: auditLogData({
          userId: params.actorUserId,
          action: params.auditAction,
          entity: "dock_service_overrides",
          entityId: applied.createdOverrideIds[0] ?? dockIds[0] ?? null,
          details: {
            scope: "ALL_DOCKS",
            kind: params.kind,
            dockIds,
            reason: params.reason,
            extraEndsAt: params.extraEndsAt ? params.extraEndsAt.toISOString() : null,
            closedCount: applied.closedCount,
            createdOverrideIds: applied.createdOverrideIds,
            cancelledPendingRequestsCount: cancelledPending.count,
            at: params.now.toISOString(),
          },
        }),
      });

      return {
        dockIds,
        closedCount: applied.closedCount,
        createdOverrideIds: applied.createdOverrideIds,
        cancelledPendingRequestsCount: cancelledPending.count,
      };
    });
  }
}
