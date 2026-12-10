import type { PersonalNotification } from "@/domain/notifications/notification";
import { Money } from "@/domain/shared/money";
import { processBoardingRefund, type MarkBoardingCancelledParams } from "./refund-boarding";
import type {
  CashRefundRecordInput,
  CreateNotificationInput,
  DepartureBoardingForCancel,
  RefundPassengerInput,
} from "./ports";

export interface PassengerRefundDetail {
  boardingId: string;
  passengerId: string | null;
  seatNumber: number;
  channel: "QR_BALANCE" | "TICKET_OFFICE";
  refundedAmount: string;
  refundMethod: "WALLET" | "CASH_BOX";
}

export interface CashRefundItem {
  boardingId: string;
  saleId: string;
  seatNumber: number;
  amount: string;
}

export interface RefundBoardingsTxOps {
  markBoardingCancelled(tx: unknown, params: MarkBoardingCancelledParams): Promise<void>;
  creditWalletRefund(tx: unknown, input: RefundPassengerInput): Promise<void>;
  recordCashRefund(tx: unknown, input: CashRefundRecordInput): Promise<void>;
  createNotification(tx: unknown, input: CreateNotificationInput): Promise<boolean>;
}

export interface RefundBoardingsSummary {
  cancelledBoardingsCount: number;
  refundedBalanceCount: number;
  totalRefundedBalance: string;
  refundsByBoarding: PassengerRefundDetail[];
  cashRefundsReady: CashRefundItem[];
  notifiedPassengersCount: number;
  notifications: PersonalNotification[];
}

export async function processBoardingRefunds(
  tx: unknown,
  ops: RefundBoardingsTxOps,
  params: {
    boardings: DepartureBoardingForCancel[];
    departureId: string | null;
    reason: string;
    reasonPrefix: string;
    notificationType: string;
    notificationTitle: string;
    actorUserId: string;
    actorDeviceId?: string | null;
    cancelledAt?: Date;
  },
): Promise<RefundBoardingsSummary> {
  const activeBoardings = params.boardings.filter((b) => b.status === "BOARDED");

  let refundedBalanceCount = 0;
  let refundSum = Money.zero();
  const refundsByBoarding: PassengerRefundDetail[] = [];
  const cashRefundsReady: CashRefundItem[] = [];
  const notifiedUsers = new Set<string>();
  const notifications: PersonalNotification[] = [];

  for (const boarding of activeBoardings) {
    const refundReason = `${params.reasonPrefix}: ${params.reason}`;
    let recordedCash = false;

    const outcome = await processBoardingRefund(
      {
        markCancelled: (p) => ops.markBoardingCancelled(tx, p),
        creditWallet: async (p) => {
          if (!p.passengerId) return;
          await ops.creditWalletRefund(tx, {
            passengerId: p.passengerId,
            boardingId: boarding.id,
            saleId: p.saleId,
            departureId: params.departureId ?? "",
            amountPesos: p.amountPesos,
            reason: p.reason,
            performedById: params.actorUserId,
          });
        },
        notify: async (n) => {
          const draft = {
            type: params.notificationType,
            title: n.title,
            body: n.body,
          };
          const created = await ops.createNotification(tx, {
            userId: n.userId,
            ...draft,
          });
          if (created) {
            notifications.push({ userId: n.userId, draft });
          }
        },
      },
      {
        boarding: {
          id: boarding.id,
          saleId: boarding.saleId,
          saleChannel: boarding.saleChannel,
          passengerId: boarding.passengerId,
          seatNumber: boarding.seatNumber,
          amountCharged: boarding.amountCharged,
        },
        cancelReason: params.reason,
        refundReason,
        notificationTitle: params.notificationTitle,
        cancelledAt: params.cancelledAt ?? new Date(),
        cancelledById: params.actorUserId || null,
        actorDeviceId: params.actorDeviceId ?? null,
        buildNotificationBody: ({ seatNumber, amountFormatted, isWalletRefund }) => {
          const refundText = isWalletRefund
            ? `Se reembolsaron ${amountFormatted} a tu monedero.`
            : `Tu boleto #${seatNumber} (${amountFormatted}) está listo para devolución en caja.`;
          return `${params.notificationTitle} (${params.reason}). ${refundText}`;
        },
        notifiedUsers,
      },
    );

    if (outcome.refundedToWallet) {
      refundedBalanceCount += 1;
      refundSum = refundSum.add(outcome.amountMoney);
      refundsByBoarding.push({
        boardingId: boarding.id,
        passengerId: boarding.passengerId,
        seatNumber: boarding.seatNumber,
        channel: boarding.saleChannel,
        refundedAmount: outcome.amountDecimal,
        refundMethod: "WALLET",
      });
    } else {
      await ops.recordCashRefund(tx, {
        boardingId: boarding.id,
        saleId: boarding.saleId,
        departureId: params.departureId,
        passengerId: boarding.passengerId,
        seatNumber: boarding.seatNumber,
        amountPesos: outcome.amountDecimal,
        reason: refundReason,
        performedById: params.actorUserId,
      });
      recordedCash = true;
      cashRefundsReady.push({
        boardingId: boarding.id,
        saleId: boarding.saleId,
        seatNumber: boarding.seatNumber,
        amount: outcome.amountDecimal,
      });
      refundsByBoarding.push({
        boardingId: boarding.id,
        passengerId: boarding.passengerId,
        seatNumber: boarding.seatNumber,
        channel: boarding.saleChannel,
        refundedAmount: outcome.amountDecimal,
        refundMethod: "CASH_BOX",
      });
    }

    if (recordedCash && boarding.passengerId && !notifiedUsers.has(boarding.passengerId)) {
      notifiedUsers.add(boarding.passengerId);
      const refundText = `Tu boleto #${boarding.seatNumber} (${outcome.amountMoney.format()}) está listo para devolución en caja.`;
      const draft = {
        type: params.notificationType,
        title: params.notificationTitle,
        body: `${params.notificationTitle} (${params.reason}). ${refundText}`,
      };
      const created = await ops.createNotification(tx, {
        userId: boarding.passengerId,
        ...draft,
      });
      if (created) {
        notifications.push({ userId: boarding.passengerId, draft });
      }
    }
  }

  return {
    cancelledBoardingsCount: activeBoardings.length,
    refundedBalanceCount,
    totalRefundedBalance: refundSum.toDecimalString(),
    refundsByBoarding,
    cashRefundsReady,
    notifiedPassengersCount: notifications.length,
    notifications,
  };
}
