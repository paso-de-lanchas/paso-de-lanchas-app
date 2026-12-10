"use client";

import { useActionState, useState } from "react";

import type { DockOption } from "@/application/announcements/ports";
import { AnnouncementIllustration } from "@/components/announcements/announcement-illustration";
import {
  ANNOUNCEMENT_ICON_LABELS,
  ANNOUNCEMENT_ICONS,
  type AnnouncementIcon,
  DEFAULT_ANNOUNCEMENT_ICON,
} from "@/domain/announcements/announcement";
import {
  ANNOUNCEMENT_MESSAGE_INPUT_PROPS,
  ANNOUNCEMENT_TITLE_INPUT_PROPS,
} from "@/domain/shared/input-limits";

import {
  type AnnouncementActionState,
  closeAnnouncementAction,
  publishAnnouncementAction,
} from "./actions";

export interface AdminAnnouncementItemView {
  id: string;
  scopeLabel: string;
  icon: AnnouncementIcon;
  title: string;
  message: string;
  startsAtLabel: string;
  endsAtLabel: string | null;
  createdByName: string;
  status: "ACTIVE" | "SCHEDULED" | "ENDED";
  canClose: boolean;
}

interface AnnouncementManagerProps {
  docks: DockOption[];
  announcements: AdminAnnouncementItemView[];
}

const initialState: AnnouncementActionState = { status: "idle" };

function CloseAnnouncementButton({ announcementId }: { announcementId: string }) {
  const [state, formAction, isPending] = useActionState(closeAnnouncementAction, initialState);

  return (
    <form action={formAction} className="space-y-1">
      <input type="hidden" name="announcementId" value={announcementId} />
      <button
        type="submit"
        disabled={isPending}
        className="border-line text-ink hover:border-brand hover:text-brand cursor-pointer rounded-lg border bg-white px-3 py-1.5 text-xs font-bold transition-colors duration-150 disabled:opacity-50"
      >
        {isPending ? "Finalizando..." : "Finalizar ahora"}
      </button>
      {state.status === "error" && state.message ? (
        <p role="alert" className="text-[11px] font-semibold text-red-700">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function AnnouncementManager({ docks, announcements }: AnnouncementManagerProps) {
  const [state, formAction, isPending] = useActionState(publishAnnouncementAction, initialState);
  const [selectedIcon, setSelectedIcon] = useState<AnnouncementIcon>(DEFAULT_ANNOUNCEMENT_ICON);
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");
  const [previewDockId, setPreviewDockId] = useState("ALL");

  const previewScope =
    previewDockId === "ALL"
      ? "General (todos los muelles)"
      : `Muelle ${docks.find((dock) => dock.id === previewDockId)?.name ?? "seleccionado"}`;

  return (
    <div className="space-y-6">
      <section className="border-line rounded-2xl border bg-white p-5 shadow-xs">
        <h2 className="font-heading text-ink text-base font-bold">Publicar nuevo aviso</h2>
        <p className="text-ink-muted mt-0.5 text-xs">
          Los avisos vigentes aparecen de inmediato en la pantalla principal de los pasajeros
          (RF-104 y RF-105).
        </p>

        <form action={formAction} className="mt-4 space-y-4">
          {state.status === "success" && state.message ? (
            <p
              role="status"
              className="bg-success-bg text-success-ink rounded-xl px-3.5 py-2.5 text-xs font-bold"
            >
              {state.message}
            </p>
          ) : null}

          {state.status === "error" && state.message ? (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700"
            >
              {state.message}
            </p>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-ink text-xs font-bold">Ícono del aviso</legend>
            <div
              role="radiogroup"
              aria-label="Ícono del aviso"
              className="grid grid-cols-3 gap-2 sm:grid-cols-5"
            >
              {ANNOUNCEMENT_ICONS.map((icon) => {
                const checked = selectedIcon === icon;
                return (
                  <label
                    key={icon}
                    className={
                      "pressable focus-within:ring-brand-accent/40 flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center transition-colors duration-150 focus-within:ring-2 " +
                      (checked
                        ? "border-brand bg-brand/8 text-brand font-bold"
                        : "border-line text-ink-muted hover:border-brand/40 bg-white font-medium")
                    }
                  >
                    <input
                      type="radio"
                      name="icon"
                      value={icon}
                      checked={checked}
                      onChange={() => setSelectedIcon(icon)}
                      className="sr-only"
                    />
                    <AnnouncementIllustration icon={icon} className="size-8 shrink-0" />
                    <span className="text-[11px] leading-tight">
                      {ANNOUNCEMENT_ICON_LABELS[icon]}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="announcement-title" className="text-ink block text-xs font-bold">
              Título del aviso <span className="text-red-600">*</span>
            </label>
            <input
              id="announcement-title"
              name="title"
              {...ANNOUNCEMENT_TITLE_INPUT_PROPS}
              required
              value={previewTitle}
              onChange={(event) => setPreviewTitle(event.target.value)}
              placeholder="Ej. Demoras por viento del norte"
              className="border-line text-ink focus:border-brand mt-1 block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="announcement-message" className="text-ink block text-xs font-bold">
              Mensaje para los pasajeros <span className="text-red-600">*</span>
            </label>
            <textarea
              id="announcement-message"
              name="message"
              required
              {...ANNOUNCEMENT_MESSAGE_INPUT_PROPS}
              rows={3}
              value={previewMessage}
              onChange={(event) => setPreviewMessage(event.target.value)}
              placeholder="Describe la situación operativa, recomendaciones o cambios temporales..."
              className="border-line text-ink focus:border-brand mt-1 block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="announcement-dock" className="text-ink block text-xs font-bold">
                Destino
              </label>
              <select
                id="announcement-dock"
                name="dockId"
                value={previewDockId}
                onChange={(event) => setPreviewDockId(event.target.value)}
                className="border-line text-ink focus:border-brand mt-1 block w-full rounded-xl border bg-white px-3 py-2.5 text-sm focus:outline-none"
              >
                <option value="ALL">General (todos los muelles)</option>
                {docks.map((dock) => (
                  <option key={dock.id} value={dock.id}>
                    {dock.name} ({dock.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="announcement-starts" className="text-ink block text-xs font-bold">
                Inicio de vigencia (opcional)
              </label>
              <input
                id="announcement-starts"
                name="startsAt"
                type="datetime-local"
                min="2026-01-01T00:00"
                max="2099-12-31T23:59"
                className="border-line text-ink focus:border-brand mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm focus:outline-none"
              />
              <p className="text-ink-muted mt-1 text-[11px]">
                Vacío = inicia y notifica al publicar (RF-107).
              </p>
            </div>

            <div>
              <label htmlFor="announcement-ends" className="text-ink block text-xs font-bold">
                Fin de vigencia (opcional)
              </label>
              <input
                id="announcement-ends"
                name="endsAt"
                type="datetime-local"
                min="2026-01-01T00:00"
                max="2099-12-31T23:59"
                className="border-line text-ink focus:border-brand mt-1 block w-full rounded-xl border bg-white px-3 py-2 text-sm focus:outline-none"
              />
              <p className="text-ink-muted mt-1 text-[11px]">
                Vacío = vigente hasta finalizarlo manualmente.
              </p>
            </div>
          </div>

          {/* Vista previa de cómo verá el pasajero el aviso */}
          <div className="space-y-1.5">
            <p className="text-ink-muted text-xs font-bold">Vista previa para el pasajero</p>
            <div className="border-warning-ink/25 bg-warning-bg text-warning-ink flex items-center justify-between gap-3 rounded-2xl border p-4">
              <div className="min-w-0 flex-1">
                <span className="bg-warning-ink/15 text-warning-ink rounded-md px-2 py-0.5 text-[11px] font-bold">
                  {previewScope}
                </span>
                <p className="font-heading mt-1.5 text-[15px] leading-snug font-bold">
                  {previewTitle.trim() || "Título del aviso"}
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  {previewMessage.trim() ||
                    "Así verán los pasajeros el mensaje junto con la ilustración elegida."}
                </p>
              </div>
              <AnnouncementIllustration icon={selectedIcon} className="size-15 shrink-0" />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="pressable bg-brand hover:bg-brand-accent w-full cursor-pointer rounded-xl px-4 py-3 text-sm font-bold text-white transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? "Publicando aviso..." : "Publicar aviso"}
          </button>
        </form>
      </section>

      <aside className="border-line bg-surface rounded-2xl border p-4 text-xs">
        <p className="text-ink font-bold">
          ¿Necesitas suspender el servicio de un muelle (RF-103)?
        </p>
        <p className="text-ink-muted mt-1">
          Elige el muelle en el panel de <strong>Horario de servicio</strong> para activar o
          levantar una suspensión. Las suspensiones bloquean el abordaje en taquilla y se muestran
          automáticamente como alerta en la pantalla del pasajero.
        </p>
      </aside>

      <section aria-labelledby="recent-announcements-heading" className="space-y-3">
        <h2 id="recent-announcements-heading" className="font-heading text-ink text-lg font-bold">
          Avisos registrados
        </h2>

        {announcements.length === 0 ? (
          <div className="border-line text-ink-muted rounded-2xl border bg-white p-5 text-sm shadow-xs">
            Aún no hay avisos publicados.
          </div>
        ) : (
          <ul className="space-y-3">
            {announcements.map((item) => (
              <li
                key={item.id}
                className="border-line flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs sm:flex-row sm:items-start"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="bg-warning-bg/70 flex size-12 shrink-0 items-center justify-center rounded-xl">
                    <AnnouncementIllustration icon={item.icon} className="size-10" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          item.status === "ACTIVE"
                            ? "bg-success-bg text-success-ink rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                            : item.status === "SCHEDULED"
                              ? "rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900"
                              : "bg-surface text-ink-muted rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                        }
                      >
                        {item.status === "ACTIVE"
                          ? "Vigente"
                          : item.status === "SCHEDULED"
                            ? "Programado"
                            : "Finalizado"}
                      </span>
                      <span className="bg-brand/10 text-brand rounded-md px-2 py-0.5 text-[11px] font-bold">
                        {item.scopeLabel}
                      </span>
                      <span className="bg-surface text-ink-muted rounded-md px-2 py-0.5 text-[11px] font-semibold">
                        {ANNOUNCEMENT_ICON_LABELS[item.icon]}
                      </span>
                    </div>

                    <p className="font-heading text-ink text-base font-bold">{item.title}</p>
                    <p className="text-ink text-sm">{item.message}</p>
                    <p className="text-ink-muted text-[11px]">
                      Inicio: {item.startsAtLabel}
                      {item.endsAtLabel
                        ? ` · Fin: ${item.endsAtLabel}`
                        : " · Sin fecha de cierre"}{" "}
                      · Publicado por {item.createdByName}
                    </p>
                  </div>
                </div>

                {item.canClose ? (
                  <div className="shrink-0">
                    <CloseAnnouncementButton announcementId={item.id} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
