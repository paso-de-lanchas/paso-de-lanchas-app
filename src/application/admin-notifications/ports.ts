import type { StaffArea } from "@/domain/auth/staff-area";
import type { VesselKind } from "@/domain/fares/fare";

export type AdminNotificationKind =
  "ARRIVAL" | "TRIP_START" | "SEAT_RELEASE" | "QUEUE_EXIT" | "SERVICE_REQUEST";

export interface AdminNotificationItem {
  id: string;
  kind: AdminNotificationKind;
  title: string;
  detail: string;
  createdAtIso: string;
  href: string;
}

export interface AdminNotificationsSnapshot {
  total: number;
  items: AdminNotificationItem[];
}

export interface PendingArrivalRecord {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string | null;
  destinationDockName: string;
  isReturn: boolean;
  createdAt: Date;
}

export interface PendingTripStartRecord {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string | null;
  occupiedSeats: number;
  passengerCapacity: number;
  requestedAt: Date;
}

export interface PendingSeatReleaseRecord {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string | null;
  occupiedSeats: number;
  passengerCapacity: number;
  requestedAt: Date;
}

export interface PendingQueueExitRecord {
  departureId: string;
  vesselCode: string;
  vesselName: string;
  vesselKind: VesselKind;
  driverName: string | null;
  queuePosition: number | null;
  reservedSeatsCount: number;
  requestedAt: Date;
}

export interface PendingServiceRequestRecord {
  requestId: string;
  kind: "SUSPEND" | "RESUME" | "EXTRA_ON" | "EXTRA_OFF";
  reason: string;
  requestingDockName: string;
  requestedByName: string;
  createdAt: Date;
}

export interface AdminNotificationsReader {
  listPendingArrivals(dockId: string): Promise<PendingArrivalRecord[]>;
  listPendingTripStarts(dockId: string): Promise<PendingTripStartRecord[]>;
  listPendingSeatReleases?(dockId: string): Promise<PendingSeatReleaseRecord[]>;
  listPendingQueueExits?(dockId: string): Promise<PendingQueueExitRecord[]>;
  listPendingServiceRequests(dockId: string): Promise<PendingServiceRequestRecord[]>;
}

export interface ListAdminNotificationsInput {
  dockId: string | null;
  area: StaffArea;
}
