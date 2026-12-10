import { DomainError } from "@/domain/shared/domain-error";
import { unassignDriver } from "@/domain/drivers/driver-assignment";
import { systemClock, type Clock } from "@/application/shared/ports";
import type { DriverAssignmentRepository, DriverAssignmentRecord } from "./ports";

export interface UnassignDriverInput {
  assignmentId: string;
  driverId?: string;
}

export function createUnassignDriver(
  repository: DriverAssignmentRepository,
  clock: Clock = systemClock,
) {
  return async function execute(input: UnassignDriverInput): Promise<DriverAssignmentRecord> {
    const existing = await repository.findAssignmentById(input.assignmentId);
    if (!existing) {
      throw new DomainError("ASSIGNMENT_NOT_FOUND", "La asignación de chofer no existe.");
    }

    if (input.driverId && existing.driverId !== input.driverId) {
      throw new DomainError(
        "ASSIGNMENT_DRIVER_MISMATCH",
        "La asignación no pertenece al chofer indicado.",
      );
    }

    if (existing.unassignedAt !== null) {
      throw new DomainError(
        "ASSIGNMENT_ALREADY_UNASSIGNED",
        "La asignación ya fue retirada previamente.",
      );
    }

    const updated = unassignDriver(existing, clock.now());
    const saved = await repository.updateUnassignedAt(
      existing.id,
      updated.unassignedAt!,
      input.driverId,
    );

    if (!saved) {
      throw new DomainError(
        "ASSIGNMENT_ALREADY_UNASSIGNED",
        "La asignación ya fue retirada previamente.",
      );
    }

    return saved;
  };
}
