import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import { HomeParallaxBackdrop } from "@/components/brand/home-parallax-backdrop";
import { TypewriterText } from "@/components/brand/typewriter-text";
import { primaryLinkClass } from "@/components/form-fields";

const MARQUEE_REPEATS = [0, 1, 2, 3] as const;

const homePrimaryLinkClass = `${primaryLinkClass} home-cta-hover shadow-[0_4px_14px_rgb(11_60_93/0.18)]`;

const homeSecondaryLinkClass =
  "pressable home-cta-hover border-brand text-brand hover:bg-brand/5 focus-visible:ring-brand-accent/40 flex h-14 w-full cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-2xl border-2 bg-white text-lg font-bold outline-none focus-visible:ring-4";

function MarqueeGroup({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <div aria-hidden="true" className="flex shrink-0 items-center gap-8 pr-8 sm:gap-10 sm:pr-10">
      {MARQUEE_REPEATS.map((index) => (
        <div key={index} className="flex shrink-0 items-center gap-6 sm:gap-8">
          <BrandLogo
            width={140}
            priority={!duplicate && index === 0}
            decorative
            className="h-9 w-auto shrink-0 sm:h-11"
          />
          <span className="bg-sun/85 size-1.5 shrink-0 rounded-full" />
          <span className="text-xs font-bold tracking-wide whitespace-nowrap text-[#cfe3ec] sm:text-sm">
            Coatzacoalcos y Villa Allende
          </span>
          <span className="bg-sky/75 size-1.5 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <HomeParallaxBackdrop />

      {/* Banner superior de marca con marquee continuo (estático y centrado con reduce-motion). */}
      <header
        aria-label="Paso de Lanchas, Coatzacoalcos y Villa Allende"
        className="marquee bg-brand/95 relative overflow-hidden pt-[max(env(safe-area-inset-top),0.875rem)] pb-3.5 shadow-[0_4px_18px_rgb(4_22_36/0.35)] backdrop-blur-xs"
      >
        <div className="marquee-track">
          <MarqueeGroup />
          <MarqueeGroup duplicate />
        </div>

        <div
          aria-hidden="true"
          className="marquee-static flex-col items-center justify-center gap-1 px-4 py-1 text-center"
        >
          <BrandLogo width={160} decorative className="h-10 w-auto sm:h-12" />
          <span className="text-xs font-bold tracking-wide text-[#cfe3ec] sm:text-sm">
            Coatzacoalcos y Villa Allende
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-10 pb-[max(env(safe-area-inset-bottom),2.5rem)] text-center sm:py-14">
        <div className="w-full rounded-3xl bg-white p-6 shadow-[0_4px_16px_rgb(4_22_36/0.22),0_20px_48px_rgb(4_22_36/0.28)] sm:p-8">
          <p className="text-brand-accent mb-2 text-xs font-bold tracking-wider uppercase">
            Coatzacoalcos y Villa Allende
          </p>

          <h1 className="font-heading text-ink text-3xl leading-tight font-bold tracking-[-0.02em] text-balance sm:text-[2.15rem]">
            <TypewriterText
              text="Bienvenido a Paso de Lanchas"
              pauseAfter="Bienvenido a"
              speedMs={56}
              initialDelayMs={160}
            />
          </h1>

          <p className="text-ink-muted mx-auto mt-3 max-w-[34ch] text-[15px] leading-relaxed">
            Tu celular es tu boleto: recarga saldo, consulta las salidas en vivo y aborda con tu QR.
          </p>

          <div className="mt-8 flex flex-col gap-3">
            <div className="home-cta-1">
              <Link href="/login" className={homePrimaryLinkClass}>
                Iniciar sesión
              </Link>
            </div>
            <div className="home-cta-2">
              <Link href="/registro" className={homeSecondaryLinkClass}>
                Crear cuenta de pasajero
              </Link>
            </div>
          </div>
        </div>

        <p className="mt-6 max-w-sm text-center text-[13px] leading-relaxed font-medium text-[#d8eaf2]">
          Cada cuenta entra a su sección: pasajero, chofer, administrador o superadministrador.
        </p>
      </main>
    </div>
  );
}
