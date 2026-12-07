import { describe, expect, it } from "vitest";

import { fixedClock, memoryAudit } from "../auth/test-doubles";
import { InputError } from "../shared/input-error";
import type { ChangeAudit } from "../shared/ports";
import { DOCKS } from "../staff/test-doubles";
import {
  createApproveDevice,
  createListDevices,
  createListDevicesOverview,
  createRenameDevice,
  createRevokeDevice,
  createSetDeviceArea,
} from "./device-use-cases";
import type { DeviceAdminRepository, DeviceView } from "./ports";

const actor = { id: "00000000-0000-4000-8000-0000000000aa" };
const ADMIN_ID = "00000000-0000-4000-8000-000000000d01";
const OFFICE_ID = "00000000-0000-4000-8000-000000000d02";
const APPROVED_ID = "00000000-0000-4000-8000-000000000d03";

function device(overrides: Partial<DeviceView>): DeviceView {
  return {
    id: ADMIN_ID,
    name: "Computadora de Admin",
    status: "PENDING",
    dockId: DOCKS[0].id,
    dockName: DOCKS[0].name,
    vesselScope: null,
    requestedBy: {
      fullName: "Admin",
      email: "admin@pasolanchas.test",
      role: "ADMIN",
      dockId: DOCKS[0].id,
      vesselScope: null,
    },
    requestedAt: new Date("2026-11-24T10:00:00Z"),
    approvedByName: null,
    approvedAt: null,
    lastSeenAt: null,
    ...overrides,
  };
}

function setup() {
  const items: (DeviceView & { sessions: number; approvedById?: string })[] = [
    { ...device({}), sessions: 0 },
    {
      ...device({
        id: OFFICE_ID,
        dockId: null,
        dockName: null,
        requestedBy: {
          fullName: "Super",
          email: "super@pasolanchas.test",
          role: "SUPERADMIN",
          dockId: null,
          vesselScope: null,
        },
      }),
      sessions: 0,
    },
    { ...device({ id: APPROVED_ID, status: "APPROVED", name: "Taquilla COA 1" }), sessions: 2 },
  ];
  const byId = (id: string) => items.find((d) => d.id === id);
  const audit = memoryAudit();
  // Como el repositorio real: el evento se guarda solo si el cambio sí se aplicó.
  const record = (id: string, entry: ChangeAudit) =>
    audit.log({ ...entry, entity: "authorized_device", entityId: id });
  const devices: DeviceAdminRepository = {
    list: async (status) => items.filter((d) => d.status === status),
    // Copia, como Prisma: lo que lee el caso de uso no cambia si después se modifica.
    findById: async (id) => {
      const d = byId(id);
      return d ? { ...d } : null;
    },
    listDocks: async () => DOCKS,
    dockExists: async (id) => DOCKS.some((d) => d.id === id),
    approve: async (id, data, entry) => {
      const d = byId(id)!;
      if (d.status !== "PENDING") return false;
      Object.assign(d, {
        status: "APPROVED",
        name: data.name,
        dockId: data.dockId,
        vesselScope: data.vesselScope,
        approvedById: data.approvedById,
        approvedAt: data.at,
      });
      await record(id, entry);
      return true;
    },
    revoke: async (id, entry) => {
      const d = byId(id)!;
      if (d.status === "REVOKED") return false;
      Object.assign(d, { status: "REVOKED", sessions: 0 });
      await record(id, entry);
      return true;
    },
    rename: async (id, name, entry) => {
      const d = byId(id)!;
      if (d.status === "REVOKED") return false;
      d.name = name;
      await record(id, entry);
      return true;
    },
    setArea: async (id, vesselScope, entry) => {
      const d = byId(id)!;
      if (d.status !== "APPROVED") return false;
      Object.assign(d, { vesselScope, sessions: 0 });
      await record(id, entry);
      return true;
    },
  };
  const deps = { devices, clock: fixedClock("2026-11-24T12:00:00Z") };
  return {
    items,
    devices,
    audit,
    list: createListDevices(deps),
    overview: createListDevicesOverview(deps),
    approve: createApproveDevice(deps),
    revoke: createRevokeDevice(deps),
    rename: createRenameDevice(deps),
    setArea: createSetDeviceArea(deps),
  };
}

describe("computadoras del muelle (RF-120, RF-121)", () => {
  it("lista por estado y, si el estado no existe, muestra las pendientes", async () => {
    const s = setup();
    expect((await s.list("APPROVED")).devices.map((d) => d.id)).toEqual([APPROVED_ID]);
    const pending = await s.list("cualquier-cosa");
    expect(pending.status).toBe("PENDING");
    expect(pending.devices).toHaveLength(2);
    expect(pending.docks).toEqual(DOCKS);

    const overview = await s.overview();
    expect(overview.pending).toHaveLength(2);
    expect(overview.approved).toHaveLength(1);
    expect(overview.revoked).toHaveLength(0);
    expect(overview.docks).toEqual(DOCKS);
  });

  it("aprueba la computadora de un administrador en su muelle, con nombre y bitácora", async () => {
    const s = setup();
    await s.approve(actor, ADMIN_ID, { name: "  Taquilla COA 2 ", dockId: DOCKS[0].id });
    expect(s.items[0]).toMatchObject({
      status: "APPROVED",
      name: "Taquilla COA 2",
      dockId: DOCKS[0].id,
      approvedById: actor.id,
      approvedAt: new Date("2026-11-24T12:00:00Z"),
    });
    expect(s.audit.entries[0]).toMatchObject({
      userId: actor.id,
      action: "DEVICE_APPROVED",
      entity: "authorized_device",
      entityId: ADMIN_ID,
    });
  });

  it("la de un administrador no puede quedar de oficina; la del superadmin sí", async () => {
    const s = setup();
    const error = await s.approve(actor, ADMIN_ID, { name: "Oficina", dockId: "" }).catch((e) => e);
    expect(error).toBeInstanceOf(InputError);
    expect((error as InputError).fieldErrors).toMatchObject({
      dockId: expect.stringContaining("muelle"),
    });

    await s.approve(actor, OFFICE_ID, { name: "Oficina central", dockId: "" });
    expect(s.items[1]).toMatchObject({ status: "APPROVED", dockId: null });
  });

  it("la de un administrador no se aprueba para otro muelle (el login la rechazaría)", async () => {
    const s = setup();
    const error = await s
      .approve(actor, ADMIN_ID, { name: "Taquilla VAL 1", dockId: DOCKS[1].id })
      .catch((e) => e);
    expect(error).toBeInstanceOf(InputError);
    expect((error as InputError).fieldErrors).toMatchObject({
      dockId: expect.stringContaining("muelle de ese administrador"),
    });
    expect(s.items[0].status).toBe("PENDING");
    expect(s.audit.entries).toHaveLength(0);
  });

  it("rechaza un muelle inexistente, un nombre corto y aprobar dos veces", async () => {
    const s = setup();
    await expect(
      s.approve(actor, ADMIN_ID, {
        name: "Taquilla",
        dockId: "00000000-0000-4000-8000-000000000099",
      }),
    ).rejects.toBeInstanceOf(InputError);
    await expect(
      s.approve(actor, ADMIN_ID, { name: "ab", dockId: DOCKS[0].id }),
    ).rejects.toBeInstanceOf(InputError);
    await expect(
      s.approve(actor, APPROVED_ID, { name: "Otra", dockId: DOCKS[0].id }),
    ).rejects.toMatchObject({
      code: "DEVICE_NOT_PENDING",
    });
    await expect(s.approve(actor, "no-es-uuid", { name: "Otra" })).rejects.toMatchObject({
      code: "DEVICE_NOT_FOUND",
    });
  });

  it("si otra petición la aprobó primero, avisa", async () => {
    const s = setup();
    s.devices.approve = async () => false;
    await expect(
      s.approve(actor, ADMIN_ID, { name: "Taquilla", dockId: DOCKS[0].id }),
    ).rejects.toMatchObject({ code: "DEVICE_CHANGED" });
    expect(s.audit.entries).toHaveLength(0);
  });

  it("revocar corta sus sesiones; rechazar una pendiente también es revocarla", async () => {
    const s = setup();
    await s.revoke(actor, APPROVED_ID);
    expect(s.items[2]).toMatchObject({ status: "REVOKED", sessions: 0 });
    expect(s.audit.entries[0]).toMatchObject({
      action: "DEVICE_REVOKED",
      details: { from: "APPROVED" },
    });

    await s.revoke(actor, ADMIN_ID);
    expect(s.items[0].status).toBe("REVOKED");
    await expect(s.revoke(actor, ADMIN_ID)).rejects.toMatchObject({
      code: "DEVICE_ALREADY_REVOKED",
    });
  });

  it("renombra una computadora aprobada pero no una revocada", async () => {
    const s = setup();
    await s.rename(actor, APPROVED_ID, "Taquilla COA principal");
    expect(s.items[2].name).toBe("Taquilla COA principal");
    expect(s.audit.entries[0]).toMatchObject({
      action: "DEVICE_RENAMED",
      details: { from: "Taquilla COA 1", to: "Taquilla COA principal" },
    });

    await s.revoke(actor, APPROVED_ID);
    await expect(s.rename(actor, APPROVED_ID, "Otra vez")).rejects.toMatchObject({
      code: "DEVICE_REVOKED",
    });
    await expect(s.rename(actor, APPROVED_ID, "x")).rejects.toBeInstanceOf(InputError);
  });

  it("aprueba con área compatible y rechaza un área distinta a la del administrador", async () => {
    const s = setup();
    const ferryAdmin = s.items[0];
    ferryAdmin.requestedBy = { ...ferryAdmin.requestedBy, vesselScope: "FERRY" };

    const error = await s
      .approve(actor, ADMIN_ID, {
        name: "Taquilla COA 2",
        dockId: DOCKS[0].id,
        vesselScope: "BOAT",
      })
      .catch((e) => e);
    expect(error).toBeInstanceOf(InputError);
    expect(s.items[0].status).toBe("PENDING");

    await s.approve(actor, ADMIN_ID, {
      name: "Taquilla COA 2",
      dockId: DOCKS[0].id,
      vesselScope: "FERRY",
    });
    expect(s.items[0]).toMatchObject({ status: "APPROVED", vesselScope: "FERRY" });
  });

  it("cambia el área de una computadora aprobada y corta sus sesiones", async () => {
    const s = setup();

    await expect(s.setArea(actor, APPROVED_ID, "BOAT")).resolves.toBe("BOAT");
    expect(s.items[2]).toMatchObject({ vesselScope: "BOAT", sessions: 0 });
    expect(s.audit.entries.at(-1)).toMatchObject({
      action: "DEVICE_AREA_CHANGED",
      details: { from: "General", to: "Lanchas" },
    });

    await expect(s.setArea(actor, APPROVED_ID, "BOAT")).rejects.toMatchObject({
      code: "AREA_UNCHANGED",
    });
    await expect(s.setArea(actor, ADMIN_ID, "BOAT")).rejects.toMatchObject({
      code: "DEVICE_NOT_APPROVED",
    });
  });
});
