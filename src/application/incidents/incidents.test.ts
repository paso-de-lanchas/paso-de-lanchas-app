import { describe, expect, it, vi } from "vitest";
import type { IncidentBoardingItem, IncidentRepository, IncidentUnitOfWork } from "./ports";
import { createReportIncident } from "./report-incident";

const fixedClock = {
  now: () => new Date("2026-04-10T10:00:00.000Z"),
};

function buildIncidentRepo(params?: {
  vesselExists?: boolean;
  departure?: {
    id: string;
    vesselId: string;
    originDockId: string;
    status: "QUEUED" | "BOARDING" | "BOARDING_CLOSED" | "IN_TRANSIT";
  } | null;
  boardings?: IncidentBoardingItem[];
}) {
  const createIncident = vi.fn(async (_tx: unknown, data: Record<string, unknown>) => ({
    id: "inc-1",
    vesselId: String(data.vesselId),
    departureId: (data.departureId as string | null | undefined) ?? null,
    type: String(data.type),
    description: String(data.description),
    action: data.action as "REASSIGN" | "REFUND",
    reportedById: String(data.reportedById),
    createdAt: fixedClock.now(),
  }));
  const cancelDepartureForIncident = vi.fn(async () => undefined);
  const markBoardingReassigned = vi.fn(async () => undefined);
  const markBoardingCancelledByIncident = vi.fn(async () => undefined);
  const enqueuePriorityWaitlist = vi.fn(async () => undefined);
  const creditWalletRefund = vi.fn(async () => undefined);
  const createNotification = vi.fn(async () => true);
  const createAuditLog = vi.fn(async () => undefined);

  const unitOfWork: IncidentUnitOfWork = {
    run: async (work) => work({}),
    createIncident,
    cancelDepartureForIncident,
    listBoardingsForIncident: async () => params?.boardings ?? [],
    markBoardingReassigned,
    markBoardingCancelledByIncident,
    enqueuePriorityWaitlist,
    creditWalletRefund,
    createNotification,
    createAuditLog,
  };

  const repo: IncidentRepository = {
    vesselExists: async () => params?.vesselExists ?? true,
    findDepartureSnapshot: async () => params?.departure ?? null,
    listRecentIncidentsByDock: async () => [],
    unitOfWork,
  };

  return {
    repo,
    createIncident,
    cancelDepartureForIncident,
    markBoardingReassigned,
    markBoardingCancelledByIncident,
    enqueuePriorityWaitlist,
    creditWalletRefund,
    createNotification,
    createAuditLog,
  };
}

describe("reportIncident (Decisión D19)", () => {
  it("reasigna abordados a lista de espera con prioridad > 0 y marca abordaje como REASSIGNED", async () => {
    const {
      repo,
      cancelDepartureForIncident,
      markBoardingReassigned,
      enqueuePriorityWaitlist,
      createNotification,
      createAuditLog,
    } = buildIncidentRepo({
      vesselExists: true,
      departure: {
        id: "dep-1",
        vesselId: "vessel-1",
        originDockId: "dock-coa",
        status: "BOARDING",
      },
      boardings: [
        {
          id: "b-1",
          departureId: "dep-1",
          saleId: "sale-1",
          saleChannel: "QR_BALANCE",
          passengerId: "pass-1",
          passengerName: "Ana López",
          seatNumber: 3,
          amountCharged: "15.00",
          status: "BOARDED",
        },
        {
          id: "b-2",
          departureId: "dep-1",
          saleId: "sale-2",
          saleChannel: "TICKET_OFFICE",
          passengerId: null,
          passengerName: null,
          seatNumber: 4,
          amountCharged: "15.00",
          status: "BOARDED",
        },
      ],
    });

    const reportIncident = createReportIncident(repo, fixedClock);
    const res = await reportIncident({
      vesselId: "vessel-1",
      departureId: "dep-1",
      type: "Falla mecánica",
      description: "Motor auxiliar sin presión",
      action: "REASSIGN",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.reassignedCount).toBe(2);
    expect(res.affectedBoardingsCount).toBe(2);
    expect(cancelDepartureForIncident).toHaveBeenCalledTimes(1);
    expect(markBoardingReassigned).toHaveBeenCalledTimes(2);
    expect(enqueuePriorityWaitlist).toHaveBeenCalledTimes(2);
    expect(enqueuePriorityWaitlist).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({
        dockId: "dock-coa",
        passengerId: "pass-1",
        priority: 1,
        originBoardingId: "b-1",
      }),
    );
    expect(enqueuePriorityWaitlist).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({
        dockId: "dock-coa",
        passengerId: null,
        priority: 1,
        originBoardingId: "b-2",
      }),
    );
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(res.notifications).toEqual([
      {
        userId: "pass-1",
        draft: {
          type: "INCIDENT_REASSIGNED",
          title: "Reasignación prioritaria por incidente",
          body: "Se reportó un incidente (Falla mecánica). Tu lugar #3 fue reasignado con prioridad en la lista de espera.",
        },
      },
    ]);
    expect(createAuditLog).toHaveBeenCalledTimes(1);
  });

  it("reembolsa a monedero y prepara efectivo cuando la acción es REFUND", async () => {
    const {
      repo,
      markBoardingCancelledByIncident,
      creditWalletRefund,
      createNotification,
      createAuditLog,
    } = buildIncidentRepo({
      vesselExists: true,
      departure: {
        id: "dep-2",
        vesselId: "vessel-2",
        originDockId: "dock-coa",
        status: "QUEUED",
      },
      boardings: [
        {
          id: "b-10",
          departureId: "dep-2",
          saleId: "sale-10",
          saleChannel: "QR_BALANCE",
          passengerId: "pass-10",
          passengerName: "Luis Pérez",
          seatNumber: 1,
          amountCharged: "20.00",
          status: "BOARDED",
        },
        {
          id: "b-11",
          departureId: "dep-2",
          saleId: "sale-11",
          saleChannel: "TICKET_OFFICE",
          passengerId: null,
          passengerName: null,
          seatNumber: 2,
          amountCharged: "15.00",
          status: "BOARDED",
        },
      ],
    });

    const reportIncident = createReportIncident(repo, fixedClock);
    const res = await reportIncident({
      vesselId: "vessel-2",
      departureId: "dep-2",
      type: "Clima adverso",
      description: "Norte fuerte en el canal",
      action: "REFUND",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.refundedBalanceCount).toBe(1);
    expect(res.totalRefundedBalance).toBe("20.00");
    expect(res.cashRefundsReadyCount).toBe(1);
    expect(markBoardingCancelledByIncident).toHaveBeenCalledTimes(2);
    expect(creditWalletRefund).toHaveBeenCalledTimes(1);
    expect(creditWalletRefund).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        passengerId: "pass-10",
        amountPesos: "20.00",
        performedById: "admin-1",
      }),
    );
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(res.notifications).toEqual([
      {
        userId: "pass-10",
        draft: {
          type: "INCIDENT_REFUNDED",
          title: "Salida cancelada por incidente",
          body: "Se reportó un incidente (Clima adverso). Se reembolsaron $20.00 a tu monedero.",
        },
      },
    ]);
    expect(createAuditLog).toHaveBeenCalledTimes(1);
  });

  it("omite notificaciones en el resultado cuando el pasajero tiene notificaciones desactivadas", async () => {
    const { repo, createNotification } = buildIncidentRepo({
      vesselExists: true,
      departure: {
        id: "dep-3",
        vesselId: "vessel-3",
        originDockId: "dock-coa",
        status: "BOARDING",
      },
      boardings: [
        {
          id: "b-20",
          departureId: "dep-3",
          saleId: "sale-20",
          saleChannel: "QR_BALANCE",
          passengerId: "pass-muted",
          passengerName: "María Ruiz",
          seatNumber: 5,
          amountCharged: "15.00",
          status: "BOARDED",
        },
      ],
    });
    createNotification.mockResolvedValue(false);

    const reportIncident = createReportIncident(repo, fixedClock);
    const res = await reportIncident({
      vesselId: "vessel-3",
      departureId: "dep-3",
      type: "Falla eléctrica",
      description: "Batería descargada",
      action: "REASSIGN",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(res.reassignedCount).toBe(1);
    expect(res.notifications).toEqual([]);
  });

  it("registra incidente informativo sin salida asociada y rechaza entradas inválidas", async () => {
    const { repo, createIncident, cancelDepartureForIncident, createAuditLog } = buildIncidentRepo({
      vesselExists: true,
      departure: null,
    });

    const reportIncident = createReportIncident(repo, fixedClock);

    await expect(
      reportIncident({
        vesselId: "vessel-1",
        type: "Falla menor",
        description: "   ",
        action: "REASSIGN",
        actorUserId: "admin-1",
        actorDockId: "dock-coa",
      }),
    ).rejects.toMatchObject({ code: "INCIDENT_DESCRIPTION_REQUIRED" });

    const infoRes = await reportIncident({
      vesselId: "vessel-1",
      departureId: null,
      type: "Mantenimiento preventivo",
      description: "Revisión de chalecos",
      action: "REASSIGN",
      actorUserId: "admin-1",
      actorDockId: "dock-coa",
    });

    expect(infoRes.affectedBoardingsCount).toBe(0);
    expect(infoRes.notifications).toEqual([]);
    expect(createIncident).toHaveBeenCalledTimes(1);
    expect(cancelDepartureForIncident).not.toHaveBeenCalled();
    expect(createAuditLog).toHaveBeenCalledTimes(1);
  });
});
