"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { createBoardWithQr, type BoardingConfirmation } from "@/application/boarding/board-with-qr";
import { createCancelBoarding } from "@/application/boarding/cancel-boarding";
import {
  createPreviewQrBoarding,
  type QrBoardingPreview,
} from "@/application/boarding/preview-qr-boarding";
import {
  createPreviewTicketSale,
  type TicketSalePreview,
} from "@/application/boarding/preview-ticket-sale";
import { createSellTickets } from "@/application/boarding/sell-tickets";
import { createPushPersonalNotifications } from "@/application/notifications/push-personal-notifications";
import { InputError } from "@/application/shared/input-error";
import { assertCanOperateKind, type StaffArea } from "@/domain/auth/staff-area";
import { BoardingError } from "@/domain/boarding/boarding";
import type { VesselKind } from "@/domain/fleet/vessel";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";
import { uuidSchema } from "@/domain/shared/validators";
import { prismaAuditLogger } from "@/infrastructure/audit/prisma-audit-logger";
import { PrismaBoardingStore } from "@/infrastructure/boarding/prisma-boarding-store";
import { cryptoTicketCodeGenerator } from "@/infrastructure/boarding/crypto-ticket-code-generator";
import { createQrScanVerifier } from "@/infrastructure/boarding/qr-scan-verifier";
import { prisma } from "@/infrastructure/db/prisma";
import { WebPushSender } from "@/infrastructure/notifications/web-push-sender";
import { getCurrentStaffPost } from "@/lib/auth/auth";
import { assertRole } from "@/lib/auth/require-role";

export interface VehicleChoice {
  id: string;
  plate: string | null;
  color?: string | null;
  description: string;
  vehicleTypeName: string;
}

export type ScanState =
  | { status: "idle" }
  | { status: "preview"; preview: QrBoardingPreview }
  | { status: "success"; confirmation: BoardingConfirmation }
  | {
      status: "error";
      code: string;
      message: string;
      shortfallCents?: number;
      /** Para elegir el vehículo y reintentar con el mismo QR (sigue vigente unos segundos). */
      vehicleChoice?: { qr: string; passengerName: string; vehicles: VehicleChoice[] };
    };

export interface TicketSaleConfirmation {
  saleId: string;
  departureId: string;
  vesselName: string;
  destinationDockName: string;
  totalCents: number;
  departureClosed: boolean;
  tickets: Array<{
    boardingId: string;
    seatNumber: number;
    ticketCode: string;
    fareCategory: string;
    amountCents: number;
  }>;
}

export type TicketSaleState =
  | { status: "idle" }
  | { status: "preview"; preview: TicketSalePreview }
  | { status: "success"; confirmation: TicketSaleConfirmation }
  | { status: "error"; message: string; code?: string };

export type CancelBoardingState =
  | { status: "idle" }
  | { status: "success"; boardingId: string; message: string }
  | { status: "error"; message: string };

const store = new PrismaBoardingStore();
const qrVerifier = createQrScanVerifier();
const auditLogger = prismaAuditLogger(prisma);

const previewQrBoarding = createPreviewQrBoarding({
  verifier: qrVerifier,
  store,
  auditLogger,
});
const boardWithQr = createBoardWithQr({
  verifier: qrVerifier,
  store,
  auditLogger,
  ticketCodes: cryptoTicketCodeGenerator,
});
const previewTicketSale = createPreviewTicketSale({ store });
const sellTickets = createSellTickets({
  store,
  ticketCodes: cryptoTicketCodeGenerator,
});
const cancelBoarding = createCancelBoarding({ store });

function firstInputError(error: InputError): string {
  return Object.values(error.fieldErrors)[0] ?? error.message;
}

function ticketOfficeActor(adminId: string, dockId: string | null, deviceId: string | null) {
  return { adminId, dockId, deviceId };
}

function resolveActionVesselKind(
  raw: FormDataEntryValue | null,
  area: StaffArea,
): string | undefined {
  const requested = typeof raw === "string" && raw !== "" ? raw : undefined;
  if (!area) return requested;
  if (requested === "BOAT" || requested === "FERRY") {
    assertCanOperateKind(area, requested);
  } else if (requested !== undefined) {
    const other: VesselKind = area === "BOAT" ? "FERRY" : "BOAT";
    assertCanOperateKind(area, other);
  }
  return area;
}

/** Escaneo del QR: valida y devuelve vista previa sin cobrar (RF-043 a RF-052). */
export async function scanQrAction(_previous: ScanState, formData: FormData): Promise<ScanState> {
  const admin = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const qr = formData.get("qr");
  const vehicleId = formData.get("vehicleId");
  const rawVesselKind = formData.get("vesselKind");

  try {
    const vesselKind = resolveActionVesselKind(rawVesselKind, post.area);
    const preview = await previewQrBoarding(
      {
        qr,
        vesselKind,
        mode: formData.get("mode") ?? undefined,
        vehicleId: typeof vehicleId === "string" && vehicleId !== "" ? vehicleId : undefined,
      },
      { adminId: admin.id, dockId: post.dockId, deviceId: post.deviceId },
    );
    return { status: "preview", preview };
  } catch (error) {
    return mapQrActionError(error, qr);
  }
}

/** Confirma y cobra de 1 a 5 boletos con el QR escaneado en la vista previa. */
export async function confirmQrBoardingAction(
  _previous: ScanState,
  formData: FormData,
): Promise<ScanState> {
  const admin = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const qr = formData.get("qr");
  const vehicleId = formData.get("vehicleId");
  const rawVesselKind = formData.get("vesselKind");
  const rawTicketCount = formData.get("ticketCount");
  const rawPhysicalCredential = formData.get("physicalCredential");

  const parsedTicketCount =
    typeof rawTicketCount === "string" && rawTicketCount.trim() !== ""
      ? Number(rawTicketCount)
      : undefined;
  const physicalCredential =
    typeof rawPhysicalCredential === "string" && rawPhysicalCredential !== ""
      ? rawPhysicalCredential
      : undefined;

  try {
    const vesselKind = resolveActionVesselKind(rawVesselKind, post.area);
    const confirmation = await boardWithQr(
      {
        qr,
        vesselKind,
        mode: formData.get("mode") ?? undefined,
        vehicleId: typeof vehicleId === "string" && vehicleId !== "" ? vehicleId : undefined,
        ticketCount: parsedTicketCount,
        physicalCredential,
      },
      { adminId: admin.id, dockId: post.dockId, deviceId: post.deviceId },
    );
    revalidatePath("/admin/taquilla");
    return { status: "success", confirmation };
  } catch (error) {
    return mapQrActionError(error, qr);
  }
}

function mapQrActionError(error: unknown, qr: FormDataEntryValue | null): ScanState {
  if (error instanceof BoardingError) {
    const state: ScanState = { status: "error", code: error.code, message: error.message };
    if (error.code === "INSUFFICIENT_BALANCE") {
      state.shortfallCents = Number(error.details.shortfallCents);
    }
    if (error.code === "VEHICLE_CHOICE_REQUIRED" && typeof qr === "string") {
      state.vehicleChoice = {
        qr,
        passengerName: String(error.details.passengerName ?? ""),
        vehicles: (error.details.vehicles as VehicleChoice[]) ?? [],
      };
    }
    return state;
  }
  if (error instanceof InputError) {
    return { status: "error", code: error.code, message: firstInputError(error) };
  }
  if (error instanceof DomainError) {
    return { status: "error", code: error.code, message: error.message };
  }
  throw error;
}

/** Vista previa de venta en efectivo (solo lectura): calcula desglose y cupo sin cobrar. */
export async function previewTicketSaleAction(
  _previous: TicketSaleState,
  formData: FormData,
): Promise<TicketSaleState> {
  const admin = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const rawVesselKind = formData.get("vesselKind");
  const tickets = formData.getAll("ticket").map((value) => {
    return { fareId: typeof value === "string" ? value : null };
  });

  try {
    const vesselKind = resolveActionVesselKind(rawVesselKind, post.area);
    const preview = await previewTicketSale(
      {
        vesselKind,
        tickets,
      },
      ticketOfficeActor(admin.id, post.dockId, post.deviceId),
    );
    return { status: "preview", preview };
  } catch (error) {
    if (error instanceof InputError || error instanceof DomainError) {
      return {
        status: "error",
        code: error.code,
        message: error instanceof InputError ? firstInputError(error) : error.message,
      };
    }
    throw error;
  }
}

export async function sellTicketsAction(
  _previous: TicketSaleState,
  formData: FormData,
): Promise<TicketSaleState> {
  const admin = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const rawVesselKind = formData.get("vesselKind");
  const rawExpectedTotalCents = formData.get("expectedTotalCents");
  const tickets = formData.getAll("ticket").map((value) => {
    return { fareId: typeof value === "string" ? value : null };
  });
  const expectedTotalCents =
    typeof rawExpectedTotalCents === "string" && rawExpectedTotalCents.trim() !== ""
      ? Number(rawExpectedTotalCents)
      : undefined;

  try {
    const vesselKind = resolveActionVesselKind(rawVesselKind, post.area);
    const confirmation = await sellTickets(
      {
        vesselKind,
        tickets,
        expectedTotalCents,
      },
      ticketOfficeActor(admin.id, post.dockId, post.deviceId),
    );
    revalidatePath("/admin/taquilla");
    return { status: "success", confirmation };
  } catch (error) {
    if (error instanceof InputError || error instanceof DomainError) {
      return {
        status: "error",
        code: error.code,
        message: error instanceof InputError ? firstInputError(error) : error.message,
      };
    }
    throw error;
  }
}

export async function cancelBoardingAction(
  _previous: CancelBoardingState,
  formData: FormData,
): Promise<CancelBoardingState> {
  const admin = await assertRole("ADMIN");
  const post = await getCurrentStaffPost(admin.id);
  const input = {
    boardingId: formData.get("boardingId"),
    reason: formData.get("reason"),
  };

  try {
    if (post.area && typeof input.boardingId === "string") {
      const parsedId = uuidSchema().safeParse(input.boardingId);
      if (parsedId.success) {
        const boarding = await prisma.boarding.findUnique({
          where: { id: parsedId.data },
          select: { departure: { select: { vesselKind: true } } },
        });
        if (boarding) {
          assertCanOperateKind(post.area, boarding.departure.vesselKind);
        }
      }
    }
    const result = await cancelBoarding(
      input,
      ticketOfficeActor(admin.id, post.dockId, post.deviceId),
    );
    if (result.notifications.length > 0) {
      const pushPersonalNotifications = createPushPersonalNotifications({
        push: new WebPushSender(),
        schedule: (task) => after(task),
      });
      await pushPersonalNotifications(result.notifications);
    }
    revalidatePath("/admin/taquilla");
    revalidatePath("/admin/caja");
    revalidatePath("/pasajero/saldo");
    const message =
      result.refundMethod === "CASH"
        ? `Abordaje cancelado. Se devolvieron ${Money.fromCents(result.refundedAmountCents).format()} en efectivo.`
        : result.refundMethod === "BALANCE"
          ? `Abordaje cancelado. Se reembolsaron ${Money.fromCents(result.refundedAmountCents).format()} al saldo del pasajero.`
          : result.vesselKind === "FERRY"
            ? "Abordaje cancelado sin devolución (en el transbordador no se reembolsa)."
            : "Abordaje cancelado sin devolución (el abordaje ya cerró).";
    return {
      status: "success",
      boardingId: result.boardingId,
      message,
    };
  } catch (error) {
    if (error instanceof InputError || error instanceof DomainError) {
      return {
        status: "error",
        message: error instanceof InputError ? firstInputError(error) : error.message,
      };
    }
    throw error;
  }
}
