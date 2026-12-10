import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NotificationRepository } from "@/application/notifications/ports";
import type { NotificationItem } from "@/domain/notifications/notification";

const mockRequireApiRole = vi.fn();
const mockRepo: NotificationRepository = {
  isNotificationsEnabled: vi.fn(),
  create: vi.fn(),
  createForEnabledPassengers: vi.fn(),
  listByUserId: vi.fn(),
  markAsRead: vi.fn(),
  markAllAsRead: vi.fn(),
  countUnreadByUserId: vi.fn(),
  updatePreferences: vi.fn(),
};

vi.mock("@/lib/auth/require-role", () => ({
  requireApiRole: (...args: unknown[]) => mockRequireApiRole(...args),
}));

vi.mock("@/infrastructure/notifications/prisma-notification-repository", () => ({
  PrismaNotificationRepository: class {
    isNotificationsEnabled = mockRepo.isNotificationsEnabled;
    create = mockRepo.create;
    createForEnabledPassengers = mockRepo.createForEnabledPassengers;
    listByUserId = mockRepo.listByUserId;
    markAsRead = mockRepo.markAsRead;
    markAllAsRead = mockRepo.markAllAsRead;
    updatePreferences = mockRepo.updatePreferences;
  },
}));

import { GET, PATCH } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOTIF_ID = "22222222-2222-4222-8222-222222222222";

describe("API /api/pasajero/notificaciones", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET rechaza usuarios no autenticados o con otro rol y devuelve bandeja al pasajero", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: "UNAUTHENTICATED" }, { status: 401 }),
    });
    const unauthRes = await GET();
    expect(unauthRes.status).toBe(401);

    const sample: NotificationItem[] = [
      {
        id: NOTIF_ID,
        userId: USER_ID,
        type: "RECHARGE_CREDITED",
        title: "Recarga acreditada",
        body: "Saldo actualizado.",
        readAt: null,
        createdAt: new Date("2026-11-28T12:00:00Z"),
      },
    ];
    mockRequireApiRole.mockResolvedValueOnce({
      ok: true,
      user: { id: USER_ID, role: "PASSENGER" },
    });
    vi.mocked(mockRepo.listByUserId).mockResolvedValueOnce(sample);

    const okRes = await GET();
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json.unreadCount).toBe(1);
    expect(json.unread[0]?.id).toBe(NOTIF_ID);
  });

  it("PATCH valida autenticación, JSON malformado, errores de dominio (400/404) y marca leídas", async () => {
    mockRequireApiRole.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: "FORBIDDEN" }, { status: 403 }),
    });
    const forbiddenRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", { method: "PATCH" }),
    );
    expect(forbiddenRes.status).toBe(403);

    // JSON inválido -> 400
    mockRequireApiRole.mockResolvedValue({
      ok: true,
      user: { id: USER_ID, role: "PASSENGER" },
    });
    const badJsonRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", {
        method: "PATCH",
        body: "{no-es-json",
      }),
    );
    expect(badJsonRes.status).toBe(400);

    // ID inválido -> 400
    const badIdRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: "invalido" }),
      }),
    );
    expect(badIdRes.status).toBe(400);

    // Notificación inexistente o ya leída -> 404
    vi.mocked(mockRepo.markAsRead).mockResolvedValueOnce(false);
    const notFoundRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: NOTIF_ID }),
      }),
    );
    expect(notFoundRes.status).toBe(404);

    // Marcar individual -> 200
    vi.mocked(mockRepo.markAsRead).mockResolvedValueOnce(true);
    vi.mocked(mockRepo.listByUserId).mockResolvedValueOnce([]);
    const singleOkRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: NOTIF_ID }),
      }),
    );
    expect(singleOkRes.status).toBe(200);

    // Marcar todas -> 200
    vi.mocked(mockRepo.markAllAsRead).mockResolvedValueOnce(2);
    vi.mocked(mockRepo.listByUserId).mockResolvedValueOnce([]);
    const allOkRes = await PATCH(
      new Request("http://localhost/api/pasajero/notificaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      }),
    );
    expect(allOkRes.status).toBe(200);
    expect(mockRepo.markAllAsRead).toHaveBeenCalledWith(USER_ID, expect.any(Date));
  });
});
