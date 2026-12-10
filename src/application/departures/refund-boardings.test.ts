import { describe, expect, it, vi } from "vitest";

import { processBoardingRefunds, type RefundBoardingsTxOps } from "./refund-boardings";

describe("processBoardingRefunds", () => {
  it("devuelve solo las notificaciones creadas para usuarios con notificaciones habilitadas", async () => {
    const enabledUsers = new Set(["user-enabled"]);
    const ops: RefundBoardingsTxOps = {
      markBoardingCancelled: vi.fn().mockResolvedValue(undefined),
      creditWalletRefund: vi.fn().mockResolvedValue(undefined),
      recordCashRefund: vi.fn().mockResolvedValue(undefined),
      createNotification: vi.fn(async (_tx, input) => enabledUsers.has(input.userId)),
    };

    const summary = await processBoardingRefunds({}, ops, {
      boardings: [
        {
          id: "b-1",
          departureId: "dep-1",
          saleId: "s-1",
          saleChannel: "QR_BALANCE",
          passengerId: "user-enabled",
          seatNumber: 1,
          amountCharged: "15.00",
          status: "BOARDED",
        },
        {
          id: "b-2",
          departureId: "dep-1",
          saleId: "s-2",
          saleChannel: "QR_BALANCE",
          passengerId: "user-disabled",
          seatNumber: 2,
          amountCharged: "15.00",
          status: "BOARDED",
        },
        {
          id: "b-3",
          departureId: "dep-1",
          saleId: "s-3",
          saleChannel: "TICKET_OFFICE",
          passengerId: null,
          seatNumber: 3,
          amountCharged: "15.00",
          status: "BOARDED",
        },
      ],
      departureId: "dep-1",
      reason: "Mal clima",
      reasonPrefix: "Reembolso por cancelación de salida",
      notificationType: "DEPARTURE_CANCELLED",
      notificationTitle: "Salida cancelada",
      actorUserId: "admin-1",
    });

    expect(summary.refundedBalanceCount).toBe(2);
    expect(summary.totalRefundedBalance).toBe("30.00");
    expect(summary.notifiedPassengersCount).toBe(1);
    expect(summary.notifications).toEqual([
      {
        userId: "user-enabled",
        draft: {
          type: "DEPARTURE_CANCELLED",
          title: "Salida cancelada",
          body: "Salida cancelada (Mal clima). Se reembolsaron $15.00 a tu monedero.",
        },
      },
    ]);
  });
});
