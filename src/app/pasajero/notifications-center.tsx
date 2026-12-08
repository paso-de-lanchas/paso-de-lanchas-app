"use client";

import { ArrowLeft, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import {
  getNotificationCategoryLabel,
  NOTIFICATION_TYPES,
  type SerializedPartitionedNotifications,
} from "@/domain/notifications/notification";

import { NOTIFICATIONS_UPDATED_EVENT } from "./notification-bell";
import { PushToggle } from "./push-toggle";

function formatMexicoDateTime(isoDate: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Mexico_City",
  }).format(new Date(isoDate));
}

function getNotificationDotClass(type: string): string {
  switch (type) {
    case NOTIFICATION_TYPES.RECHARGE_CREDITED:
    case NOTIFICATION_TYPES.SERVICE_RESUMED:
      return "bg-[#1e6b3a]";
    case NOTIFICATION_TYPES.SERVICE_ANNOUNCEMENT:
    case NOTIFICATION_TYPES.EXTRA_SERVICE:
    case NOTIFICATION_TYPES.FARE_CHANGED:
    case NOTIFICATION_TYPES.SCHEDULE_CHANGED:
      return "bg-[#9a5b00]";
    case NOTIFICATION_TYPES.SERVICE_SUSPENDED:
    case NOTIFICATION_TYPES.TRIP_CANCELLED_REFUND:
    case "DEPARTURE_CANCELLED":
    case "REFUND":
      return "bg-[#a32020]";
    default:
      return "bg-brand";
  }
}

function dispatchUnreadCount(unreadCount: number) {
  window.dispatchEvent(
    new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, {
      detail: { unreadCount },
    }),
  );
}

interface NotificationsCenterProps {
  initial: SerializedPartitionedNotifications;
}

export function NotificationsCenter({ initial }: NotificationsCenterProps) {
  const [data, setData] = useState<SerializedPartitionedNotifications>(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    dispatchUnreadCount(initial.unreadCount);
  }, [initial.unreadCount]);

  useEffect(() => {
    let active = true;

    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/pasajero/notificaciones", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as SerializedPartitionedNotifications;
        if (active) {
          setData(json);
          dispatchUnreadCount(json.unreadCount);
        }
      } catch {
        // Sin red se conserva el último estado cargado.
      }
    }

    const timer = window.setInterval(refresh, 10_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  async function handleMarkAsRead(notificationId: string) {
    setBusyId(notificationId);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      const json = (await res.json()) as SerializedPartitionedNotifications & { error?: string };
      if (!res.ok) {
        setErrorMessage(json.error ?? "No se pudo marcar la notificación como leída.");
        return;
      }
      setData(json);
      dispatchUnreadCount(json.unreadCount);
    } catch {
      setErrorMessage("Sin conexión. Intenta de nuevo en unos segundos.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllAsRead() {
    setBusyId("ALL");
    setErrorMessage(null);
    try {
      const res = await fetch("/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      const json = (await res.json()) as SerializedPartitionedNotifications & { error?: string };
      if (!res.ok) {
        setErrorMessage(json.error ?? "No se pudieron marcar todas como leídas.");
        return;
      }
      setData(json);
      dispatchUnreadCount(json.unreadCount);
    } catch {
      setErrorMessage("Sin conexión. Intenta de nuevo en unos segundos.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-labelledby="passenger-notifications-heading"
      className="flex flex-1 flex-col gap-4"
    >
      {/* Encabezado estilo prototipo Notificaciones.dc.html */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Link
            href="/pasajero"
            aria-label="Volver al inicio"
            className="pressable border-line text-ink hover:border-brand/40 focus-visible:ring-brand-accent/40 flex size-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border bg-white shadow-xs outline-none focus-visible:ring-4"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1
                id="passenger-notifications-heading"
                className="font-heading text-brand text-2xl leading-tight font-bold tracking-[-0.02em]"
              >
                Notificaciones
              </h1>
              <span
                aria-label="Contador de notificaciones sin leer"
                className={
                  data.unreadCount > 0
                    ? "bg-brand rounded-full px-2.5 py-0.5 text-xs font-bold text-white tabular-nums"
                    : "bg-surface border-line text-ink-muted rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums"
                }
              >
                {data.unreadCount} sin leer
              </span>
            </div>
          </div>
        </div>

        {data.unreadCount > 0 ? (
          <button
            type="button"
            disabled={busyId === "ALL"}
            onClick={handleMarkAllAsRead}
            className="text-brand-accent hover:text-brand focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center rounded-lg px-2 text-sm font-bold transition-colors duration-150 outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busyId === "ALL" ? "Marcando..." : "Marcar todas como leídas"}
          </button>
        ) : null}
      </header>

      {errorMessage ? (
        <p
          role="alert"
          className="bg-danger-bg text-danger-ink flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      ) : null}

      <PushToggle variant="banner" />

      {/* Lista de no leídas */}
      <div className="space-y-2.5">
        <h2 className="text-ink text-xs font-bold tracking-wide uppercase tabular-nums">
          No leídas ({data.unread.length})
        </h2>

        {data.unread.length === 0 ? (
          <p className="border-line text-ink-muted rounded-2xl border bg-white px-4 py-4 text-sm">
            No tienes notificaciones sin leer.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {data.unread.map((item) => (
              <li
                key={item.id}
                className="border-brand-accent flex items-start gap-3 rounded-2xl border-2 bg-white p-3.5 shadow-[0_2px_8px_rgb(11_94_112/0.08)]"
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 size-3 shrink-0 rounded-full ${getNotificationDotClass(item.type)}`}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="bg-brand/10 text-brand rounded-full px-2 py-0.5 text-[11px] font-bold">
                      {getNotificationCategoryLabel(item.type)}
                    </span>
                    <time
                      className="text-ink-muted text-[11px] tabular-nums"
                      dateTime={item.createdAt}
                    >
                      {formatMexicoDateTime(item.createdAt)}
                    </time>
                  </div>
                  <p className="font-heading text-ink text-[15px] leading-snug font-bold">
                    {item.title}
                  </p>
                  <p className="text-ink text-sm leading-relaxed">{item.body}</p>
                  <div className="pt-1.5">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleMarkAsRead(item.id)}
                      className="pressable border-brand text-brand hover:bg-brand focus-visible:ring-brand-accent/40 inline-flex min-h-9 cursor-pointer touch-manipulation items-center rounded-lg border bg-white px-3 text-xs font-bold transition-colors duration-150 outline-none hover:text-white focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {busyId === item.id ? "Guardando..." : "Marcar como leída"}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Lista de leídas */}
      <div className="space-y-2.5">
        <h2 className="text-ink-muted text-xs font-bold tracking-wide uppercase tabular-nums">
          Leídas ({data.read.length})
        </h2>

        {data.read.length === 0 ? (
          <p className="border-line text-ink-muted rounded-2xl border bg-white px-4 py-4 text-sm">
            Aún no tienes notificaciones leídas.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {data.read.map((item) => (
              <li
                key={item.id}
                className="border-line flex items-start gap-3 rounded-2xl border bg-white p-3.5"
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 size-3 shrink-0 rounded-full opacity-70 ${getNotificationDotClass(item.type)}`}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="border-line text-ink-muted bg-surface rounded-full border px-2 py-0.5 text-[11px] font-bold">
                      {getNotificationCategoryLabel(item.type)}
                    </span>
                    <time
                      className="text-ink-muted text-[11px] tabular-nums"
                      dateTime={item.createdAt}
                    >
                      {formatMexicoDateTime(item.createdAt)}
                    </time>
                  </div>
                  <p className="font-heading text-ink text-[15px] leading-snug font-bold">
                    {item.title}
                  </p>
                  <p className="text-ink-muted text-sm leading-relaxed">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto pt-4 text-center">
        <Link
          href="/pasajero/cuenta"
          className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation items-center justify-center rounded px-2 text-sm font-bold underline underline-offset-4 outline-none focus-visible:ring-2"
        >
          Configurar notificaciones en Mi cuenta
        </Link>
      </div>
    </section>
  );
}
