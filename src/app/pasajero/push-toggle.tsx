"use client";

import { BellOff, BellRing, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";

import {
  isBrowserPushSupported,
  isIosDevice,
  isStandaloneDisplayMode,
  unsubscribeBrowserPush,
  urlBase64ToUint8Array,
} from "@/lib/pwa/push-client";

const BANNER_DISMISSED_KEY = "pl:push-banner-dismissed";

type PushState =
  "loading" | "ios-browser" | "unsupported" | "unconfigured" | "denied" | "subscribed" | "ready";

interface PushToggleProps {
  /** `embedded`: dentro de Mi cuenta; `banner`: tarjeta discreta y descartable en Notificaciones. */
  variant?: "embedded" | "banner";
}

export function PushToggle({ variant = "embedded" }: PushToggleProps) {
  const [state, setState] = useState<PushState>("loading");
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;

    if (variant === "banner") {
      try {
        if (window.localStorage.getItem(BANNER_DISMISSED_KEY) === "1") {
          queueMicrotask(() => {
            if (active) setDismissed(true);
          });
          return () => {
            active = false;
          };
        }
      } catch {
        // Sin acceso a localStorage.
      }
    }

    async function inspect() {
      if (isIosDevice() && !isStandaloneDisplayMode()) {
        if (active) setState("ios-browser");
        return;
      }

      if (!isBrowserPushSupported()) {
        if (active) setState("unsupported");
        return;
      }

      try {
        const res = await fetch("/api/push/llave-publica", { cache: "no-store" });
        if (!res.ok) {
          if (active) setState("unconfigured");
          return;
        }
        const json = (await res.json()) as { publicKey?: string | null };
        const key =
          typeof json.publicKey === "string" && json.publicKey.length > 0 ? json.publicKey : null;
        if (!key) {
          if (active) setState("unconfigured");
          return;
        }
        if (active) setPublicKey(key);

        if (Notification.permission === "denied") {
          if (active) setState("denied");
          return;
        }

        const registration = await navigator.serviceWorker.getRegistration();
        const existing = registration ? await registration.pushManager.getSubscription() : null;
        if (active) {
          setState(existing ? "subscribed" : "ready");
        }
      } catch {
        if (active) setState("unconfigured");
      }
    }

    void inspect();
    return () => {
      active = false;
    };
  }, [variant]);

  async function handleSubscribe() {
    if (!publicKey) return;
    setBusy(true);
    setFeedback(null);

    try {
      const permission = await Notification.requestPermission();
      if (permission === "denied") {
        setState("denied");
        return;
      }
      if (permission !== "granted") {
        setFeedback({
          kind: "error",
          text: "No se otorgó permiso para mostrar notificaciones en este dispositivo.",
        });
        return;
      }

      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        setFeedback({
          kind: "error",
          text: "El servicio de notificaciones no está activo en este navegador. Recarga la app o ábrela en producción.",
        });
        return;
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = subscription.toJSON();
      const p256dh = subJson.keys?.p256dh;
      const auth = subJson.keys?.auth;
      if (!subJson.endpoint || !p256dh || !auth) {
        throw new Error("Suscripción incompleta");
      }

      const res = await fetch("/api/pasajero/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: subJson.endpoint,
          keys: { p256dh, auth },
        }),
      });

      if (!res.ok) {
        await subscription.unsubscribe().catch(() => {});
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback({
          kind: "error",
          text: err.error ?? "No se pudo guardar la suscripción en el servidor.",
        });
        return;
      }

      setState("subscribed");
      setFeedback({
        kind: "ok",
        text: "Notificaciones activadas en este celular.",
      });
    } catch {
      setFeedback({
        kind: "error",
        text: "No pudimos activar las notificaciones en este celular. Intenta de nuevo.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUnsubscribe() {
    setBusy(true);
    setFeedback(null);
    try {
      await unsubscribeBrowserPush();
      setState("ready");
      setFeedback({
        kind: "ok",
        text: "Notificaciones desactivadas en este celular.",
      });
    } catch {
      setFeedback({
        kind: "error",
        text: "No se pudieron desactivar las notificaciones. Intenta de nuevo.",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleDismissBanner() {
    setDismissed(true);
    try {
      window.localStorage.setItem(BANNER_DISMISSED_KEY, "1");
    } catch {
      // Sin persistencia local.
    }
  }

  // En el banner de /pasajero/notificaciones solo mostramos la tarjeta si hay acción útil o aviso de iPhone.
  if (variant === "banner") {
    if (
      dismissed ||
      state === "loading" ||
      state === "subscribed" ||
      state === "unsupported" ||
      state === "unconfigured"
    ) {
      return null;
    }

    return (
      <aside
        aria-label="Notificaciones al celular"
        className="border-line flex items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-xs"
      >
        <Smartphone className="text-brand-accent mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-heading text-ink text-sm font-bold">
            Recibe avisos directo en tu celular
          </p>
          {state === "ios-browser" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              En iPhone, primero instala la app: Compartir → Agregar a pantalla de inicio.
            </p>
          ) : state === "denied" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              Las notificaciones están bloqueadas en tu navegador. Actívalas en la configuración del
              sitio para recibir avisos de suspensión, tarifas y horario.
            </p>
          ) : (
            <>
              <p className="text-ink-muted text-xs leading-relaxed">
                Entérate al momento de suspensiones, reanudaciones, cambios de tarifa y horario.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubscribe}
                className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-xl px-3.5 text-xs font-bold text-white outline-none focus-visible:ring-4 disabled:opacity-60"
              >
                <BellRing className="size-4" aria-hidden="true" />
                {busy ? "Activando..." : "Activar notificaciones en este celular"}
              </button>
            </>
          )}
          {feedback ? (
            <p
              role={feedback.kind === "error" ? "alert" : "status"}
              className={
                feedback.kind === "error"
                  ? "text-danger-ink text-xs font-bold"
                  : "text-success-ink text-xs font-bold"
              }
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleDismissBanner}
          aria-label="Descartar aviso de notificaciones al celular"
          className="text-ink-muted hover:text-ink focus-visible:ring-brand-accent/40 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none focus-visible:ring-2"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </aside>
    );
  }

  return (
    <div className="border-line mt-4 border-t pt-4">
      <div className="flex items-start gap-2.5">
        <Smartphone className="text-brand-accent mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className="font-heading text-ink text-sm font-bold">
            Notificaciones en este celular
          </h3>

          {state === "loading" ? (
            <p className="text-ink-muted text-xs">Verificando compatibilidad del dispositivo…</p>
          ) : state === "ios-browser" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              En iPhone, primero instala la app: Compartir → Agregar a pantalla de inicio.
            </p>
          ) : state === "unsupported" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              Este navegador no es compatible con notificaciones push.
            </p>
          ) : state === "unconfigured" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              Las notificaciones al celular aún no están configuradas.
            </p>
          ) : state === "denied" ? (
            <p className="text-ink-muted text-xs leading-relaxed">
              Bloqueadas por el navegador. Para habilitarlas, abre la configuración de permisos del
              sitio en tu navegador y permite las notificaciones.
            </p>
          ) : state === "subscribed" ? (
            <div className="space-y-2">
              <p className="text-success-ink text-xs font-bold">Activadas en este dispositivo.</p>
              <button
                type="button"
                disabled={busy}
                onClick={handleUnsubscribe}
                className="pressable border-line-strong text-ink hover:bg-surface focus-visible:ring-brand-accent/40 inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-xl border bg-white px-3.5 text-xs font-bold outline-none focus-visible:ring-4 disabled:opacity-60"
              >
                <BellOff className="size-4" aria-hidden="true" />
                {busy ? "Desactivando..." : "Desactivar en este celular"}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-ink-muted text-xs leading-relaxed">
                Recibe avisos de suspensión, reanudación, tarifas y horario aunque tengas la app
                cerrada.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubscribe}
                className="pressable bg-brand hover:bg-brand-hover focus-visible:ring-brand-accent/40 inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-xl px-3.5 text-xs font-bold text-white outline-none focus-visible:ring-4 disabled:opacity-60"
              >
                <BellRing className="size-4" aria-hidden="true" />
                {busy ? "Activando..." : "Activar notificaciones en este celular"}
              </button>
            </div>
          )}

          {feedback ? (
            <p
              role={feedback.kind === "error" ? "alert" : "status"}
              className={
                feedback.kind === "error"
                  ? "rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700"
                  : "bg-success-bg text-success-ink rounded-xl px-3 py-2 text-xs font-bold"
              }
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
