import type { Metadata } from "next";
import { Suspense } from "react";

import { BrandLogo } from "@/components/brand/brand-logo";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión" };

/** Olas decorativas del panel de marca (eco del logo). */
function Waves() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 60"
      preserveAspectRatio="none"
      className="text-sky pointer-events-none absolute inset-x-0 bottom-0 h-14 w-full opacity-20 md:h-24"
    >
      <path
        d="M0 30 C 50 10, 100 50, 150 30 S 250 10, 300 30 S 400 50, 400 30"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="M0 48 C 60 30, 110 64, 170 46 S 280 28, 340 46 S 400 58, 400 50"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col md:grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Panel de marca: arriba en el celular, a la izquierda en la computadora del muelle. */}
      <section className="bg-brand relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-b-[32px] px-6 pt-[max(env(safe-area-inset-top),2.5rem)] pb-16 text-center md:rounded-none md:px-12 md:pb-10">
        <BrandLogo width={260} priority decorative className="h-auto w-56 md:w-80" />
        <h1 className="font-heading text-3xl font-bold tracking-tight text-white md:text-5xl">
          Paso de Lanchas
        </h1>
        <p className="text-base text-[#cfe3ec] md:text-lg">Coatzacoalcos ⇄ Villa Allende</p>
        <p className="mt-2 hidden max-w-sm text-[15px] text-[#cfe3ec]/90 md:block">
          Tu celular es tu boleto: recarga saldo, muestra tu QR y aborda.
        </p>
        <Waves />
      </section>

      <section className="relative z-10 -mt-8 flex flex-1 flex-col items-center px-4 pb-[max(env(safe-area-inset-bottom),2rem)] md:mt-0 md:justify-center md:px-12 md:py-10">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-[0_1px_2px_rgb(15_36_51/0.06),0_12px_32px_rgb(15_36_51/0.10)] md:bg-transparent md:p-0 md:shadow-none">
          <div className="mb-6 flex flex-col gap-1">
            <h2 className="font-heading text-ink text-2xl font-bold">Inicia sesión</h2>
            <p className="text-ink-muted text-[15px]">Entra con tu correo y tu contraseña.</p>
          </div>
          {/* useSearchParams (para ?next=) necesita un Suspense alrededor. */}
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>

        <p className="text-ink-muted mt-6 max-w-sm text-center text-[13px] leading-relaxed">
          ¿Eres del personal? Los administradores entran desde la computadora autorizada de su
          taquilla. Los choferes usan la cuenta que les dio el superadministrador.
        </p>
      </section>
    </main>
  );
}
