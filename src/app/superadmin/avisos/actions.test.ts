import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnnouncementRepository } from "@/application/announcements/ports";
import type { NotificationRepository } from "@/application/notifications/ports";

const mockAssertRole = vi.fn();
const mockRevalidatePath = vi.fn();

const mockAnnouncementRepo: AnnouncementRepository = {
  listDocks: vi.fn(),
  findById: vi.fn(),
  publish: vi.fn(),
  closeEarly: vi.fn(),
  listAdminAnnouncements: vi.fn(),
  listActivePassengerNotices: vi.fn(),
};

const mockNotificationRepo: NotificationRepository = {
  isNotificationsEnabled: vi.fn(),
  create: vi.fn(),
  createForEnabledPassengers: vi.fn(),
  listByUserId: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  countUnreadByUserId: vi.fn(),
  updatePreferences: vi.fn(),
};

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("next/server", () => ({
  after: () => undefined,
}));

vi.mock("@/infrastructure/notifications/web-push-sender", () => ({
  WebPushSender: class {
    sendToUsers = vi.fn().mockResolvedValue(undefined);
    sendToEnabledPassengers = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock("@/lib/auth/require-role", () => ({
  assertRole: (...args: unknown[]) => mockAssertRole(...args),
}));

vi.mock("@/infrastructure/announcements/prisma-announcement-repository", () => ({
  PrismaAnnouncementRepository: class {
    listDocks = mockAnnouncementRepo.listDocks;
    findById = mockAnnouncementRepo.findById;
    publish = mockAnnouncementRepo.publish;
    closeEarly = mockAnnouncementRepo.closeEarly;
    listAdminAnnouncements = mockAnnouncementRepo.listAdminAnnouncements;
    listActivePassengerNotices = mockAnnouncementRepo.listActivePassengerNotices;
  },
}));

vi.mock("@/infrastructure/notifications/prisma-notification-repository", () => ({
  PrismaNotificationRepository: class {
    isNotificationsEnabled = mockNotificationRepo.isNotificationsEnabled;
    create = mockNotificationRepo.create;
    createForEnabledPassengers = mockNotificationRepo.createForEnabledPassengers;
    listByUserId = mockNotificationRepo.listByUserId;
    markAsRead = mockNotificationRepo.markAsRead;
    markAllAsRead = mockNotificationRepo.markAllAsRead;
    updatePreferences = mockNotificationRepo.updatePreferences;
  },
}));

const mockApplyGlobalServiceChangeInTx = vi.fn();

vi.mock("@/infrastructure/schedule/prisma-service-request-repository", () => ({
  PrismaServiceRequestRepository: class {
    applyGlobalServiceChangeInTx = mockApplyGlobalServiceChangeInTx;
  },
}));

import {
  publishAnnouncementAction,
  toggleExtraServiceAction,
  toggleServiceSuspensionAction,
} from "./actions";

const SUPERADMIN_ID = "11111111-1111-4111-8111-111111111111";
const DOCK_ID = "22222222-2222-4222-8222-222222222222";

describe("publishAnnouncementAction (RF-107)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertRole.mockResolvedValue({ id: SUPERADMIN_ID, role: "SUPERADMIN" });
    vi.mocked(mockAnnouncementRepo.listDocks).mockResolvedValue([
      { id: DOCK_ID, code: "COA", name: "Coatzacoalcos" },
    ]);
  });

  it("difunde la notificación a pasajeros activos cuando el aviso se publica de inmediato", async () => {
    const now = new Date();
    vi.mocked(mockAnnouncementRepo.publish).mockResolvedValueOnce({
      id: "33333333-3333-4333-8333-333333333333",
      dockId: DOCK_ID,
      dockName: "Coatzacoalcos",
      title: "Cambio de horario",
      message: "Hoy el último cruce sale a las 22:30 h.",
      startsAt: now,
      endsAt: null,
      createdById: SUPERADMIN_ID,
      createdByName: "Superadministrador",
      icon: "INFO",
    });
    vi.mocked(mockNotificationRepo.createForEnabledPassengers).mockResolvedValueOnce(4);

    const formData = new FormData();
    formData.set("title", "Cambio de horario");
    formData.set("message", "Hoy el último cruce sale a las 22:30 h.");
    formData.set("dockId", DOCK_ID);
    formData.set("startsAt", "");
    formData.set("endsAt", "");

    const result = await publishAnnouncementAction({ status: "idle" }, formData);

    expect(mockAssertRole).toHaveBeenCalledWith("SUPERADMIN");
    expect(result).toEqual({
      status: "success",
      message: "Aviso publicado correctamente.",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/superadmin/avisos");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/operacion");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/pasajero");
    expect(mockNotificationRepo.createForEnabledPassengers).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "SERVICE_ANNOUNCEMENT",
        title: "[Coatzacoalcos] Cambio de horario",
        body: "Hoy el último cruce sale a las 22:30 h.",
      }),
    );
  });

  it("no envía notificación todavía cuando el aviso está programado a futuro (startsAt > now)", async () => {
    const futureStartsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    vi.mocked(mockAnnouncementRepo.publish).mockResolvedValueOnce({
      id: "44444444-4444-4444-8444-444444444444",
      dockId: null,
      dockName: null,
      title: "Mantenimiento programado",
      message: "Mañana habrá revisión preventiva.",
      startsAt: futureStartsAt,
      endsAt: null,
      createdById: SUPERADMIN_ID,
      createdByName: "Superadministrador",
      icon: "INFO",
    });

    const formData = new FormData();
    formData.set("title", "Mantenimiento programado");
    formData.set("message", "Mañana habrá revisión preventiva.");
    formData.set("dockId", "ALL");
    formData.set("startsAt", futureStartsAt.toISOString().slice(0, 16));
    formData.set("endsAt", "");

    const result = await publishAnnouncementAction({ status: "idle" }, formData);

    expect(result.status).toBe("success");
    expect(result.message).toContain("programado");
    expect(mockNotificationRepo.createForEnabledPassengers).not.toHaveBeenCalled();
  });
});

describe("toggleServiceSuspensionAction y toggleExtraServiceAction (general)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertRole.mockResolvedValue({ id: SUPERADMIN_ID, role: "SUPERADMIN" });
    mockApplyGlobalServiceChangeInTx.mockResolvedValue({
      dockIds: [DOCK_ID, "99999999-9999-4999-8999-999999999999"],
      closedCount: 0,
      createdOverrideIds: ["ov-1", "ov-2"],
      cancelledPendingRequestsCount: 0,
    });
  });

  it("suspende el servicio en ambos muelles sin requerir dockId", async () => {
    const formData = new FormData();
    formData.set("suspended", "true");
    formData.set("reason", "Viento del norte");

    const result = await toggleServiceSuspensionAction({ status: "idle" }, formData);

    expect(mockAssertRole).toHaveBeenCalledWith("SUPERADMIN");
    expect(result.status).toBe("success");
    expect(result.message).toContain("ambos muelles");
    expect(mockApplyGlobalServiceChangeInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "SUSPEND",
        reason: "Viento del norte",
        auditAction: "SERVICE_SUSPENDED",
      }),
    );
  });

  it("activa el servicio extraordinario en ambos muelles sin requerir dockId", async () => {
    const formData = new FormData();
    formData.set("enabled", "true");
    formData.set("reason", "Evento local");

    const result = await toggleExtraServiceAction({ status: "idle" }, formData);

    expect(mockAssertRole).toHaveBeenCalledWith("SUPERADMIN");
    expect(result.status).toBe("success");
    expect(result.message).toContain("ambos muelles");
    expect(mockApplyGlobalServiceChangeInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "EXTRA_ON",
        reason: "Evento local",
        auditAction: "EXTRA_SERVICE_ENABLED",
      }),
    );
  });
});
