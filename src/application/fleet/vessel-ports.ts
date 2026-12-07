import type { VehicleSpace } from "@/domain/fleet/vehicle-space";
import type { VehicleCapacityInput, VesselKind, VesselStatus } from "@/domain/fleet/vessel";

export interface VesselVehicleCapacityDetail {
  space: VehicleSpace;
  label: string;
  capacity: number;
}

export interface VesselAssignedDriver {
  id: string;
  fullName: string;
  inUse?: boolean;
}

export type VesselActiveDepartureStatus = "QUEUED" | "BOARDING" | "BOARDING_CLOSED" | "IN_TRANSIT";

export interface VesselDetail {
  id: string;
  code: string;
  name: string;
  kind: VesselKind;
  registration: string;
  color: string | null;
  photoUrl: string | null;
  passengerCapacity: number;
  status: VesselStatus;
  createdAt: Date;
  vehicleCapacities: VesselVehicleCapacityDetail[];
  assignedDrivers?: VesselAssignedDriver[];
  inUseByName?: string | null;
  activeDepartureStatus?: VesselActiveDepartureStatus | null;
}

export interface CreateVesselData {
  code: string;
  name: string;
  kind: VesselKind;
  registration: string;
  color: string | null;
  photoUrl: string | null;
  passengerCapacity: number;
  vehicleCapacities: VehicleCapacityInput[];
}

export interface UpdateVesselData extends CreateVesselData {
  id: string;
}

export interface VesselFilters {
  kind?: VesselKind;
  status?: VesselStatus;
}

export interface VesselRepository {
  create(data: CreateVesselData): Promise<VesselDetail>;
  update(data: UpdateVesselData): Promise<VesselDetail>;
  findById(id: string): Promise<VesselDetail | null>;
  list(filters?: VesselFilters): Promise<VesselDetail[]>;
  listUsedCodes?(): Promise<string[]>;
}
