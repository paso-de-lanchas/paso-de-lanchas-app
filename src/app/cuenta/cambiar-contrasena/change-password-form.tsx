"use client";

import { useActionState, useRef, useState } from "react";

import {
  FormAlert,
  NEW_PASSWORD_HELP,
  NEW_PASSWORD_PATTERN,
  PasswordField,
  SubmitButton,
} from "@/components/form-fields";
import { useFormValidation } from "@/components/forms/use-form-validity";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

import { changePasswordAction, type ChangePasswordState } from "./actions";

export function ChangePasswordForm({ temporary }: { temporary: boolean }) {
  const [state, formAction, pending] = useActionState<ChangePasswordState, FormData>(
    changePasswordAction,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const confirmedRef = useRef(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { isValid, issues } = useFormValidation(formRef, state);
  const errors = state.fieldErrors ?? {};

  return (
    <>
      <form
        ref={formRef}
        action={formAction}
        onSubmit={(event) => {
          if (confirmedRef.current) {
            confirmedRef.current = false;
            return;
          }
          event.preventDefault();
          if (formRef.current?.reportValidity()) {
            setConfirmOpen(true);
          }
        }}
        className="flex w-full flex-col gap-5 text-left"
      >
        <PasswordField
          name="currentPassword"
          label={temporary ? "Contraseña temporal" : "Contraseña actual"}
          autoComplete="current-password"
          error={errors.currentPassword}
        />
        <PasswordField
          name="password"
          label="Contraseña nueva"
          autoComplete="new-password"
          minLength={8}
          pattern={NEW_PASSWORD_PATTERN}
          title={NEW_PASSWORD_HELP}
          help={NEW_PASSWORD_HELP}
          error={errors.password}
        />
        <PasswordField
          name="confirmPassword"
          label="Repite la contraseña nueva"
          autoComplete="new-password"
          minLength={8}
          error={errors.confirmPassword}
        />
        <FormAlert message={state.error} />
        <SubmitButton
          pending={pending}
          pendingLabel="Guardando…"
          disabled={!isValid}
          issues={issues}
        >
          Cambiar contraseña
        </SubmitButton>
        <p className="text-ink-muted text-center text-sm leading-relaxed">
          Al cambiarla se cierran tus sesiones en otros dispositivos.
        </p>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Cambiar tu contraseña?"
        description="Se guardará tu nueva contraseña y se cerrarán tus sesiones en otros dispositivos."
        confirmLabel="Sí, cambiar contraseña"
        pending={pending}
        onConfirm={() => {
          setConfirmOpen(false);
          confirmedRef.current = true;
          formRef.current?.requestSubmit();
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
