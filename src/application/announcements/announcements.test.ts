import { describe, expect, it } from "vitest";

import type { Clock } from "@/application/shared/ports";
import { DomainError } from "@/domain/shared/domain-error";

import { createCloseAnnouncement } from "./close-announcement";
import { createListPassengerNotices } from "./list-passenger-notices";
import type {
  ActiveDockSuspensionRecord,
  AnnouncementActor,
  AnnouncementRecord,
  AnnouncementRepository,
  CreateAnnouncementData,
  DockOption,
} from "./ports";
import { createPublishAnnouncement } from "./publish-announcement";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";

class InMemoryAnnouncementRepository implements AnnouncementRepository {
  docks: DockOption[] = [
    { id: DOCK_COA, code: "COA", name: "Coatzacoalcos" },
    { id: DOCK_VAL, code: "VAL", name: "Villa Allende" },
  ];
  announcements: AnnouncementRecord[] = [];
  suspensions: ActiveDockSuspensionRecord[] = [];
  auditEvents: Array<{ action: string; entityId: string; adminId: string }> = [];

  async listDocks(): Promise<DockOption[]> {
    return this.docks;
  }

  async findById(announcementId: string): Promise<AnnouncementRecord | null> {
    return this.announcements.find((item) => item.id === announcementId) ?? null;
  }

  async publish(data: CreateAnnouncementData): Promise<AnnouncementRecord> {
    const dock = data.dockId ? (this.docks.find((d) => d.id === data.dockId) ?? null) : null;
    const created: AnnouncementRecord = {
      id: `33333333-3333-4333-8333-${String(this.announcements.length + 1).padStart(12, "0")}`,
      dockId: data.dockId,
      dockName: dock?.name ?? null,
      icon: data.icon,
      title: data.title,
      message: data.message,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      createdById: data.createdById,
      createdByName: "Administrador de prueba",
    };
    this.announcements.unshift(created);
    this.auditEvents.push({
      action: "ANNOUNCEMENT_PUBLISHED",
      entityId: created.id,
      adminId: data.createdById,
    });
    return created;
  }

  async closeEarly(
    announcementId: string,
    adminId: string,
    closedAt: Date,
  ): Promise<AnnouncementRecord> {
    const found = this.announcements.find((item) => item.id === announcementId);
    if (!found) {
      throw new DomainError("ANNOUNCEMENT_NOT_FOUND", "El aviso no existe.");
    }
    if (found.endsAt !== null && found.endsAt.getTime() <= closedAt.getTime()) {
      throw new DomainError("ANNOUNCEMENT_ALREADY_ENDED", "El aviso ya finalizó.");
    }
    found.endsAt = closedAt;
    this.auditEvents.push({
      action: "ANNOUNCEMENT_CLOSED",
      entityId: announcementId,
      adminId,
    });
    return found;
  }

  async listAdminAnnouncements(): Promise<AnnouncementRecord[]> {
    return this.announcements;
  }

  async listActivePassengerNotices(): Promise<{
    announcements: AnnouncementRecord[];
    suspensions: ActiveDockSuspensionRecord[];
  }> {
    return {
      announcements: this.announcements,
      suspensions: this.suspensions,
    };
  }
}

describe("announcements application use cases", () => {
  const fixedNow = new Date("2026-11-28T16:00:00.000Z"); // 10:00 a. m. México
  const fixedClock: Clock = { now: () => fixedNow };
  const adminCoa: AnnouncementActor = {
    adminId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    dockId: DOCK_COA,
    actorRole: "ADMIN",
  };
  const adminVal: AnnouncementActor = {
    adminId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    dockId: DOCK_VAL,
    actorRole: "ADMIN",
  };
  const superadmin: AnnouncementActor = {
    adminId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    dockId: null,
    actorRole: "SUPERADMIN",
  };

  it("publica avisos globales y de su propio muelle y registra la acción en bitácora", async () => {
    const repo = new InMemoryAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });

    const globalNotice = await publishAnnouncement(adminCoa, {
      title: "Aviso por norte fuerte",
      message: "El cruce puede presentar demoras por rachas de viento.",
      icon: "WIND",
      dockId: "ALL",
      startsAtRaw: "",
      endsAtRaw: "2026-11-28T18:00",
    });

    expect(globalNotice.dockId).toBeNull();
    expect(globalNotice.dockName).toBeNull();
    expect(globalNotice.icon).toBe("WIND");
    expect(globalNotice.startsAt.toISOString()).toBe("2026-11-28T16:00:00.000Z");
    expect(globalNotice.endsAt?.toISOString()).toBe("2026-11-29T00:00:00.000Z");

    const dockNotice = await publishAnnouncement(adminCoa, {
      title: "Mantenimiento en rampa",
      message: "Abordaje vehicular por rampa norte.",
      dockId: DOCK_COA,
      startsAtRaw: "2026-11-28T10:00",
      endsAtRaw: "",
    });

    expect(dockNotice.dockName).toBe("Coatzacoalcos");
    expect(dockNotice.icon).toBe("INFO");
    expect(dockNotice.endsAt).toBeNull();
    expect(repo.auditEvents).toHaveLength(2);
    expect(repo.auditEvents[0]?.action).toBe("ANNOUNCEMENT_PUBLISHED");
  });

  it("impide publicar avisos para un muelle distinto al asignado al administrador", async () => {
    const repo = new InMemoryAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });

    await expect(
      publishAnnouncement(adminCoa, {
        title: "Aviso en otro muelle",
        message: "Intento de publicar en Villa Allende siendo admin de Coatzacoalcos.",
        dockId: DOCK_VAL,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN_DOCK" });

    await expect(
      publishAnnouncement(
        { adminId: adminCoa.adminId, dockId: null, actorRole: "ADMIN" },
        {
          title: "Admin sin muelle",
          message: "No tiene muelle asignado y no puede elegir uno específico.",
          dockId: DOCK_COA,
        },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN_DOCK" });

    expect(repo.announcements).toHaveLength(0);
  });

  it("rechaza entradas inválidas o rangos de vigencia incoherentes", async () => {
    const repo = new InMemoryAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });

    await expect(
      publishAnnouncement(adminCoa, {
        title: "No",
        message: "Texto válido",
        dockId: "ALL",
      }),
    ).rejects.toThrow(DomainError);

    await expect(
      publishAnnouncement(adminCoa, {
        title: "Aviso con rango inválido",
        message: "La fecha fin es anterior al inicio.",
        dockId: "ALL",
        startsAtRaw: "2026-11-28T12:00",
        endsAtRaw: "2026-11-28T11:00",
      }),
    ).rejects.toThrow(DomainError);

    await expect(
      publishAnnouncement(adminCoa, {
        title: "Aviso con ícono inválido",
        message: "El ícono no pertenece al catálogo.",
        icon: "TSUNAMI",
        dockId: "ALL",
      }),
    ).rejects.toMatchObject({ code: "INVALID_ANNOUNCEMENT_INPUT" });

    await expect(
      publishAnnouncement(
        {
          adminId: adminCoa.adminId,
          dockId: "99999999-9999-4999-8999-999999999999",
          actorRole: "ADMIN",
        },
        {
          title: "Muelle inexistente",
          message: "Aviso para muelle desconocido.",
          dockId: "99999999-9999-4999-8999-999999999999",
        },
      ),
    ).rejects.toMatchObject({ code: "INVALID_DOCK" });
  });

  it("solo permite cerrar avisos de su muelle o los que publicó el mismo admin", async () => {
    const repo = new InMemoryAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });
    const closeAnnouncement = createCloseAnnouncement({ repo, clock: fixedClock });

    const coaNotice = await publishAnnouncement(adminCoa, {
      title: "Aviso en Coatzacoalcos",
      message: "Operación en muelle Coatzacoalcos.",
      dockId: DOCK_COA,
    });

    const globalByCoa = await publishAnnouncement(adminCoa, {
      title: "Aviso global de Coa",
      message: "Comunicado general.",
      dockId: "ALL",
    });

    // Un admin de otro muelle (Villa Allende) NO puede cerrar avisos de Coatzacoalcos ni globales de otro admin
    await expect(
      closeAnnouncement(adminVal, { announcementId: coaNotice.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN_ANNOUNCEMENT_CLOSE" });

    await expect(
      closeAnnouncement(adminVal, { announcementId: globalByCoa.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN_ANNOUNCEMENT_CLOSE" });

    // Otro admin del MISMO muelle (Coatzacoalcos) SÍ puede cerrar el aviso de su muelle
    const anotherAdminSameDock: AnnouncementActor = {
      adminId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      dockId: DOCK_COA,
      actorRole: "ADMIN",
    };
    const closedByDockPeer = await closeAnnouncement(anotherAdminSameDock, {
      announcementId: coaNotice.id,
    });
    expect(closedByDockPeer.endsAt?.toISOString()).toBe("2026-11-28T16:00:00.000Z");

    // El autor original SÍ puede cerrar su aviso global
    const closedByAuthor = await closeAnnouncement(adminCoa, {
      announcementId: globalByCoa.id,
    });
    expect(closedByAuthor.endsAt?.toISOString()).toBe("2026-11-28T16:00:00.000Z");

    // No se puede cerrar dos veces
    await expect(
      closeAnnouncement(adminCoa, { announcementId: globalByCoa.id }),
    ).rejects.toMatchObject({ code: "ANNOUNCEMENT_ALREADY_ENDED" });
  });

  it("lista para el pasajero únicamente avisos vigentes y suspensiones activas de muelle", async () => {
    const repo = new InMemoryAnnouncementRepository();
    repo.announcements.push(
      {
        id: "a-active",
        dockId: DOCK_COA,
        dockName: "Coatzacoalcos",
        icon: "WAVES",
        title: "Oleaje moderado",
        message: "Abordar con precaución.",
        startsAt: new Date("2026-11-28T15:00:00.000Z"),
        endsAt: new Date("2026-11-28T19:00:00.000Z"),
        createdById: adminCoa.adminId,
        createdByName: "Admin",
      },
      {
        id: "a-expired",
        dockId: null,
        dockName: null,
        icon: "INFO",
        title: "Aviso pasado",
        message: "Ya venció.",
        startsAt: new Date("2026-11-28T10:00:00.000Z"),
        endsAt: new Date("2026-11-28T15:00:00.000Z"),
        createdById: adminCoa.adminId,
        createdByName: "Admin",
      },
      {
        id: "a-future",
        dockId: null,
        dockName: null,
        icon: "RAIN",
        title: "Aviso futuro",
        message: "Aún no empieza.",
        startsAt: new Date("2026-11-28T18:00:00.000Z"),
        endsAt: null,
        createdById: adminCoa.adminId,
        createdByName: "Admin",
      },
    );

    repo.suspensions.push({
      id: "s-1",
      dockId: DOCK_VAL,
      dockName: "Villa Allende",
      reason: "Cierre de puerto por Capitanía",
      startsAt: new Date("2026-11-28T15:30:00.000Z"),
      endsAt: null,
    });

    const listPassengerNotices = createListPassengerNotices({ repo, clock: fixedClock });
    const notices = await listPassengerNotices();

    expect(notices.announcements).toHaveLength(1);
    expect(notices.announcements[0]?.title).toBe("Oleaje moderado");
    expect(notices.announcements[0]?.icon).toBe("WAVES");
    expect(notices.announcements[0]?.scopeLabel).toBe("Muelle Coatzacoalcos");

    expect(notices.suspensions).toHaveLength(1);
    expect(notices.suspensions[0]?.dockName).toBe("Villa Allende");
    expect(notices.suspensions[0]?.reason).toBe("Cierre de puerto por Capitanía");
  });

  it("permite al superadministrador publicar y cerrar avisos en cualquier muelle o generales y rechaza muelles inexistentes", async () => {
    const repo = new InMemoryAnnouncementRepository();
    const publishAnnouncement = createPublishAnnouncement({ repo, clock: fixedClock });
    const closeAnnouncement = createCloseAnnouncement({ repo, clock: fixedClock });

    const valNotice = await publishAnnouncement(superadmin, {
      title: "Aviso en Villa Allende",
      message: "Mantenimiento preventivo en muelle Villa Allende.",
      dockId: DOCK_VAL,
    });
    expect(valNotice.dockId).toBe(DOCK_VAL);
    expect(valNotice.dockName).toBe("Villa Allende");

    const globalNotice = await publishAnnouncement(superadmin, {
      title: "Aviso general",
      message: "Comunicado para ambos muelles.",
      dockId: "ALL",
    });
    expect(globalNotice.dockId).toBeNull();

    const coaByAdmin = await publishAnnouncement(adminCoa, {
      title: "Aviso de admin Coa",
      message: "Publicado por un admin de Coatzacoalcos.",
      dockId: DOCK_COA,
    });

    // Superadmin puede finalizar avisos publicados por otros en cualquier muelle
    const closedBySuper = await closeAnnouncement(superadmin, { announcementId: coaByAdmin.id });
    expect(closedBySuper.endsAt?.toISOString()).toBe("2026-11-28T16:00:00.000Z");

    // Superadmin con muelle inexistente es rechazado
    await expect(
      publishAnnouncement(superadmin, {
        title: "Muelle desconocido",
        message: "No debería permitir un muelle inexistente.",
        dockId: "99999999-9999-4999-8999-999999999999",
      }),
    ).rejects.toMatchObject({ code: "INVALID_DOCK" });

    // Rol inválido es rechazado
    await expect(
      publishAnnouncement(
        {
          adminId: superadmin.adminId,
          dockId: null,
          actorRole: "PASSENGER" as AnnouncementActor["actorRole"],
        },
        {
          title: "Rol inválido",
          message: "No debería permitirse.",
          dockId: "ALL",
        },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN_ROLE" });
  });
});
