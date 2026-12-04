"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/form-fields";
import type { EffectiveStaffStatus, StaffRole } from "@/domain/staff/staff-rules";

import { EFFECTIVE_STATUS_LABEL, EFFECTIVE_STATUS_STYLE } from "../labels";
import {
  changeStaffStatusAction,
  resetStaffPasswordAction,
  type StaffActionState,
  unlockStaffAction,
} from "./actions";
import { TemporaryPasswordBox } from "./temporary-password-box";

export interface StaffRowView {
  id: string;
  fullName: string;
  email: string;
  role: StaffRole;
  roleLabel: string;
  effectiveStatus: EffectiveStaffStatus;
  canUnlock: boolean;
  isInactive: boolean;
  lastAccessLabel: string;
}

type PendingConfirm = {
  kind: "DEACTIVATE" | "REACTIVATE" | "UNLOCK" | "RESET";
  row: StaffRowView;
} | null;

const btnClass =
  "border-line-strong text-ink hover:bg-surface inline-flex min-h-9 cursor-pointer touch-manipulation items-center rounded-lg border bg-white px-2.5 text-xs font-bold whitespace-nowrap transition-colors disabled:opacity-50";

export function StaffTable({ rows }: { rows: StaffRowView[] }) {
  const [confirm, setConfirm] = useState<PendingConfirm>(null);
  const [feedback, setFeedback] = useState<StaffActionState & { actorLabel?: string }>({});
  const [isPending, startTransition] = useTransition();

  function runConfirmedAction() {
    if (!confirm) return;
    const { kind, row } = confirm;
    startTransition(async () => {
      let result: StaffActionState;
      if (kind === "DEACTIVATE" || kind === "REACTIVATE") {
        const fd = new FormData();
        fd.set("change", kind);
        result = await changeStaffStatusAction(row.id, {}, fd);
      } else if (kind === "UNLOCK") {
        result = await unlockStaffAction(row.id);
      } else {
        const fd = new FormData();
        fd.set("email", row.email);
        result = await resetStaffPasswordAction(row.id, {}, fd);
      }
      setFeedback({ ...result, actorLabel: row.fullName, targetEmail: row.email });
      setConfirm(null);
    });
  }

  if (rows.length === 0) {
    return (
      <p className="border-line text-ink-muted rounded-2xl border bg-white p-8 text-center text-sm">
        No hay cuentas del personal que coincidan con esos filtros.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {confirm && (
        <div
          role="alertdialog"
          aria-label="Confirmar acción sobre la cuenta"
          className="bg-warning-bg text-warning-ink flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#9a5b00]/30 p-3.5 text-sm"
        >
          <p className="font-semibold">
            {confirm.kind === "DEACTIVATE" &&
              `¿Desactivar la cuenta de ${confirm.row.fullName}? Se cerrarán sus sesiones abiertas al instante.`}
            {confirm.kind === "REACTIVATE" &&
              `¿Reactivar la cuenta de ${confirm.row.fullName}? Podrá volver a iniciar sesión.`}
            {confirm.kind === "UNLOCK" &&
              `¿Desbloquear la cuenta de ${confirm.row.fullName} y reiniciar sus intentos fallidos?`}
            {confirm.kind === "RESET" &&
              `¿Restablecer el acceso de ${confirm.row.fullName}? Se cerrarán sus sesiones y se enviará un enlace de un solo uso (30 min).`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={runConfirmedAction}
              disabled={isPending}
              className="bg-super hover:bg-super-hover min-h-9 cursor-pointer rounded-lg px-3.5 text-xs font-bold text-white disabled:opacity-50"
            >
              {isPending ? "Aplicando…" : "Confirmar"}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(null)}
              disabled={isPending}
              className="border-line-strong text-ink min-h-9 cursor-pointer rounded-lg border bg-white px-3 text-xs font-bold"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] border-collapse text-left text-[15px]">
          <thead>
            <tr className="border-line text-ink-muted border-b-2 text-[13px] font-bold">
              <th className="px-2 py-2.5">Persona</th>
              <th className="px-2 py-2.5">Rol</th>
              <th className="px-2 py-2.5">Estado</th>
              <th className="px-2 py-2.5">Último acceso</th>
              <th className="px-2 py-2.5">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {rows.map((row) => {
              const primaryKind = row.canUnlock
                ? "UNLOCK"
                : row.isInactive
                  ? "REACTIVATE"
                  : "DEACTIVATE";
              const primaryLabel =
                primaryKind === "UNLOCK"
                  ? "Desbloquear"
                  : primaryKind === "REACTIVATE"
                    ? "Reactivar"
                    : "Desactivar";

              return (
                <tr key={row.id} className="hover:bg-surface/40">
                  <td className="px-2 py-3">
                    <Link
                      href={`/superadmin/personal/${row.id}`}
                      className="text-ink hover:text-super block font-bold hover:underline"
                    >
                      {row.fullName}
                    </Link>
                    <span className="text-ink-muted block text-[13px]">{row.email}</span>
                  </td>
                  <td className="text-ink px-2 py-3 text-sm">{row.roleLabel}</td>
                  <td className="px-2 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-[13px] font-bold whitespace-nowrap ${EFFECTIVE_STATUS_STYLE[row.effectiveStatus]}`}
                    >
                      {EFFECTIVE_STATUS_LABEL[row.effectiveStatus]}
                    </span>
                  </td>
                  <td className="text-ink-muted px-2 py-3 text-sm tabular-nums">
                    {row.lastAccessLabel}
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setConfirm({ kind: primaryKind, row })}
                        className={btnClass}
                      >
                        {primaryLabel}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setConfirm({ kind: "RESET", row })}
                        className={btnClass}
                      >
                        Restablecer contraseña
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <FormAlert message={feedback.error} />

      {feedback.done && (
        <p
          role="status"
          className="bg-success-bg text-success-ink rounded-[10px] px-3.5 py-2.5 text-sm font-bold"
        >
          {feedback.actorLabel ? `${feedback.actorLabel}: ` : ""}
          {feedback.done}
        </p>
      )}

      {feedback.temporaryPassword && feedback.targetEmail && (
        <TemporaryPasswordBox
          password={feedback.temporaryPassword}
          email={feedback.targetEmail}
          emailSent={!!feedback.emailSent}
        />
      )}
    </div>
  );
}
