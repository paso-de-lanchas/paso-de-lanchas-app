import { describe, expect, it, vi } from "vitest";

import { DomainError } from "@/domain/shared/domain-error";

import { createApplyGlobalServiceChange } from "./apply-global-service-change";
import { createCancelServiceChangeRequest } from "./cancel-service-change-request";
import type { DockServiceRequestRecord, ServiceRequestRepository } from "./ports";
import { createRequestServiceChange } from "./request-service-change";
import { createRespondServiceChangeRequest } from "./respond-service-change-request";

const DOCK_COA = "11111111-1111-4111-8111-111111111111";
const DOCK_VAL = "22222222-2222-4222-8222-222222222222";
const REQ_ID = "33333333-3333-4333-8333-333333333333";
const ADMIN_COA = "44444444-4444-4444-8444-444444444444";
const ADMIN_VAL = "55555555-5555-4555-8555-555555555555";
const SUPERADMIN = "66666666-6666-4666-8666-666666666666";

const NOW = new Date("2026-12-08T18:00:00.000Z");
const clock = { now: () => NOW };

function makeRequest(overrides: Partial<DockServiceRequestRecord> = {}): DockServiceRequestRecord {
  return {
    id: REQ_ID,
    kind: "SUSPEND",
    reason: "Viento fuerte del norte",
    extraEndsAt: null,
    requestingDockId: DOCK_COA,
    requestingDockName: "Coatzacoalcos",
    targetDockId: DOCK_VAL,
    targetDockName: "Villa Allende",
    requestedById: ADMIN_COA,
    requestedByName: "Admin COA",
    status: "PENDING",
    respondedById: null,
    respondedByName: null,
    respondedAt: null,
    responseReason: null,
    createdAt: NOW,
    ...overrides,
  };
}

function makeRepo(overrides: Partial<ServiceRequestRepository> = {}): ServiceRequestRepository {
  return {
    listDocks: vi.fn().mockResolvedValue([
      { id: DOCK_COA, code: "COA", name: "Coatzacoalcos" },
      { id: DOCK_VAL, code: "VAL", name: "Villa Allende" },
    ]),
    listActiveOverridesByDock: vi.fn().mockResolvedValue([]),
    createRequestInTx: vi.fn().mockResolvedValue(makeRequest()),
    findRequestById: vi.fn().mockResolvedValue(makeRequest()),
    cancelRequestInTx: vi
      .fn()
      .mockResolvedValue(makeRequest({ status: "CANCELLED", respondedAt: NOW })),
    respondRequestInTx: vi.fn().mockResolvedValue({
      request: makeRequest({ status: "ACCEPTED", respondedById: ADMIN_VAL, respondedAt: NOW }),
      appliedDockIds: [DOCK_COA, DOCK_VAL],
    }),
    listIncomingPendingByDock: vi.fn().mockResolvedValue([]),
    findOutgoingPendingByDock: vi.fn().mockResolvedValue(null),
    findRecentRejectedByDock: vi.fn().mockResolvedValue(null),
    applyGlobalServiceChangeInTx: vi.fn().mockResolvedValue({
      dockIds: [DOCK_COA, DOCK_VAL],
      closedCount: 0,
      createdOverrideIds: ["ov-1", "ov-2"],
      cancelledPendingRequestsCount: 1,
    }),
    ...overrides,
  };
}

describe("solicitudes de servicio entre muelles y superadmin general (ADR 0006)", () => {
  it("crea una solicitud al otro muelle y exige hora futura en EXTRA_ON", async () => {
    const repo = makeRepo();
    const requestChange = createRequestServiceChange(repo, clock);

    await expect(
      requestChange({
        kind: "EXTRA_ON",
        reason: "Evento nocturno",
        extraEndsAt: new Date("2026-12-08T17:00:00.000Z"),
        actorUserId: ADMIN_COA,
        actorDockId: DOCK_COA,
      }),
    ).rejects.toMatchObject({ code: "INVALID_EXTRA_ENDS_AT" });

    const futureEnd = new Date("2026-12-08T22:00:00.000Z");
    await requestChange({
      kind: "EXTRA_ON",
      reason: "Evento nocturno",
      extraEndsAt: futureEnd,
      actorUserId: ADMIN_COA,
      actorDockId: DOCK_COA,
    });

    expect(repo.createRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "EXTRA_ON",
        requestingDockId: DOCK_COA,
        targetDockId: DOCK_VAL,
        extraEndsAt: futureEnd,
        audit: expect.objectContaining({ action: "SERVICE_CHANGE_REQUESTED" }),
      }),
    );
  });

  it("rechaza solicitudes incoherentes con el estado actual o sin muelle", async () => {
    const repo = makeRepo();
    const requestChange = createRequestServiceChange(repo, clock);

    await expect(
      requestChange({
        kind: "SUSPEND",
        reason: "Clima",
        actorUserId: ADMIN_COA,
        actorDockId: null,
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    await expect(
      requestChange({
        kind: "RESUME",
        reason: "Ya calmó",
        actorUserId: ADMIN_COA,
        actorDockId: DOCK_COA,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_NOT_SUSPENDED" });

    await expect(
      requestChange({
        kind: "EXTRA_OFF",
        reason: "Terminó evento",
        actorUserId: ADMIN_COA,
        actorDockId: DOCK_COA,
      }),
    ).rejects.toMatchObject({ code: "EXTRA_SERVICE_NOT_ACTIVE" });

    const suspendedRepo = makeRepo({
      listActiveOverridesByDock: vi.fn().mockResolvedValue([
        {
          id: "ov-1",
          dockId: DOCK_COA,
          type: "SUSPENSION",
          reason: "Norte",
          startsAt: NOW,
          endsAt: null,
          createdById: ADMIN_VAL,
        },
      ]),
    });
    await expect(
      createRequestServiceChange(
        suspendedRepo,
        clock,
      )({
        kind: "SUSPEND",
        reason: "Otro motivo",
        actorUserId: ADMIN_COA,
        actorDockId: DOCK_COA,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_ALREADY_SUSPENDED" });
  });

  it("propaga SERVICE_REQUEST_PENDING cuando ya existe una solicitud pendiente del muelle", async () => {
    const repo = makeRepo({
      createRequestInTx: vi
        .fn()
        .mockRejectedValue(
          new DomainError("SERVICE_REQUEST_PENDING", "Ya hay una solicitud pendiente."),
        ),
    });
    const requestChange = createRequestServiceChange(repo, clock);

    await expect(
      requestChange({
        kind: "SUSPEND",
        reason: "Norte",
        actorUserId: ADMIN_COA,
        actorDockId: DOCK_COA,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_REQUEST_PENDING" });
  });

  it("solo permite retirar una solicitud al muelle solicitante", async () => {
    const repo = makeRepo();
    const cancelRequest = createCancelServiceChangeRequest(repo, clock);

    await expect(
      cancelRequest({
        requestId: REQ_ID,
        actorUserId: ADMIN_VAL,
        actorDockId: DOCK_VAL,
      }),
    ).rejects.toMatchObject({ code: "DOCK_ACCESS_DENIED" });

    const cancelled = await cancelRequest({
      requestId: REQ_ID,
      actorUserId: ADMIN_COA,
      actorDockId: DOCK_COA,
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(repo.cancelRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        audit: expect.objectContaining({ action: "SERVICE_CHANGE_REQUEST_CANCELLED" }),
      }),
    );
  });

  it("exige motivo al rechazar, acepta aplicando a ambos muelles y bloquea doble respuesta", async () => {
    const repo = makeRepo();
    const respond = createRespondServiceChangeRequest(repo, clock);

    await expect(
      respond({
        requestId: REQ_ID,
        accept: false,
        responseReason: "   ",
        actorUserId: ADMIN_VAL,
        actorDockId: DOCK_VAL,
      }),
    ).rejects.toMatchObject({ code: "RESPONSE_REASON_REQUIRED" });

    const accepted = await respond({
      requestId: REQ_ID,
      accept: true,
      actorUserId: ADMIN_VAL,
      actorDockId: DOCK_VAL,
    });
    expect(accepted.appliedDockIds).toEqual([DOCK_COA, DOCK_VAL]);
    expect(repo.respondRequestInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        accept: true,
        targetDockId: DOCK_VAL,
        audit: expect.objectContaining({ action: "SERVICE_CHANGE_ACCEPTED" }),
      }),
    );

    const concurrentRepo = makeRepo({
      respondRequestInTx: vi
        .fn()
        .mockRejectedValue(
          new DomainError("SERVICE_REQUEST_ALREADY_ANSWERED", "Ya fue respondida."),
        ),
    });
    await expect(
      createRespondServiceChangeRequest(
        concurrentRepo,
        clock,
      )({
        requestId: REQ_ID,
        accept: true,
        actorUserId: ADMIN_VAL,
        actorDockId: DOCK_VAL,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_REQUEST_ALREADY_ANSWERED" });
  });

  it("superadmin general aplica el cambio a ambos muelles y cierra pendientes del mismo tipo", async () => {
    const repo = makeRepo();
    const applyGlobal = createApplyGlobalServiceChange(repo, clock);

    const res = await applyGlobal({
      kind: "SUSPEND",
      reason: "Alerta meteorológica general",
      actorUserId: SUPERADMIN,
      actorRole: "SUPERADMIN",
    });

    expect(res.dockIds).toEqual([DOCK_COA, DOCK_VAL]);
    expect(res.cancelledPendingRequestsCount).toBe(1);
    expect(repo.applyGlobalServiceChangeInTx).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "SUSPEND",
        reason: "Alerta meteorológica general",
        auditAction: "SERVICE_SUSPENDED",
      }),
    );
  });
});
