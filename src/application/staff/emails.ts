import type { StaffRole } from "@/domain/staff/staff-rules";

import { emailLayout, escapeHtml } from "../auth/emails";
import type { EmailMessage } from "../auth/ports";

/**
 * Correos de las cuentas del personal. Por seguridad nunca enviamos contraseñas por correo:
 * la persona recibe un enlace de un solo uso para definir su propia contraseña.
 */

const ROLE_LABEL: Record<StaffRole, string> = { ADMIN: "administrador", DRIVER: "chofer" };

export function staffInvitationEmail(
  to: string,
  fullName: string,
  role: StaffRole,
  appUrl: string,
  token: string,
  hours: number,
): EmailMessage {
  const url = `${appUrl}/recuperar/${encodeURIComponent(token)}`;
  const roleName = ROLE_LABEL[role];
  return {
    to,
    subject: "Activa tu cuenta de Paso de Lanchas",
    text:
      `Hola, ${fullName}.\n\n` +
      `El superadministrador creó tu cuenta de ${roleName} en Paso de Lanchas.\n\n` +
      `Define tu contraseña para activar tu acceso (el enlace vence en ${hours} horas y sirve una sola vez):\n` +
      `${url}\n\n` +
      "Por tu seguridad nunca enviamos contraseñas por correo. Si no esperabas este mensaje, contacta al superadministrador.",
    html: emailLayout(
      [
        `Hola, ${escapeHtml(fullName)}.`,
        `El superadministrador creó tu cuenta de <strong>${escapeHtml(roleName)}</strong> en Paso de Lanchas.`,
        `Para activar tu acceso, elige tu contraseña con el siguiente enlace. Vence en ${hours} horas y sirve una sola vez.`,
        "Por seguridad nunca enviamos contraseñas por correo.",
      ],
      { label: "Activar mi cuenta", url },
    ),
  };
}

export function staffPasswordResetEmail(
  to: string,
  fullName: string,
  appUrl: string,
  token: string,
  minutes: number,
): EmailMessage {
  const url = `${appUrl}/recuperar/${encodeURIComponent(token)}`;
  return {
    to,
    subject: "Restablece tu acceso · Paso de Lanchas",
    text:
      `Hola, ${fullName}.\n\n` +
      "El superadministrador restableció tu acceso y cerró tus sesiones abiertas.\n\n" +
      `Elige una contraseña nueva en este enlace (vence en ${minutes} minutos y sirve una sola vez):\n` +
      `${url}\n\n` +
      "Por tu seguridad nunca enviamos contraseñas por correo.",
    html: emailLayout(
      [
        `Hola, ${escapeHtml(fullName)}.`,
        "El superadministrador restableció tu acceso y cerró tus sesiones abiertas.",
        `Usa este enlace para definir una contraseña nueva. Vence en ${minutes} minutos y sirve una sola vez.`,
      ],
      { label: "Definir nueva contraseña", url },
    ),
  };
}
