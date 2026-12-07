"use client";

import { useActionState, useRef, useState } from "react";

import { FormAlert, SuccessBox } from "@/components/form-fields";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { StaffArea } from "@/domain/auth/staff-area";
import type { AccountStatusCode, StaffRole } from "@/domain/staff/staff-rules";

import {
  changeStaffAreaAction,
  changeStaffStatusAction,
  resetStaffPasswordAction,
  type StaffActionState,
  unlockStaffAction,
} from "../actions";
import { TemporaryPasswordBox } from "../temporary-password-box";

const buttonClass =
  "border-line-strong text-ink hover:bg-surface cursor-pointer rounded-xl border bg-white px-4 py-2.5 text-sm font-bold transition-colors disabled:opacity-60";

function Result({ state }: { state: StaffActionState }) {
  return (
    <>
      <FormAlert message={state.error} />
      {state.done && (
        <SuccessBox title="Listo">
          <p>{state.done}</p>
        </SuccessBox>
      )}
    </>
  );
}

interface StaffActionsProps {
  staffId: string;
  email: string;
  role: StaffRole;
  vesselScope: StaffArea;
  status: AccountStatusCode;
  canUnlock: boolean;
}

/** Desactivar/reactivar, cambiar área, desbloquear y restablecer acceso (RF-118, RF-119). */
export function StaffActions({
  staffId,
  email,
  role,
  vesselScope,
  status,
  canUnlock,
}: StaffActionsProps) {
  const [areaState, areaAction, areaPending] = useActionState<StaffActionState, FormData>(
    changeStaffAreaAction.bind(null, staffId),
    {},
  );
  const [statusState, statusAction, statusPending] = useActionState<StaffActionState, FormData>(
    changeStaffStatusAction.bind(null, staffId),
    {},
  );
  const [unlockState, unlockAction, unlockPending] = useActionState<StaffActionState, FormData>(
    unlockStaffAction.bind(null, staffId),
    {},
  );
  const [resetState, resetAction, resetPending] = useActionState<StaffActionState, FormData>(
    resetStaffPasswordAction.bind(null, staffId),
    {},
  );
  const resetFormRef = useRef<HTMLFormElement>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const active = status === "ACTIVE";

  return (
    <section className="flex flex-col gap-5" aria-label="Acciones de la cuenta">
      {role === "ADMIN" && (
        <div className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
          <h2 className="font-heading text-ink text-base font-bold">Área de operación</h2>
          <p className="text-ink-muted text-sm">
            Define si este administrador opera ambas filas o solo Lanchas o Transbordador. Al
            cambiar el área se cierran sus sesiones activas.
          </p>
          <form action={areaAction} className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-[220px] flex-1 flex-col gap-1">
              <label htmlFor={`area-${staffId}`} className="text-ink text-sm font-bold">
                Área
              </label>
              <select
                id={`area-${staffId}`}
                name="vesselScope"
                defaultValue={vesselScope ?? ""}
                className="border-line-strong text-ink focus:border-super min-h-11 rounded-xl border bg-white px-3 text-sm outline-none"
              >
                <option value="">General (Lanchas y Transbordador)</option>
                <option value="BOAT">Lanchas</option>
                <option value="FERRY">Transbordador</option>
              </select>
            </div>
            <button type="submit" disabled={areaPending} className={`${buttonClass} min-h-11`}>
              {areaPending ? "Guardando…" : "Guardar área"}
            </button>
          </form>
          <Result state={areaState} />
        </div>
      )}

      <div className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
        <h2 className="font-heading text-ink text-base font-bold">
          {active ? "Desactivar la cuenta" : "Reactivar la cuenta"}
        </h2>
        <p className="text-ink-muted text-sm">
          {active
            ? "Ya no podrá iniciar sesión y se cerrarán sus sesiones abiertas al instante."
            : "Podrá volver a iniciar sesión con su contraseña."}
        </p>
        <form action={statusAction}>
          <input type="hidden" name="change" value={active ? "DEACTIVATE" : "REACTIVATE"} />
          <button type="submit" disabled={statusPending} className={buttonClass}>
            {active ? "Desactivar cuenta" : "Reactivar cuenta"}
          </button>
        </form>
        <Result state={statusState} />
      </div>

      <div className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
        <h2 className="font-heading text-ink text-base font-bold">Desbloquear</h2>
        <p className="text-ink-muted text-sm">
          {canUnlock
            ? "Borra los intentos fallidos y el bloqueo temporal para que pueda volver a entrar."
            : "No tiene intentos fallidos ni bloqueo."}
        </p>
        {canUnlock && (
          <form action={unlockAction}>
            <button type="submit" disabled={unlockPending} className={buttonClass}>
              Desbloquear cuenta
            </button>
          </form>
        )}
        <Result state={unlockState} />
      </div>

      <div className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
        <h2 className="font-heading text-ink text-base font-bold">Restablecer acceso</h2>
        <p className="text-ink-muted text-sm">
          Cierra sus sesiones abiertas y envía por correo un enlace de un solo uso (30 min) para
          definir una nueva contraseña. Si el correo falla, muestra una contraseña temporal de
          respaldo.
        </p>
        <form ref={resetFormRef} action={resetAction}>
          <input type="hidden" name="email" value={email} />
          <button
            type="button"
            disabled={resetPending}
            onClick={() => setConfirmResetOpen(true)}
            className={buttonClass}
          >
            Restablecer contraseña
          </button>
        </form>
        <ConfirmDialog
          open={confirmResetOpen}
          title="¿Restablecer la contraseña?"
          description={`Se cerrarán las sesiones abiertas de ${email} y se enviará un enlace de un solo uso (30 min) para definir una nueva contraseña.`}
          confirmLabel="Sí, restablecer"
          tone="danger"
          pending={resetPending}
          onConfirm={() => {
            setConfirmResetOpen(false);
            resetFormRef.current?.requestSubmit();
          }}
          onCancel={() => setConfirmResetOpen(false)}
        />
        <Result state={resetState} />
        {resetState.temporaryPassword && (
          <TemporaryPasswordBox
            password={resetState.temporaryPassword}
            email={email}
            emailSent={!!resetState.emailSent}
          />
        )}
      </div>
    </section>
  );
}
