import { emailTokenExpiresAt, STAFF_INVITATION_HOURS } from "@/domain/auth/email-token";
import { staffDockFor } from "@/domain/staff/staff-rules";

import type { Mailer, PasswordHasher, TokenService } from "../auth/ports";
import { InputError, parseInput } from "../shared/input-error";
import type { AuditLogger, Clock } from "../shared/ports";
import { staffInvitationEmail } from "./emails";
import type { StaffRepository } from "./ports";
import { type NewStaffField, type NewStaffInput, newStaffSchema } from "./staff-input";
import { sendWithoutFailing, type StaffActor } from "./staff-shared";

export interface CreateStaffAccountDeps {
  staff: StaffRepository;
  hasher: PasswordHasher;
  tokens: TokenService;
  generatePassword: () => string;
  mailer: Mailer;
  audit: AuditLogger;
  clock: Clock;
  appUrl: string;
}

export interface CreatedStaffAccount {
  id: string;
  emailSent: boolean;
  /**
   * Solo se devuelve si el correo NO pudo enviarse, como respaldo de una sola vez para
   * dictarla en persona (`mustChangePassword = true`). Cuando el correo sale bien, es undefined.
   */
  temporaryPassword?: string;
}

/**
 * Crear una cuenta de administrador (con muelle) o de chofer (RF-116, RF-117).
 * Envía una invitación por correo con enlace de un solo uso (48 h) para definir contraseña;
 * si el correo falla, devuelve una contraseña temporal de respaldo una sola vez.
 */
export function createCreateStaffAccount(deps: CreateStaffAccountDeps) {
  return async function createStaffAccount(
    actor: StaffActor,
    input: NewStaffInput,
  ): Promise<CreatedStaffAccount> {
    const data = parseInput<NewStaffField, typeof newStaffSchema>(newStaffSchema, input);
    const dockId = staffDockFor(data.role, data.dockId);
    const vesselScope = data.role === "ADMIN" ? data.vesselScope : null;
    if (dockId && !(await deps.staff.dockExists(dockId))) {
      throw new InputError<NewStaffField>({ dockId: "Elige un muelle de la lista." });
    }

    const now = deps.clock.now();
    const temporaryPassword = deps.generatePassword();
    const inviteToken = deps.tokens.generate();

    // La bitácora y el token de invitación se guardan en la misma transacción que la cuenta.
    // Nunca se registra la contraseña ni el token en claro.
    const created = await deps.staff.create(
      {
        email: data.email,
        fullName: data.fullName,
        phone: data.phone,
        role: data.role,
        dockId,
        vesselScope,
        passwordHash: await deps.hasher.hash(temporaryPassword),
        createdAt: now,
        invitationToken: {
          tokenHash: deps.tokens.hash(inviteToken),
          expiresAt: emailTokenExpiresAt(now, STAFF_INVITATION_HOURS),
        },
      },
      {
        userId: actor.id,
        action: "STAFF_ACCOUNT_CREATED",
        details: { role: data.role, dockId, vesselScope, delivery: "INVITATION_LINK" },
      },
    );
    if (!created) {
      throw new InputError<NewStaffField>({ email: "Ya existe una cuenta con ese correo." });
    }

    const emailSent = await sendWithoutFailing(
      deps.mailer,
      deps.audit,
      actor,
      created,
      staffInvitationEmail(
        data.email,
        data.fullName,
        data.role,
        deps.appUrl,
        inviteToken,
        STAFF_INVITATION_HOURS,
      ),
    );

    return emailSent
      ? { id: created.id, emailSent: true }
      : { id: created.id, emailSent: false, temporaryPassword };
  };
}
