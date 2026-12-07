"use client";

import { ExternalLink } from "lucide-react";
import { useActionState, useMemo, useState } from "react";

import {
  type DiscountRequestStatus,
  type DiscountType,
  getDiscountTypeLabel,
} from "@/domain/account/discount";
import { SHORT_REASON_INPUT_PROPS } from "@/domain/shared/input-limits";

import { type ReviewDiscountActionState, reviewDiscountAction } from "./actions";

export interface AdminDiscountItemView {
  id: string;
  passengerName: string;
  passengerEmail: string;
  discountType: DiscountType;
  status: DiscountRequestStatus;
  createdAtLabel: string;
  validUntilLabel: string | null;
  reviewedAtLabel: string | null;
  reviewedByName: string | null;
  rejectionReason: string | null;
  daysUntilExpiry: number | null;
  expiringSoon: boolean;
}

type StatusFilter = "PENDING" | "APPROVED" | "EXPIRING_SOON" | "CLOSED";
type TypeFilter = "ALL" | DiscountType;

const STATUS_BADGE: Record<DiscountRequestStatus, { label: string; style: string }> = {
  PENDING: { label: "Pendiente", style: "bg-warning-bg text-warning-ink" },
  APPROVED: { label: "Vigente", style: "bg-success-bg text-success-ink" },
  REJECTED: { label: "Rechazada", style: "bg-danger-bg text-danger-ink" },
  EXPIRED: { label: "Vencida", style: "bg-slate-200 text-slate-800" },
};

function addMonthsIso(months: number): string {
  const date = new Date();
  date.setMonth(date.getMonth() + months);
  return date.toISOString().slice(0, 10);
}

function ReviewDetailPanel({ item }: { item: AdminDiscountItemView }) {
  const [state, formAction, isPending] = useActionState<ReviewDiscountActionState, FormData>(
    reviewDiscountAction,
    { status: "idle" },
  );
  const [validUntil, setValidUntil] = useState(() => addMonthsIso(6));

  const badge = STATUS_BADGE[item.status];

  return (
    <article className="border-line space-y-5 rounded-2xl border bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-ink text-xl font-bold">
            {item.passengerName} · {getDiscountTypeLabel(item.discountType)}
          </h2>
          <p className="text-ink-muted text-xs">{item.passengerEmail}</p>
        </div>
        <div className="flex items-center gap-2">
          {item.expiringSoon && item.daysUntilExpiry !== null && (
            <span className="bg-warning-bg text-warning-ink rounded-full px-2.5 py-1 text-xs font-bold tabular-nums">
              Vence en {item.daysUntilExpiry} {item.daysUntilExpiry === 1 ? "día" : "días"}
            </span>
          )}
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${badge.style}`}>
            {badge.label}
          </span>
        </div>
      </div>

      {/* Credencial + metadatos */}
      <div className="grid gap-5 md:grid-cols-12">
        <div className="md:col-span-7">
          <div className="border-line bg-surface relative overflow-hidden rounded-2xl border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/admin/descuentos/${item.id}/credencial`}
              alt={`Credencial de ${item.passengerName}`}
              className="max-h-72 w-full object-contain"
            />
          </div>
          <a
            href={`/api/admin/descuentos/${item.id}/credencial`}
            target="_blank"
            rel="noreferrer"
            className="text-brand-accent hover:text-brand mt-2 inline-flex items-center gap-1 text-xs font-bold hover:underline"
          >
            Abrir credencial en tamaño completo
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        </div>

        <dl className="divide-line divide-y text-sm md:col-span-5">
          <div className="flex justify-between gap-2 py-2.5">
            <dt className="text-ink-muted">Tipo</dt>
            <dd className="text-ink font-bold">{getDiscountTypeLabel(item.discountType)}</dd>
          </div>
          <div className="flex justify-between gap-2 py-2.5">
            <dt className="text-ink-muted">Enviada</dt>
            <dd className="text-ink font-semibold">{item.createdAtLabel}</dd>
          </div>
          {item.validUntilLabel && (
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-ink-muted">Vigente hasta</dt>
              <dd className="text-ink font-bold tabular-nums">{item.validUntilLabel}</dd>
            </div>
          )}
          {item.reviewedAtLabel && (
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-ink-muted">Revisada</dt>
              <dd className="text-ink text-right text-xs font-semibold">
                {item.reviewedAtLabel}
                {item.reviewedByName ? ` · ${item.reviewedByName}` : ""}
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-2 py-2.5">
            <dt className="text-ink-muted">Verifica</dt>
            <dd className="text-ink text-right font-semibold">Nombre, foto y vigencia</dd>
          </div>
        </dl>
      </div>

      {state.message && (
        <div
          role={state.status === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            state.status === "error"
              ? "bg-danger-bg text-danger-ink border-red-300"
              : "bg-success-bg text-success-ink border-emerald-300"
          }`}
        >
          {state.message}
        </div>
      )}

      {item.status === "PENDING" ? (
        <div className="grid gap-4 md:grid-cols-2">
          <form
            action={formAction}
            className="bg-success-bg/70 space-y-3 rounded-2xl border border-emerald-200 p-4"
          >
            <input type="hidden" name="requestId" value={item.id} />
            <input type="hidden" name="decision" value="APPROVE" />
            <h3 className="font-heading text-success-ink text-base font-bold">Aprobar descuento</h3>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Vigencia rápida">
              <button
                type="button"
                onClick={() => setValidUntil(addMonthsIso(6))}
                className="text-success-ink cursor-pointer rounded-full border border-emerald-700/30 bg-white px-3 py-1 text-xs font-bold hover:bg-emerald-50"
              >
                6 meses
              </button>
              <button
                type="button"
                onClick={() => setValidUntil(addMonthsIso(12))}
                className="text-success-ink cursor-pointer rounded-full border border-emerald-700/30 bg-white px-3 py-1 text-xs font-bold hover:bg-emerald-50"
              >
                1 año
              </button>
            </div>

            <div>
              <label
                htmlFor={`validUntil-${item.id}`}
                className="text-success-ink mb-1 block text-xs font-bold"
              >
                Fecha de vencimiento
              </label>
              <input
                id={`validUntil-${item.id}`}
                name="validUntil"
                type="date"
                min="2026-01-01"
                max="2099-12-31"
                required
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="text-ink min-h-10 w-full rounded-xl border border-emerald-400 bg-white px-3 text-sm font-semibold"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="pressable min-h-11 w-full cursor-pointer rounded-xl bg-[#1e6b3a] px-4 text-sm font-bold text-white hover:bg-[#17552e] disabled:opacity-60"
            >
              {isPending ? "Procesando…" : "Aprobar descuento"}
            </button>
          </form>

          <form
            action={formAction}
            className="bg-danger-bg/70 space-y-3 rounded-2xl border border-red-200 p-4"
          >
            <input type="hidden" name="requestId" value={item.id} />
            <input type="hidden" name="decision" value="REJECT" />
            <h3 className="font-heading text-danger-ink text-base font-bold">Rechazar solicitud</h3>

            <div>
              <label
                htmlFor={`reason-${item.id}`}
                className="text-danger-ink mb-1 block text-xs font-bold"
              >
                Motivo del rechazo (obligatorio)
              </label>
              <textarea
                id={`reason-${item.id}`}
                name="rejectionReason"
                rows={3}
                {...SHORT_REASON_INPUT_PROPS}
                placeholder="Ej. La foto está borrosa y no se lee la vigencia"
                required
                className="text-ink w-full rounded-xl border border-red-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="pressable min-h-11 w-full cursor-pointer rounded-xl bg-[#a32020] px-4 text-sm font-bold text-white hover:bg-[#841818] disabled:opacity-60"
            >
              {isPending ? "Procesando…" : "Rechazar solicitud"}
            </button>
          </form>
        </div>
      ) : (
        <div className="bg-surface rounded-2xl p-4 text-sm">
          {item.status === "APPROVED" && (
            <p className="text-success-ink font-semibold">
              Descuento aprobado vigente hasta {item.validUntilLabel}.
            </p>
          )}
          {item.status === "REJECTED" && (
            <p className="text-danger-ink font-semibold">
              Solicitud rechazada. Motivo: «{item.rejectionReason ?? "Sin motivo"}»
            </p>
          )}
          {item.status === "EXPIRED" && (
            <p className="text-ink-muted font-semibold">
              Este descuento venció el {item.validUntilLabel}. El pasajero puede enviar una nueva
              solicitud.
            </p>
          )}
        </div>
      )}
    </article>
  );
}

interface DiscountReviewListProps {
  items: AdminDiscountItemView[];
  searchQuery?: string | null;
}

export function DiscountReviewList({ items, searchQuery = null }: DiscountReviewListProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    if (items.some((i) => i.status === "PENDING")) return "PENDING";
    if (searchQuery) {
      if (items.some((i) => i.status === "APPROVED")) return "APPROVED";
      if (items.some((i) => i.status === "REJECTED" || i.status === "EXPIRED")) return "CLOSED";
    }
    return "PENDING";
  });
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(
    () => items.find((i) => i.status === "PENDING")?.id ?? items[0]?.id ?? null,
  );

  const counts = useMemo(
    () => ({
      PENDING: items.filter((i) => i.status === "PENDING").length,
      APPROVED: items.filter((i) => i.status === "APPROVED").length,
      EXPIRING_SOON: items.filter((i) => i.expiringSoon).length,
      CLOSED: items.filter((i) => i.status === "REJECTED" || i.status === "EXPIRED").length,
    }),
    [items],
  );

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (typeFilter !== "ALL" && item.discountType !== typeFilter) return false;
        if (statusFilter === "PENDING") return item.status === "PENDING";
        if (statusFilter === "APPROVED") return item.status === "APPROVED";
        if (statusFilter === "EXPIRING_SOON") return item.expiringSoon;
        return item.status === "REJECTED" || item.status === "EXPIRED";
      }),
    [items, statusFilter, typeFilter],
  );

  const selected = filtered.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-5">
      {/* Filtros de estado y tipo */}
      <div className="border-line flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 shadow-xs">
        <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "PENDING" as const, label: `Pendientes (${counts.PENDING})` },
              { id: "APPROVED" as const, label: `Aprobados vigentes (${counts.APPROVED})` },
              { id: "EXPIRING_SOON" as const, label: `Por vencer (${counts.EXPIRING_SOON})` },
              { id: "CLOSED" as const, label: `Rechazados / vencidos (${counts.CLOSED})` },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`pressable min-h-9 cursor-pointer rounded-xl px-3 text-xs font-bold transition-colors ${
                  active ? "bg-brand text-white" : "bg-surface text-ink hover:bg-line/50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div role="group" aria-label="Filtrar por tipo" className="flex gap-1.5">
          {(
            [
              { id: "ALL" as const, label: "Todos" },
              { id: "STUDENT" as const, label: "Estudiante" },
              { id: "INAPAM" as const, label: "INAPAM" },
            ] as const
          ).map((chip) => {
            const active = typeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(chip.id)}
                className={`min-h-9 cursor-pointer rounded-xl border px-3 text-xs font-bold transition-colors ${
                  active
                    ? "border-brand-accent bg-brand-accent/10 text-brand"
                    : "border-line text-ink-muted hover:bg-surface bg-white"
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border-line text-ink-muted rounded-2xl border bg-white p-8 text-center text-sm shadow-xs">
          {searchQuery
            ? items.length === 0
              ? `No encontramos solicitudes de «${searchQuery}».`
              : `No encontramos solicitudes de «${searchQuery}» en este filtro.`
            : "No hay solicitudes de descuento en esta vista."}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Lista lateral */}
          <section
            aria-label="Lista de solicitudes de descuento"
            className="border-line flex flex-col gap-2 rounded-2xl border bg-white p-4 shadow-xs lg:col-span-4"
          >
            {filtered.map((item) => {
              const isSelected = selected?.id === item.id;
              const badge = STATUS_BADGE[item.status];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`pressable flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                    isSelected
                      ? "border-brand-accent bg-surface/60 ring-brand-accent ring-1"
                      : "border-line hover:bg-surface/40 bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-ink truncate text-sm font-bold">{item.passengerName}</p>
                    <p className="text-ink-muted truncate text-xs">
                      {getDiscountTypeLabel(item.discountType)} · {item.createdAtLabel}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      item.expiringSoon ? "bg-warning-bg text-warning-ink" : badge.style
                    }`}
                  >
                    {item.expiringSoon && item.daysUntilExpiry !== null
                      ? `${item.daysUntilExpiry}d`
                      : badge.label}
                  </span>
                </button>
              );
            })}
          </section>

          {/* Detalle */}
          <section aria-label="Detalle de la solicitud" className="lg:col-span-8">
            {selected && <ReviewDetailPanel item={selected} />}
          </section>
        </div>
      )}
    </div>
  );
}
