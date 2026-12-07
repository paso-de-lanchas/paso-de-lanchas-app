import { beforeEach, describe, expect, it } from "vitest";

import {
  emailTokenState,
  PASSWORD_RESET_MINUTES,
  STAFF_INVITATION_HOURS,
} from "@/domain/auth/email-token";

import {
  fakeHasher,
  fakeTokens,
  fixedClock,
  memoryAudit,
  memoryMailer,
} from "../auth/test-doubles";
import { InputError } from "../shared/input-error";
import { createCreateStaffAccount } from "./create-staff-account";
import { createGetStaffAccount, createListDocks, createListStaff } from "./list-staff";
import { createResetStaffPassword } from "./reset-staff-password";
import { createSetStaffArea } from "./set-staff-area";
import { createSetStaffStatus } from "./set-staff-status";
import { DOCKS, memoryStaff, memoryStaffUser, type MemoryStaffUser } from "./test-doubles";
import { createUnlockStaffAccount } from "./unlock-staff-account";

const actor = { id: "00000000-0000-4000-8000-0000000000aa" };
const APP_URL = "http://localhost:3000";

function setup(users: MemoryStaffUser[] = []) {
  const audit = memoryAudit();
  const staff = memoryStaff(users, audit);
  const mailer = memoryMailer();
  const clock = fixedClock("2026-11-24T12:00:00Z");
  const tokens = fakeTokens();
  let counter = 0;
  const generatePassword = () => `Temporal${++counter}xyz`;
  const deps = {
    staff,
    audit,
    mailer,
    clock,
    tokens,
    hasher: fakeHasher,
    generatePassword,
    appUrl: APP_URL,
  };
  return {
    ...deps,
    create: createCreateStaffAccount(deps),
    setStatus: createSetStaffStatus(deps),
    setArea: createSetStaffArea(deps),
    unlock: createUnlockStaffAccount(deps),
    resetPassword: createResetStaffPassword(deps),
    list: createListStaff(deps),
    get: createGetStaffAccount(deps),
    docks: createListDocks(deps),
  };
}

const newAdmin = {
  fullName: "Ana Taquillera",
  email: "  Ana.Taquilla@PasoLanchas.test ",
  phone: "921 123 4567",
  role: "ADMIN",
  dockId: DOCKS[0].id,
};

async function expectFieldError(promise: Promise<unknown>, field: string, text: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(InputError);
  expect((error as InputError).fieldErrors).toMatchObject({
    [field]: expect.stringContaining(text),
  });
}

describe("crear cuenta del personal con invitación por enlace (RF-116, RF-117)", () => {
  it("crea un administrador pendiente de primer acceso, envía enlace de 48 h y nunca manda contraseña por correo", async () => {
    const s = setup();
    const result = await s.create(actor, newAdmin);

    expect(result.emailSent).toBe(true);
    // Cuando el correo sí sale, la contraseña temporal de respaldo no se expone.
    expect(result.temporaryPassword).toBeUndefined();

    const user = s.staff.users[0];
    expect(user).toMatchObject({
      email: "ana.taquilla@pasolanchas.test",
      phone: "9211234567",
      role: "ADMIN",
      dockId: DOCKS[0].id,
      status: "ACTIVE",
      mustChangePassword: true,
    });
    expect(user.resetTokens).toHaveLength(1);
    expect(user.resetTokens[0].tokenHash).toBe("sha256:token-1");
    expect(user.resetTokens[0].expiresAt.toISOString()).toBe("2026-11-26T12:00:00.000Z");

    // El enlace vence exactamente a las 48 h y es de un solo uso.
    const token = user.resetTokens[0];
    expect(emailTokenState(token, new Date("2026-11-26T11:59:59.000Z"))).toBe("VALID");
    expect(emailTokenState(token, new Date("2026-11-26T12:00:00.000Z"))).toBe("EXPIRED");
    expect(
      emailTokenState(
        { ...token, usedAt: new Date("2026-11-24T13:00:00.000Z") },
        new Date("2026-11-24T14:00:00.000Z"),
      ),
    ).toBe("USED");

    expect(s.mailer.sent[0].to).toBe("ana.taquilla@pasolanchas.test");
    expect(s.mailer.sent[0].subject).toBe("Activa tu cuenta de Paso de Lanchas");
    expect(s.mailer.sent[0].text).toContain(`${APP_URL}/recuperar/token-1`);
    expect(s.mailer.sent[0].text).toContain(`${STAFF_INVITATION_HOURS} horas`);
    expect(s.mailer.sent[0].text).toContain("administrador");
    // Nunca se envía contraseña por correo.
    expect(s.mailer.sent[0].text).not.toContain("Temporal1xyz");
    expect(s.mailer.sent[0].html).not.toContain("Temporal1xyz");

    expect(s.audit.entries).toEqual([
      expect.objectContaining({
        userId: actor.id,
        action: "STAFF_ACCOUNT_CREATED",
        entityId: user.id,
        details: {
          role: "ADMIN",
          dockId: DOCKS[0].id,
          vesselScope: null,
          delivery: "INVITATION_LINK",
        },
      }),
    ]);
    // Ni contraseña ni token en claro en la bitácora.
    expect(JSON.stringify(s.audit.entries)).not.toContain("Temporal1xyz");
    expect(JSON.stringify(s.audit.entries)).not.toContain("token-1");
  });

  it("crea un chofer sin muelle aunque se mande uno", async () => {
    const s = setup();
    await s.create(actor, { ...newAdmin, email: "chofer@pasolanchas.test", role: "DRIVER" });
    expect(s.staff.users[0]).toMatchObject({ role: "DRIVER", dockId: null });
    expect(s.mailer.sent[0].text).toContain("chofer");
  });

  it("pide muelle al administrador y rechaza uno que no existe", async () => {
    const s = setup();
    await expectFieldError(
      s.create(actor, { ...newAdmin, dockId: "" }),
      "dockId",
      "necesita un muelle",
    );
    await expectFieldError(
      s.create(actor, { ...newAdmin, dockId: "00000000-0000-4000-8000-000000000099" }),
      "dockId",
      "de la lista",
    );
    expect(s.staff.users).toHaveLength(0);
  });

  it("no deja crear superadministradores ni pasajeros", async () => {
    const s = setup();
    await expectFieldError(s.create(actor, { ...newAdmin, role: "SUPERADMIN" }), "role", "Elige");
    await expectFieldError(s.create(actor, { ...newAdmin, role: "PASSENGER" }), "role", "Elige");
  });

  it("valida nombre, correo y celular", async () => {
    const s = setup();
    const error = (await s
      .create(actor, { fullName: "A", email: "no-es-correo", phone: "123", role: "DRIVER" })
      .catch((e: unknown) => e)) as InputError;
    expect(Object.keys(error.fieldErrors).sort()).toEqual(["email", "fullName", "phone"]);
  });

  it("rechaza un correo que ya usa otra cuenta", async () => {
    const s = setup([
      memoryStaffUser({ email: "ana.taquilla@pasolanchas.test", role: "PASSENGER" }),
    ]);
    await expectFieldError(s.create(actor, newAdmin), "email", "Ya existe");
    expect(s.audit.entries).toHaveLength(0);
  });

  it("si el correo falla, devuelve la contraseña temporal de respaldo una sola vez y audita el fallo", async () => {
    const s = setup();
    s.mailer.send = async () => {
      throw new Error("SMTP caído");
    };
    const result = await s.create(actor, newAdmin);
    expect(result).toMatchObject({ temporaryPassword: "Temporal1xyz", emailSent: false });
    expect(s.staff.users[0]).toMatchObject({
      mustChangePassword: true,
      passwordHash: "hash:Temporal1xyz",
    });
    expect(s.audit.entries.map((e) => e.action)).toEqual([
      "STAFF_ACCOUNT_CREATED",
      "STAFF_EMAIL_FAILED",
    ]);
  });
});

describe("desactivar y reactivar (RF-118)", () => {
  let driver: MemoryStaffUser;
  beforeEach(() => {
    driver = memoryStaffUser({ role: "DRIVER" });
  });

  it.each(["", "BORRAR", null, undefined])(
    "una acción desconocida (%s) se rechaza sin cambiar nada",
    async (change) => {
      const s = setup([driver]);
      await expect(s.setStatus(actor, driver.id, change)).rejects.toMatchObject({
        code: "INVALID_STATUS_CHANGE",
      });
      expect(driver).toMatchObject({ status: "ACTIVE", sessions: 2 });
      expect(s.audit.entries).toHaveLength(0);
    },
  );

  it("desactivar cierra sus sesiones y queda en la bitácora", async () => {
    const s = setup([driver]);
    await s.setStatus(actor, driver.id, "DEACTIVATE");
    expect(driver).toMatchObject({ status: "INACTIVE", sessions: 0 });
    expect(s.audit.entries[0]).toMatchObject({
      action: "STAFF_ACCOUNT_DEACTIVATED",
      entityId: driver.id,
      details: { from: "ACTIVE", to: "INACTIVE" },
    });
  });

  it("reactiva una cuenta desactivada y no repite cambios", async () => {
    const s = setup([driver]);
    await s.setStatus(actor, driver.id, "DEACTIVATE");
    await expect(s.setStatus(actor, driver.id, "DEACTIVATE")).rejects.toThrow(
      "ya está desactivada",
    );
    await s.setStatus(actor, driver.id, "REACTIVATE");
    expect(driver.status).toBe("ACTIVE");
    await expect(s.setStatus(actor, driver.id, "REACTIVATE")).rejects.toThrow("ya está activa");
  });

  it("si otra petición cambió el estado primero, avisa", async () => {
    const s = setup([driver]);
    const original = s.staff.setStatus;
    s.staff.setStatus = async (id, from, to, entry) => {
      driver.status = "INACTIVE";
      return original(id, from, to, entry);
    };
    await expect(s.setStatus(actor, driver.id, "DEACTIVATE")).rejects.toThrow("cambió mientras");
    expect(s.audit.entries).toHaveLength(0);
  });

  it("no puede tocar a un superadministrador (ni a sí mismo) ni a un pasajero", async () => {
    const superadmin = memoryStaffUser({ id: actor.id, role: "SUPERADMIN" });
    const passenger = memoryStaffUser({ role: "PASSENGER" });
    const s = setup([superadmin, passenger]);
    for (const id of [superadmin.id, passenger.id, "no-es-uuid", undefined]) {
      await expect(s.setStatus(actor, id, "DEACTIVATE")).rejects.toMatchObject({
        code: "STAFF_NOT_FOUND",
      });
    }
    expect(superadmin.status).toBe("ACTIVE");
    expect(passenger.status).toBe("ACTIVE");
  });
});

describe("desbloquear (RF-118)", () => {
  it("limpia los intentos fallidos y el bloqueo", async () => {
    const admin = memoryStaffUser({
      role: "ADMIN",
      failedLoginAttempts: 0,
      lockedUntil: new Date("2026-11-24T12:10:00Z"),
    });
    const s = setup([admin]);
    await s.unlock(actor, admin.id);
    expect(admin).toMatchObject({ failedLoginAttempts: 0, lockedUntil: null });
    expect(s.audit.entries[0].action).toBe("STAFF_ACCOUNT_UNLOCKED");
  });

  it("avisa si la cuenta no tiene bloqueo", async () => {
    const s = setup([memoryStaffUser({ lockedUntil: new Date("2026-11-24T11:00:00Z") })]);
    await expect(s.unlock(actor, s.staff.users[0].id)).rejects.toMatchObject({
      code: "NOT_LOCKED",
    });
  });
});

describe("restablecer el acceso del personal (RF-119)", () => {
  it("cierra sesiones, invalida enlaces previos y manda enlace de un solo uso de 30 min", async () => {
    const driver = memoryStaffUser({ failedLoginAttempts: 3, email: "chofer@pasolanchas.test" });
    const s = setup([driver]);
    const result = await s.resetPassword(actor, driver.id);

    expect(result).toEqual({ emailSent: true });
    expect(driver).toMatchObject({
      mustChangePassword: true,
      failedLoginAttempts: 0,
      sessions: 0,
    });
    expect(driver.resetTokens).toHaveLength(1);
    expect(driver.resetTokens[0].tokenHash).toBe("sha256:token-1");
    expect(driver.resetTokens[0].expiresAt.toISOString()).toBe("2026-11-24T12:30:00.000Z");
    expect(emailTokenState(driver.resetTokens[0], new Date("2026-11-24T12:30:00.000Z"))).toBe(
      "EXPIRED",
    );

    expect(s.mailer.sent[0]).toMatchObject({
      to: "chofer@pasolanchas.test",
      subject: "Restablece tu acceso · Paso de Lanchas",
    });
    expect(s.mailer.sent[0].html).toContain(`${APP_URL}/recuperar/token-1`);
    expect(s.mailer.sent[0].text).toContain(`${PASSWORD_RESET_MINUTES} minutos`);
    expect(s.mailer.sent[0].html).not.toContain("Temporal1xyz");
    expect(s.audit.entries[0]).toMatchObject({
      action: "STAFF_PASSWORD_RESET",
      entityId: driver.id,
    });
  });

  it("si el correo falla al restablecer, entrega contraseña temporal de respaldo una sola vez", async () => {
    const driver = memoryStaffUser({ email: "chofer@pasolanchas.test" });
    const s = setup([driver]);
    s.mailer.send = async () => {
      throw new Error("Brevo no responde");
    };
    const result = await s.resetPassword(actor, driver.id);
    expect(result).toEqual({ emailSent: false, temporaryPassword: "Temporal1xyz" });
    expect(s.audit.entries.map((e) => e.action)).toEqual([
      "STAFF_PASSWORD_RESET",
      "STAFF_EMAIL_FAILED",
    ]);
  });

  it("no restablece la de un superadministrador", async () => {
    const superadmin = memoryStaffUser({ role: "SUPERADMIN" });
    const s = setup([superadmin]);
    await expect(s.resetPassword(actor, superadmin.id)).rejects.toMatchObject({
      code: "STAFF_NOT_FOUND",
    });
    expect(superadmin.passwordHash).toBe("hash:anterior-2026");
  });
});

describe("lista del personal", () => {
  it("solo muestra administradores y choferes, con filtros por rol, estado y búsqueda", async () => {
    const s = setup([
      memoryStaffUser({ fullName: "Laura Ríos", email: "laura@pasolanchas.test", role: "ADMIN" }),
      memoryStaffUser({
        fullName: "Jorge Ávila",
        email: "jorge@pasolanchas.test",
        role: "DRIVER",
        status: "INACTIVE",
      }),
      memoryStaffUser({
        fullName: "Sofía Méndez",
        email: "sofia@pasolanchas.test",
        role: "DRIVER",
        mustChangePassword: true,
      }),
      memoryStaffUser({ role: "SUPERADMIN" }),
      memoryStaffUser({ role: "PASSENGER" }),
    ]);
    expect((await s.list()).accounts).toHaveLength(3);
    expect((await s.list({ role: "DRIVER", status: "INACTIVE" })).accounts).toHaveLength(1);
    expect((await s.list({ effectiveStatus: "PENDING_FIRST_ACCESS" })).accounts).toHaveLength(1);
    expect((await s.list({ search: "laura" })).accounts.map((a) => a.email)).toEqual([
      "laura@pasolanchas.test",
    ]);
    // Un filtro desconocido se ignora.
    expect((await s.list({ role: "SUPERADMIN", status: "x" })).filter).toEqual({});
    expect(await s.docks()).toEqual(DOCKS);
    await expect(s.get(s.staff.users[3].id)).rejects.toMatchObject({ code: "STAFF_NOT_FOUND" });
    expect((await s.get(s.staff.users[0].id)).role).toBe("ADMIN");
  });

  describe("área del administrador (General, Lanchas, Transbordador)", () => {
    it("crea un administrador de Transbordador y a un chofer nunca le pone área", async () => {
      const s = setup();
      await s.create(actor, { ...newAdmin, vesselScope: "FERRY" });
      expect(s.staff.users[0]).toMatchObject({ role: "ADMIN", vesselScope: "FERRY" });

      await s.create(actor, {
        ...newAdmin,
        email: "chofer.area@pasolanchas.test",
        role: "DRIVER",
        vesselScope: "BOAT",
      });
      expect(s.staff.users[1]).toMatchObject({ role: "DRIVER", vesselScope: null });
    });

    it("cambia el área, cierra sus sesiones y guarda la bitácora", async () => {
      const admin = memoryStaffUser({ role: "ADMIN", dockId: DOCKS[0].id, sessions: 3 });
      const s = setup([admin]);

      await expect(s.setArea(actor, admin.id, "BOAT")).resolves.toBe("BOAT");

      expect(admin).toMatchObject({ vesselScope: "BOAT", sessions: 0 });
      expect(s.audit.entries).toEqual([
        expect.objectContaining({
          action: "STAFF_AREA_CHANGED",
          entityId: admin.id,
          details: { from: "General", to: "Lanchas" },
        }),
      ]);
    });

    it("rechaza un área inválida, la misma área o cambiar el área de un chofer", async () => {
      const admin = memoryStaffUser({ role: "ADMIN", dockId: DOCKS[0].id, vesselScope: "FERRY" });
      const driver = memoryStaffUser({ role: "DRIVER" });
      const s = setup([admin, driver]);

      await expect(s.setArea(actor, admin.id, "LANCHA")).rejects.toMatchObject({
        code: "INVALID_AREA",
      });
      await expect(s.setArea(actor, admin.id, "FERRY")).rejects.toMatchObject({
        code: "AREA_UNCHANGED",
      });
      await expect(s.setArea(actor, driver.id, "BOAT")).rejects.toMatchObject({
        code: "AREA_ONLY_FOR_ADMIN",
      });
      expect(s.audit.entries).toHaveLength(0);
    });
  });
});
