import { areaLabel, type StaffArea } from "@/domain/auth/staff-area";
import { DomainError } from "@/domain/shared/domain-error";

import type { StaffRepository } from "./ports";
import { vesselScopeInputSchema } from "./staff-input";
import { findStaffOrFail, type StaffActor } from "./staff-shared";

/**
 * Cambia el área de operación de un administrador (General / Lanchas / Transbordador).
 * Cierra sus sesiones activas y registra el cambio en la bitácora en la misma transacción.
 */
export function createSetStaffArea(deps: { staff: StaffRepository }) {
  return async function setStaffArea(
    actor: StaffActor,
    staffId: unknown,
    rawArea: unknown,
  ): Promise<StaffArea> {
    const parsedArea = vesselScopeInputSchema.safeParse(rawArea ?? "");
    if (!parsedArea.success) {
      throw new DomainError(
        "INVALID_AREA",
        "Elige un área válida (General, Lanchas o Transbordador).",
      );
    }
    const nextArea = parsedArea.data;
    const account = await findStaffOrFail(deps.staff, staffId);

    if (account.role !== "ADMIN") {
      throw new DomainError(
        "AREA_ONLY_FOR_ADMIN",
        "Solo los administradores tienen área asignada.",
      );
    }
    if (account.vesselScope === nextArea) {
      throw new DomainError("AREA_UNCHANGED", "El administrador ya tiene esa área.");
    }

    const updated = await deps.staff.setArea(account.id, nextArea, {
      userId: actor.id,
      action: "STAFF_AREA_CHANGED",
      details: {
        from: areaLabel(account.vesselScope),
        to: areaLabel(nextArea),
      },
    });
    if (!updated) {
      throw new DomainError(
        "STAFF_CHANGED",
        "La cuenta cambió mientras tanto. Recarga la pantalla.",
      );
    }
    return nextArea;
  };
}
