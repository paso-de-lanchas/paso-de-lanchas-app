"use client";

import { useActionState, useState } from "react";

import type { DockOption } from "@/application/staff/ports";
import { FieldError, FormAlert } from "@/components/form-fields";
import type { StaffArea } from "@/domain/auth/staff-area";
import { DEVICE_NAME_INPUT_PROPS } from "@/domain/shared/input-limits";

import {
  approveDeviceAction,
  changeDeviceAreaAction,
  type DeviceActionState,
  rejectDeviceAction,
  renameDeviceAction,
  revokeDeviceAction,
} from "./actions";

const amberInputClass =
  "h-10 rounded-[10px] border border-[#9a5b00] bg-white px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-[#9a5b00]/40";

const inlineInputClass =
  "border-line-strong text-ink focus:border-super h-9 rounded-lg border bg-white px-2.5 text-sm outline-none";

function Done({ state }: { state: DeviceActionState }) {
  return (
    <>
      <FormAlert message={state.error} />
      {state.done && (
        <p role="status" className="text-success-ink text-xs font-bold">
          {state.done}
        </p>
      )}
    </>
  );
}

interface ApproveFormProps {
  deviceId: string;
  name: string;
  dockId: string | null;
  vesselScope: StaffArea;
  /** La del superadministrador puede ser de oficina; la de un administrador, no. */
  allowOffice: boolean;
  docks: DockOption[];
}

/** Aprobar asignando nombre, muelle y área, o rechazar la solicitud pendiente. */
export function ApproveDeviceForm({
  deviceId,
  name,
  dockId,
  vesselScope,
  allowOffice,
  docks,
}: ApproveFormProps) {
  const [state, approve, approving] = useActionState<DeviceActionState, FormData>(
    approveDeviceAction.bind(null, deviceId),
    {},
  );
  const [rejectState, reject, rejecting] = useActionState<DeviceActionState, FormData>(
    rejectDeviceAction.bind(null, deviceId),
    {},
  );
  const errors = state.fieldErrors ?? {};
  const nameId = `name-${deviceId}`;
  const dockFieldId = `dock-${deviceId}`;
  const areaFieldId = `area-${deviceId}`;

  return (
    <div className="flex flex-col gap-2">
      <form action={approve} className="flex flex-wrap items-end gap-2.5">
        <div className="flex flex-col gap-1">
          <label htmlFor={nameId} className="text-warning-ink text-xs font-bold">
            Nombre
          </label>
          <input
            id={nameId}
            name="name"
            {...DEVICE_NAME_INPUT_PROPS}
            defaultValue={name}
            required
            aria-invalid={!!errors.name}
            aria-describedby={`${nameId}-error`}
            className={`${amberInputClass} w-48`}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={dockFieldId} className="text-warning-ink text-xs font-bold">
            Muelle
          </label>
          <select
            id={dockFieldId}
            name="dockId"
            defaultValue={dockId ?? ""}
            required={!allowOffice}
            aria-invalid={!!errors.dockId}
            aria-describedby={`${dockFieldId}-error`}
            className={amberInputClass}
          >
            {allowOffice ? (
              <option value="">Oficina (sin muelle)</option>
            ) : (
              <option value="" disabled>
                Elige un muelle
              </option>
            )}
            {docks.map((dock) => (
              <option key={dock.id} value={dock.id}>
                {dock.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={areaFieldId} className="text-warning-ink text-xs font-bold">
            Área
          </label>
          <select
            id={areaFieldId}
            name="vesselScope"
            defaultValue={vesselScope ?? ""}
            aria-invalid={!!errors.vesselScope}
            aria-describedby={`${areaFieldId}-error`}
            className={amberInputClass}
          >
            <option value="">General</option>
            <option value="BOAT">Lanchas</option>
            <option value="FERRY">Transbordador</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={approving || rejecting}
            className="pressable h-10 cursor-pointer rounded-[10px] bg-[#1e6b3a] px-4 text-sm font-bold text-white transition-colors hover:bg-[#16532c] disabled:opacity-60"
          >
            {approving ? "Aprobando…" : "Aprobar"}
          </button>
          <button
            type="submit"
            formAction={reject}
            disabled={approving || rejecting}
            className="pressable h-10 cursor-pointer rounded-[10px] border border-[#a32020] bg-white px-4 text-sm font-bold text-[#a32020] transition-colors hover:bg-[#fbe4e4] disabled:opacity-60"
          >
            {rejecting ? "Rechazando…" : "Rechazar"}
          </button>
        </div>
      </form>
      <FieldError id={`${nameId}-error`} message={errors.name} />
      <FieldError id={`${dockFieldId}-error`} message={errors.dockId} />
      <FieldError id={`${areaFieldId}-error`} message={errors.vesselScope} />
      <Done state={state} />
      <Done state={rejectState} />
    </div>
  );
}

/** Renombrar, cambiar área o revocar (con confirmación) una computadora aprobada. */
export function ApprovedDeviceForms({
  deviceId,
  name,
  vesselScope,
  hasDock,
}: {
  deviceId: string;
  name: string;
  vesselScope: StaffArea;
  hasDock: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [editingArea, setEditingArea] = useState(false);
  const [confirmingRevoke, setConfirmingRevoke] = useState(false);

  const [renameState, rename, renaming] = useActionState<DeviceActionState, FormData>(
    renameDeviceAction.bind(null, deviceId),
    {},
  );
  const [areaState, changeArea, changingArea] = useActionState<DeviceActionState, FormData>(
    changeDeviceAreaAction.bind(null, deviceId),
    {},
  );
  const [revokeState, revoke, revoking] = useActionState<DeviceActionState, FormData>(
    revokeDeviceAction.bind(null, deviceId),
    {},
  );
  const nameId = `rename-${deviceId}`;
  const areaId = `change-area-${deviceId}`;

  return (
    <div className="flex flex-col items-end gap-2">
      {!editing && !editingArea && !confirmingRevoke && (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="border-line-strong text-ink hover:bg-surface h-9 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold transition-colors"
          >
            Renombrar
          </button>
          {hasDock && (
            <button
              type="button"
              onClick={() => setEditingArea(true)}
              className="border-line-strong text-ink hover:bg-surface h-9 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold transition-colors"
            >
              Área
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmingRevoke(true)}
            className="h-9 cursor-pointer rounded-lg border border-[#a32020] bg-white px-3 text-xs font-bold text-[#a32020] transition-colors hover:bg-[#fbe4e4]"
          >
            Revocar
          </button>
        </div>
      )}

      {editing && (
        <form action={rename} className="flex flex-wrap items-center justify-end gap-1.5">
          <label htmlFor={nameId} className="sr-only">
            Nuevo nombre
          </label>
          <input
            id={nameId}
            name="name"
            {...DEVICE_NAME_INPUT_PROPS}
            defaultValue={name}
            required
            aria-invalid={!!renameState.fieldErrors?.name}
            aria-describedby={`${nameId}-error`}
            className={`${inlineInputClass} w-44`}
          />
          <button
            type="submit"
            disabled={renaming}
            className="bg-super hover:bg-super-hover h-9 cursor-pointer rounded-lg px-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {renaming ? "Guardando…" : "Guardar"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="border-line-strong text-ink h-9 cursor-pointer rounded-lg border bg-white px-2.5 text-xs font-bold"
          >
            Cancelar
          </button>
        </form>
      )}

      {editingArea && (
        <form action={changeArea} className="flex flex-wrap items-center justify-end gap-1.5">
          <label htmlFor={areaId} className="sr-only">
            Área de la computadora
          </label>
          <select
            id={areaId}
            name="vesselScope"
            defaultValue={vesselScope ?? ""}
            className={inlineInputClass}
          >
            <option value="">General</option>
            <option value="BOAT">Lanchas</option>
            <option value="FERRY">Transbordador</option>
          </select>
          <button
            type="submit"
            disabled={changingArea}
            className="bg-super hover:bg-super-hover h-9 cursor-pointer rounded-lg px-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {changingArea ? "Guardando…" : "Guardar"}
          </button>
          <button
            type="button"
            onClick={() => setEditingArea(false)}
            className="border-line-strong text-ink h-9 cursor-pointer rounded-lg border bg-white px-2.5 text-xs font-bold"
          >
            Cancelar
          </button>
        </form>
      )}

      {confirmingRevoke && (
        <form action={revoke} className="flex flex-wrap items-center justify-end gap-1.5">
          <span className="text-danger-ink text-xs font-bold">¿Cerrar sesiones y revocar?</span>
          <button
            type="submit"
            disabled={revoking}
            className="bg-danger-ink h-9 cursor-pointer rounded-lg px-3 text-xs font-bold text-white disabled:opacity-60"
          >
            {revoking ? "Revocando…" : "Confirmar revocación"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmingRevoke(false)}
            className="border-line-strong text-ink h-9 cursor-pointer rounded-lg border bg-white px-2.5 text-xs font-bold"
          >
            Cancelar
          </button>
        </form>
      )}

      <FieldError id={`${nameId}-error`} message={renameState.fieldErrors?.name} />
      <Done state={renameState} />
      <Done state={areaState} />
      <Done state={revokeState} />
    </div>
  );
}
