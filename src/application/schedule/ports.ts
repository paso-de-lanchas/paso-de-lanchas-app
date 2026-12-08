import type { AuditEntry } from "@/application/shared/ports";
import type {
  ServiceHourWindow,
  ServiceOverrideType,
  ServiceOverrideWindow,
} from "@/domain/schedule/service-hours";

export type ServiceRequestKind = "SUSPEND" | "RESUME" | "EXTRA_ON" | "EXTRA_OFF";
export type ServiceRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";

export interface DockServiceRequestRecord {
  id: string;
  kind: ServiceRequestKind;
  reason: string;
  extraEndsAt: Date | null;
  requestingDockId: string;
  requestingDockName: string;
  targetDockId: string;
  targetDockName: string;
  requestedById: string;
  requestedByName: string;
  status: ServiceRequestStatus;
  respondedById: string | null;
  respondedByName: string | null;
  respondedAt: Date | null;
  responseReason: string | null;
  createdAt: Date;
}

export interface ServiceRequestDockSummary {
  id: string;
  code: string;
  name: string;
}

export interface ServiceRequestRepository {
  listDocks(): Promise<ServiceRequestDockSummary[]>;
  listActiveOverridesByDock(dockId: string, now: Date): Promise<DockServiceOverrideRecord[]>;
  createRequestInTx(params: {
    kind: ServiceRequestKind;
    reason: string;
    extraEndsAt: Date | null;
    requestingDockId: string;
    targetDockId: string;
    requestedById: string;
    audit: AuditEntry;
  }): Promise<DockServiceRequestRecord>;
  findRequestById(requestId: string): Promise<DockServiceRequestRecord | null>;
  cancelRequestInTx(params: {
    requestId: string;
    requestingDockId: string;
    respondedById: string;
    respondedAt: Date;
    audit: AuditEntry;
  }): Promise<DockServiceRequestRecord>;
  respondRequestInTx(params: {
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
  }>;
  listIncomingPendingByDock(dockId: string): Promise<DockServiceRequestRecord[]>;
  findOutgoingPendingByDock(dockId: string): Promise<DockServiceRequestRecord | null>;
  findRecentRejectedByDock(dockId: string, since: Date): Promise<DockServiceRequestRecord | null>;
  applyGlobalServiceChangeInTx(params: {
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
  }>;
}

export interface DockServiceOverrideRecord extends ServiceOverrideWindow {
  id: string;
  dockId: string;
  createdById: string;
}

export interface CreateDockServiceOverrideInput {
  dockId: string;
  type: ServiceOverrideType;
  reason: string;
  startsAt: Date;
  endsAt: Date | null;
  createdById: string;
}

export type ScheduleActorRole = "ADMIN" | "SUPERADMIN";

export interface WeeklyServiceHourInput {
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface ScheduleRepository {
  dockExists?(dockId: string): Promise<boolean>;
  listServiceHoursByDock(dockId: string): Promise<ServiceHourWindow[]>;
  upsertServiceHours?(params: {
    dockId: string;
    hours: WeeklyServiceHourInput[];
    actorUserId: string;
  }): Promise<void>;
  listActiveOverridesByDock(dockId: string, now: Date): Promise<DockServiceOverrideRecord[]>;
  createOverride(input: CreateDockServiceOverrideInput): Promise<DockServiceOverrideRecord>;
  closeActiveOverrides(params: {
    dockId: string;
    type: ServiceOverrideType;
    endedAt: Date;
  }): Promise<number>;
  getMaxBoardingMinutes(): Promise<number>;
}
