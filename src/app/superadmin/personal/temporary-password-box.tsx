import { TriangleAlert } from "lucide-react";

/**
 * Contraseña temporal de respaldo: solo se muestra cuando el envío del correo de invitación o
 * restablecimiento falló (Brevo caído o sin configurar). No se vuelve a mostrar.
 */
export function TemporaryPasswordBox({
  password,
  email,
  emailSent,
}: {
  password: string;
  email: string;
  emailSent: boolean;
}) {
  return (
    <div className="bg-warning-bg text-warning-ink flex flex-col gap-2 rounded-2xl border border-[#9a5b00]/30 p-4">
      <div className="flex items-center gap-2">
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        <p className="text-sm font-bold">
          {emailSent ? "Contraseña temporal" : "Respaldo: el correo no pudo enviarse"}
        </p>
      </div>
      <code
        data-testid="temporary-password"
        className="text-ink rounded-xl bg-white px-3 py-2 text-center font-mono text-xl font-bold tracking-wider select-all"
      >
        {password}
      </code>
      <p className="text-sm">
        Cópiala o díctala ahora: <strong>no se volverá a mostrar</strong>. Al entrar tendrá que
        elegir una contraseña nueva.
      </p>
      <p className="text-xs">
        {emailSent
          ? `También se notificó a ${email}.`
          : `No se pudo enviar el enlace de acceso a ${email}. Entrégasela en persona o revisa la configuración SMTP.`}
      </p>
    </div>
  );
}
