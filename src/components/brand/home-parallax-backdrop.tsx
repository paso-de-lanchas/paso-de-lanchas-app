"use client";

import { useEffect, useRef } from "react";

interface ParallaxLayer {
  ref: React.RefObject<HTMLDivElement | null>;
  depthX: number;
  depthY: number;
}

const LERP_FACTOR = 0.08;
const SETTLE_EPSILON = 0.05;

/**
 * Fondo de marca con profundidad (degradado azul marino a azul mar + ondas y brillos suaves).
 * En dispositivos con puntero fino y sin prefers-reduced-motion, las capas responden al mouse
 * con parallax suavizado (rAF + lerp) directo sobre refs, sin re-renders de React.
 */
export function HomeParallaxBackdrop() {
  const deepLayerRef = useRef<HTMLDivElement>(null);
  const midLayerRef = useRef<HTMLDivElement>(null);
  const frontLayerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hasFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!hasFinePointer || prefersReducedMotion) return;

    const layers: ParallaxLayer[] = [
      { ref: deepLayerRef, depthX: 12, depthY: 10 },
      { ref: midLayerRef, depthX: -20, depthY: -14 },
      { ref: frontLayerRef, depthX: 28, depthY: 18 },
    ];

    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let rafId: number | null = null;

    const render = () => {
      currentX += (targetX - currentX) * LERP_FACTOR;
      currentY += (targetY - currentY) * LERP_FACTOR;

      for (const layer of layers) {
        const el = layer.ref.current;
        if (el) {
          const tx = (currentX * layer.depthX).toFixed(2);
          const ty = (currentY * layer.depthY).toFixed(2);
          el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        }
      }

      if (
        Math.abs(targetX - currentX) > SETTLE_EPSILON / 100 ||
        Math.abs(targetY - currentY) > SETTLE_EPSILON / 100
      ) {
        rafId = window.requestAnimationFrame(render);
      } else {
        rafId = null;
      }
    };

    const scheduleRender = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const width = window.innerWidth || 1;
      const height = window.innerHeight || 1;
      targetX = (event.clientX / width - 0.5) * 2;
      targetY = (event.clientY / height - 0.5) * 2;
      scheduleRender();
    };

    const handlePointerLeave = () => {
      targetX = 0;
      targetY = 0;
      scheduleRender();
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("mouseleave", handlePointerLeave);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("mouseleave", handlePointerLeave);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[linear-gradient(155deg,#072a42_0%,#0b3c5d_42%,#0b5e70_78%,#0a88b8_100%)]"
    >
      {/* Capa profunda: brillos difuminados inspirados en el sol y el cielo del logo */}
      <div
        ref={deepLayerRef}
        className="absolute -inset-10 will-change-transform"
        style={{ transform: "translate3d(0, 0, 0)" }}
      >
        <div className="bg-sky/20 absolute -top-24 -left-16 h-80 w-80 rounded-full blur-3xl sm:h-[26rem] sm:w-[26rem]" />
        <div className="bg-sun/15 absolute top-1/3 -right-24 h-72 w-72 rounded-full blur-3xl sm:h-96 sm:w-96" />
        <div className="bg-sea/25 absolute -bottom-24 left-1/4 h-80 w-80 rounded-full blur-3xl" />
      </div>

      {/* Capa media: ondas suaves del río Coatzacoalcos */}
      <div
        ref={midLayerRef}
        className="absolute inset-x-[-6%] bottom-[-4%] h-[46%] will-change-transform"
        style={{ transform: "translate3d(0, 0, 0)" }}
      >
        <svg
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          className="h-full w-full opacity-20"
          fill="none"
        >
          <path
            d="M0,128 C220,192 420,48 720,112 C1020,176 1220,64 1440,120 L1440,320 L0,320 Z"
            fill="#46c2dc"
          />
        </svg>
      </div>

      {/* Capa frontal: cresta de ola y burbujas sutiles */}
      <div
        ref={frontLayerRef}
        className="absolute inset-x-[-8%] bottom-[-6%] h-[32%] will-change-transform"
        style={{ transform: "translate3d(0, 0, 0)" }}
      >
        <svg
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          className="h-full w-full opacity-25"
          fill="none"
        >
          <path
            d="M0,96 C260,32 480,176 760,112 C1040,48 1240,144 1440,84 L1440,260 L0,260 Z"
            fill="#072a42"
          />
        </svg>
        <div className="bg-sky/30 absolute top-4 left-[14%] size-3 rounded-full" />
        <div className="bg-sun/35 absolute top-12 right-[18%] size-2.5 rounded-full" />
        <div className="absolute bottom-14 left-[28%] size-2 rounded-full bg-white/25" />
      </div>
    </div>
  );
}
