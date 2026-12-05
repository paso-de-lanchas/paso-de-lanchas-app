"use client";

import { useState } from "react";

interface PassengerAvatarProps {
  initials: string;
  /** Versión o ruta para invalidar caché al cambiar foto; null si no tiene foto. */
  photoKey: string | null;
  size?: "md" | "lg";
  className?: string;
}

const SIZE_CLASS = {
  md: "size-12 text-base",
  lg: "h-16 w-16 text-xl",
} as const;

export function PassengerAvatar({
  initials,
  photoKey,
  size = "md",
  className = "",
}: PassengerAvatarProps) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const showImage = Boolean(photoKey) && failedKey !== photoKey;

  if (showImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/pasajero/perfil/foto?v=${encodeURIComponent(photoKey!)}`}
        alt=""
        aria-hidden="true"
        onError={() => setFailedKey(photoKey)}
        className={`shrink-0 rounded-full object-cover shadow-[0_2px_8px_rgb(11_60_93/0.22)] ${SIZE_CLASS[size]} ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`bg-brand font-heading flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-[0_2px_8px_rgb(11_60_93/0.22)] ${SIZE_CLASS[size]} ${className}`}
    >
      {initials}
    </span>
  );
}
