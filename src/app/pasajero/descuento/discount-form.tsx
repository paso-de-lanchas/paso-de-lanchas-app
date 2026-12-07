"use client";

import { useActionState, useState, useTransition } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  type DiscountRequest,
  getDiscountStatusLabel,
  getDiscountTypeLabel,
  isDiscountActive,
} from "@/domain/account/discount";

import {
  type DiscountRequestActionState,
  replaceDiscountCredentialAction,
  submitDiscountRequestAction,
  withdrawDiscountRequestAction,
} from "./actions";

interface DiscountFormProps {
  passengerName: string;
  latestRequest: DiscountRequest | null;
}

function formatDate(date: Date | null): string {
  if (!date) return "Sin definir";
  return new Intl.DateTimeFormat("es-MX", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

export function DiscountForm({ passengerName, latestRequest }: DiscountFormProps) {
  const [state, formAction, isPending] = useActionState<DiscountRequestActionState, FormData>(
    submitDiscountRequestAction,
    { status: "idle" },
  );
  const [replaceState, replaceFormAction, isReplacing] = useActionState<
    DiscountRequestActionState,
    FormData
  >(replaceDiscountCredentialAction, { status: "idle" });
  const [withdrawState, setWithdrawState] = useState<DiscountRequestActionState>({
    status: "idle",
  });
  const [isWithdrawing, startWithdrawTransition] = useTransition();
  const [confirmWithdrawOpen, setConfirmWithdrawOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [replaceFileName, setReplaceFileName] = useState("");
  const [credentialVersion, setCredentialVersion] = useState(0);

  const hasPending = latestRequest?.status === "PENDING";
  const hasActive = latestRequest ? isDiscountActive(latestRequest) : false;
  const canSubmitNew = !hasPending && !hasActive;

  function handleConfirmWithdraw() {
    if (!latestRequest) return;
    startWithdrawTransition(async () => {
      const result = await withdrawDiscountRequestAction(latestRequest.id);
      setWithdrawState(result);
      setConfirmWithdrawOpen(false);
    });
  }

  const activeFeedback =
    withdrawState.status !== "idle"
      ? withdrawState
      : replaceState.status !== "idle"
        ? replaceState
        : state;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-ink-muted text-xs font-medium">Pasajero titular</p>
        <p className="font-heading text-ink text-base font-bold">{passengerName}</p>
      </section>

      {latestRequest && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-ink text-sm font-bold">Estado de solicitud</h2>
            <span className="text-ink rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">
              {getDiscountStatusLabel(latestRequest.status)}
            </span>
          </div>
          <p className="text-ink-muted text-xs">
            Modalidad:{" "}
            <strong className="text-ink">{getDiscountTypeLabel(latestRequest.discountType)}</strong>
          </p>
          <p className="text-ink-muted text-xs">
            Solicitado el:{" "}
            <strong className="text-ink">{formatDate(latestRequest.createdAt)}</strong>
          </p>
          {latestRequest.validUntil && (
            <p className="text-ink-muted text-xs">
              Vigente hasta:{" "}
              <strong className="text-ink">{formatDate(latestRequest.validUntil)}</strong>
            </p>
          )}
          {latestRequest.status === "REJECTED" && latestRequest.rejectionReason && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
              <strong>Motivo del rechazo:</strong> {latestRequest.rejectionReason}
            </p>
          )}
          {(latestRequest.status === "REJECTED" ||
            latestRequest.status === "EXPIRED" ||
            (latestRequest.status === "APPROVED" && !hasActive)) && (
            <p className="text-ink-muted text-xs">
              Puedes enviar una nueva solicitud con una fotografía clara y vigente de tu credencial.
            </p>
          )}
        </section>
      )}

      {activeFeedback.status === "success" && activeFeedback.message && (
        <p
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900"
        >
          {activeFeedback.message}
        </p>
      )}
      {activeFeedback.status === "error" && activeFeedback.message && (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900"
        >
          {activeFeedback.message}
        </p>
      )}

      {canSubmitNew ? (
        <form
          action={formAction}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h2 className="font-heading text-ink text-base font-bold">
            Solicitar tarifa preferencial
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-ink flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 p-3 text-xs font-semibold">
              <input
                type="radio"
                name="discountType"
                value="STUDENT"
                defaultChecked
                className="accent-brand"
              />
              <span>Estudiante</span>
            </label>
            <label className="text-ink flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 p-3 text-xs font-semibold">
              <input type="radio" name="discountType" value="INAPAM" className="accent-brand" />
              <span>INAPAM</span>
            </label>
          </div>
          <div className="space-y-1">
            <label htmlFor="credentialPhoto" className="text-ink block text-xs font-bold">
              Fotografía de credencial vigente (JPG, PNG o WebP, máx. 5 MB)
            </label>
            <input
              id="credentialPhoto"
              name="credentialPhoto"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
              className="text-ink block w-full cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
            />
            {fileName && <p className="text-ink-muted text-[11px]">Archivo: {fileName}</p>}
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="pressable bg-brand hover:bg-brand-hover w-full cursor-pointer rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {isPending ? "Enviando solicitud..." : "Enviar solicitud de descuento"}
          </button>
        </form>
      ) : hasPending && latestRequest ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h2 className="font-heading text-ink text-base font-bold">
              Tu solicitud está en revisión
            </h2>
            <p className="text-ink-muted mt-0.5 text-xs">
              Si la foto salió borrosa o te equivocaste de archivo, puedes reemplazarla o retirar tu
              solicitud mientras no haya sido revisada.
            </p>
          </div>

          <div className="border-line bg-surface overflow-hidden rounded-xl border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/admin/descuentos/${latestRequest.id}/credencial?v=${credentialVersion}`}
              alt="Credencial enviada en tu solicitud pendiente"
              className="max-h-48 w-full object-contain"
            />
          </div>

          <form
            action={async (fd) => {
              await replaceFormAction(fd);
              setReplaceFileName("");
              setCredentialVersion((v) => v + 1);
            }}
            className="space-y-3"
          >
            <input type="hidden" name="requestId" value={latestRequest.id} />
            <div className="space-y-1">
              <label htmlFor="replaceCredentialPhoto" className="text-ink block text-xs font-bold">
                Cambiar fotografía de credencial (JPG, PNG o WebP, máx. 5 MB)
              </label>
              <input
                id="replaceCredentialPhoto"
                name="credentialPhoto"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                required
                onChange={(e) => setReplaceFileName(e.target.files?.[0]?.name ?? "")}
                className="text-ink block w-full cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
              />
              {replaceFileName && (
                <p className="text-ink-muted text-[11px]">Nuevo archivo: {replaceFileName}</p>
              )}
            </div>
            <button
              type="submit"
              disabled={isReplacing || isWithdrawing}
              className="pressable bg-brand hover:bg-brand-hover min-h-11 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              {isReplacing ? "Actualizando foto…" : "Cambiar foto"}
            </button>
          </form>

          <div className="border-line border-t pt-3">
            <button
              type="button"
              disabled={isReplacing || isWithdrawing}
              onClick={() => setConfirmWithdrawOpen(true)}
              className="border-danger-ink/40 text-danger-ink hover:bg-danger-bg min-h-11 w-full cursor-pointer rounded-xl border bg-white px-4 text-sm font-bold transition-colors disabled:opacity-60"
            >
              Retirar solicitud
            </button>
          </div>

          <ConfirmDialog
            open={confirmWithdrawOpen}
            title="¿Retirar tu solicitud de descuento?"
            description="Se eliminará la solicitud pendiente y la fotografía de tu credencial. Después podrás enviar una nueva solicitud cuando quieras."
            confirmLabel="Sí, retirar solicitud"
            cancelLabel="Conservar solicitud"
            tone="danger"
            pending={isWithdrawing}
            onConfirm={handleConfirmWithdraw}
            onCancel={() => setConfirmWithdrawOpen(false)}
          />
        </section>
      ) : (
        <p className="text-ink-muted rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
          Ya cuentas con un descuento aprobado y vigente.
        </p>
      )}
    </div>
  );
}
