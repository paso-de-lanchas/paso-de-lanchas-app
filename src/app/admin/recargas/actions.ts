"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createAdjustBalance } from "@/application/wallet/adjust-balance";
import type { PassengerWalletSummary } from "@/application/wallet/ports";
import { createSearchPassenger } from "@/application/wallet/search-passenger";
import { createTopUpCash } from "@/application/wallet/top-up-cash";
import { isDiscountActive } from "@/domain/account/discount";
import { qrRejectMessage } from "@/domain/boarding/boarding";
import {
  buildRechargeCreditedNotification,
  toPushPayload,
} from "@/domain/notifications/notification";
import { DomainError } from "@/domain/shared/domain-error";
import { maskPhone } from "@/domain/shared/mask-contact";
import { createQrScanVerifier } from "@/infrastructure/boarding/qr-scan-verifier";
import { prisma } from "@/infrastructure/db/prisma";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { PrismaWalletRepository } from "@/infrastructure/wallet/prisma-wallet-repository";
import { getCurrentSessionDeviceId } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export interface WalletActionState {
  status: "idle" | "success" | "error";
  message?: string;
  transactionId?: string;
  balanceAfterCents?: number;
  amountCents?: number;
}

export interface PassengerSearchResult extends PassengerWalletSummary {
  phoneMasked: string | null;
  categoryLabel: string;
}

export interface PassengerSearchActionState extends WalletActionState {
  passenger?: PassengerSearchResult;
}

function toActionError(error: unknown): WalletActionState {
  if (error instanceof DomainError) {
    return { status: "error", message: error.message };
  }
  throw error;
}

async function resolveCategoryLabel(userId: string): Promise<string> {
  const latest = await prisma.discountRequest.findFirst({
    where: { userId, status: "APPROVED" },
    orderBy: { reviewedAt: "desc" },
    select: { discountType: true, status: true, validUntil: true },
  });
  if (latest && isDiscountActive(latest, new Date())) {
    return latest.discountType === "STUDENT" ? "Tarifa estudiante" : "Tarifa INAPAM";
  }
  return "Tarifa general";
}

export async function searchPassengerAction(
  _previousState: PassengerSearchActionState,
  formData: FormData,
): Promise<PassengerSearchActionState> {
  await assertRole("ADMIN");
  try {
    const repo = new PrismaWalletRepository();
    const rawContact = String(formData.get("contact") ?? "").trim();
    let passenger: PassengerWalletSummary | null = null;

    if (rawContact.startsWith("PL1.")) {
      const scanned = await createQrScanVerifier().verify(rawContact);
      if (!scanned.valid) {
        return {
          status: "error",
          message: qrRejectMessage(scanned.reason),
        };
      }
      passenger = await repo.findPassengerById(scanned.userId);
    } else {
      passenger = await createSearchPassenger(repo)({ contact: rawContact });
    }

    if (!passenger) {
      return {
        status: "error",
        message: "No se encontró un pasajero activo con ese correo, celular o QR.",
      };
    }

    const categoryLabel = await resolveCategoryLabel(passenger.id);
    return {
      status: "success",
      passenger: {
        ...passenger,
        phoneMasked: maskPhone(passenger.phone),
        categoryLabel,
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}

export async function topUpCashAction(
  _previousState: WalletActionState,
  formData: FormData,
): Promise<WalletActionState> {
  const admin = await assertRole("ADMIN");
  try {
    const deviceId = await getCurrentSessionDeviceId(admin.id);
    if (!deviceId) {
      throw new DomainError(
        "AUTHORIZED_DEVICE_REQUIRED",
        "Inicia sesión desde una computadora autorizada para registrar recargas.",
      );
    }
    const repo = new PrismaWalletRepository();
    const passengerId = String(formData.get("passengerId") ?? "").trim();
    const transaction = await createTopUpCash({ repo })(
      {
        passengerId,
        amount: formData.get("amount"),
      },
      { adminId: admin.id, deviceId },
    );

    if (passengerId) {
      const payload = toPushPayload(
        buildRechargeCreditedNotification({
          amountCents: transaction.amountCents,
          method: "CASH",
          balanceAfterCents: transaction.balanceAfterCents,
        }),
        { url: "/pasajero/saldo" },
      );
      after(async () => {
        try {
          await new WebPushSender().sendToUsers([passengerId], payload);
        } catch {
          console.error("[recargas] No se pudo enviar push de recarga acreditada.");
        }
      });
    }

    revalidatePath("/admin/recargas");
    revalidatePath("/admin/caja");
    revalidatePath("/pasajero/saldo");
    return {
      status: "success",
      message: "Recarga aplicada correctamente.",
      transactionId: transaction.id,
      balanceAfterCents: transaction.balanceAfterCents,
      amountCents: transaction.amountCents,
    };
  } catch (error) {
    return toActionError(error);
  }
}

export async function adjustBalanceAction(
  _previousState: WalletActionState,
  formData: FormData,
): Promise<WalletActionState> {
  const admin = await assertRole("ADMIN");
  try {
    const transaction = await createAdjustBalance({
      repo: new PrismaWalletRepository(),
    })(
      {
        passengerId: formData.get("passengerId"),
        type: formData.get("type"),
        direction: formData.get("direction"),
        amount: formData.get("amount"),
        reason: formData.get("reason"),
      },
      admin.id,
    );
    revalidatePath("/admin/recargas");
    revalidatePath("/pasajero/saldo");
    return {
      status: "success",
      message: "Ajuste aplicado y registrado en la bitácora.",
      transactionId: transaction.id,
      balanceAfterCents: transaction.balanceAfterCents,
      amountCents: transaction.amountCents,
    };
  } catch (error) {
    return toActionError(error);
  }
}
