import { minutesAfter, PASSWORD_RESET_MINUTES } from "@/domain/auth/email-token";

import type { Mailer, PasswordHasher, TokenService } from "../auth/ports";
import type { AuditLogger, Clock } from "../shared/ports";
import { staffPasswordResetEmail } from "./emails";
import type { StaffRepository } from "./ports";
import {
  findStaffOrFail,
  sendWithoutFailing,
  STAFF_NOT_FOUND,
  type StaffActor,
} from "./staff-shared";

export interface ResetStaffPasswordDeps {
  staff: StaffRepository;
  hasher: PasswordHasher;
  tokens: TokenService;
  generatePassword: () => string;
  mailer: Mailer;
  audit: AuditLogger;
  clock: Clock;
  appUrl: string;
}

export interface StaffPasswordReset {
  emailSent: boolean;
  /** Solo se entrega como respaldo una sola vez si falla el envío del correo. */
  temporaryPassword?: string;
}

/**
 * Restablecer el acceso de un administrador o chofer (RF-119): cierra sus sesiones, invalida
 * enlaces anteriores y envía un enlace de un solo uso (30 min). Si el correo falla, devuelve
 * una contraseña temporal de respaldo una sola vez (`mustChangePassword = true`).
 */
export function createResetStaffPassword(deps: ResetStaffPasswordDeps) {
  return async function resetStaffPassword(
    actor: StaffActor,
    staffId: unknown,
  ): Promise<StaffPasswordReset> {
    const account = await findStaffOrFail(deps.staff, staffId);
    const now = deps.clock.now();
    const temporaryPassword = deps.generatePassword();
    const resetToken = deps.tokens.generate();

    const reset = await deps.staff.resetPassword(
      account.id,
      await deps.hasher.hash(temporaryPassword),
      {
        tokenHash: deps.tokens.hash(resetToken),
        expiresAt: minutesAfter(now, PASSWORD_RESET_MINUTES),
      },
      {
        userId: actor.id,
        action: "STAFF_PASSWORD_RESET",
        details: { delivery: "INVITATION_LINK" },
      },
    );
    if (!reset) throw STAFF_NOT_FOUND;

    const emailSent = await sendWithoutFailing(
      deps.mailer,
      deps.audit,
      actor,
      account,
      staffPasswordResetEmail(
        account.email,
        account.fullName,
        deps.appUrl,
        resetToken,
        PASSWORD_RESET_MINUTES,
      ),
    );
    return emailSent ? { emailSent: true } : { emailSent: false, temporaryPassword };
  };
}
