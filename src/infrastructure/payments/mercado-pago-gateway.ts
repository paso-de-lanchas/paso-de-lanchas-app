import {
  InvalidWebhookSignatureError,
  MercadoPagoConfig,
  Payment,
  Preference,
  WebhookSignatureValidator,
} from "mercadopago";

import type {
  CreateCheckoutInput,
  PaymentGateway,
  PaymentWebhookHeaders,
  VerifiedProviderPayment,
} from "@/application/payments/ports";
import { DomainError } from "@/domain/shared/domain-error";
import { Money } from "@/domain/shared/money";

export type MercadoPagoMode = "sandbox" | "production";

export interface MercadoPagoGatewayConfig {
  mode?: MercadoPagoMode;
  accessToken: string | undefined;
  webhookSecret: string | undefined;
  appUrl: string;
}

function paymentStatus(status: string): VerifiedProviderPayment["status"] {
  if (status === "approved") return "APPROVED";
  if (status === "pending" || status === "in_process" || status === "authorized") {
    return "PENDING";
  }
  return "REJECTED";
}

function getClient(accessToken: string | undefined, mode: MercadoPagoMode): MercadoPagoConfig {
  if (!accessToken) {
    throw new DomainError(
      "PAYMENT_CONFIGURATION_MISSING",
      "Configura MP_ACCESS_TOKEN para habilitar las recargas en línea.",
    );
  }
  if (mode === "sandbox" && !accessToken.startsWith("TEST-")) {
    throw new DomainError(
      "TEST_CREDENTIALS_REQUIRED",
      "MP_MODE=sandbox solo acepta un Access Token de prueba (TEST-) de Mercado Pago.",
    );
  }
  if (mode === "production" && !accessToken.startsWith("APP_USR-")) {
    throw new DomainError(
      "PRODUCTION_CREDENTIALS_REQUIRED",
      "MP_MODE=production requiere un Access Token de producción (APP_USR-) de Mercado Pago.",
    );
  }
  return new MercadoPagoConfig({ accessToken });
}

export function createMercadoPagoGateway(config: MercadoPagoGatewayConfig): PaymentGateway {
  const mode: MercadoPagoMode = config.mode ?? "sandbox";

  return {
    async createCheckout(input: CreateCheckoutInput) {
      const client = getClient(config.accessToken, mode);
      const preference = await new Preference(client).create({
        body: {
          external_reference: input.paymentId,
          notification_url: `${config.appUrl}/api/payments/webhook`,
          back_urls: {
            success: `${config.appUrl}/pasajero/saldo/recargar?paymentId=${input.paymentId}&estado=success`,
            pending: `${config.appUrl}/pasajero/saldo/recargar?paymentId=${input.paymentId}&estado=pending`,
            failure: `${config.appUrl}/pasajero/saldo/recargar?paymentId=${input.paymentId}&estado=failure`,
          },
          items: [
            {
              id: input.paymentId,
              title: "Recarga de saldo",
              quantity: 1,
              currency_id: "MXN",
              unit_price: Number(input.amount.toDecimalString()),
            },
          ],
          payer: { email: input.payerEmail },
        },
        requestOptions: { idempotencyKey: input.idempotencyKey },
      });

      const redirectUrl =
        mode === "production" ? preference.init_point : preference.sandbox_init_point;
      if (!redirectUrl) {
        throw new Error(
          mode === "production"
            ? "Mercado Pago no devolvió la URL segura de Checkout Pro."
            : "Mercado Pago no devolvió la URL segura de Checkout Pro de prueba.",
        );
      }
      return { redirectUrl };
    },

    async verifyWebhook(headers: PaymentWebhookHeaders) {
      if (!config.webhookSecret) {
        throw new DomainError(
          "PAYMENT_CONFIGURATION_MISSING",
          "Configura MP_WEBHOOK_SECRET para validar las notificaciones de pago.",
        );
      }

      try {
        WebhookSignatureValidator.validate({
          xSignature: headers.signature,
          xRequestId: headers.requestId,
          dataId: headers.dataId,
          secret: config.webhookSecret,
          toleranceSeconds: 300,
        });
      } catch (error) {
        if (error instanceof InvalidWebhookSignatureError) return null;
        throw error;
      }

      if (!headers.dataId) return null;

      const providerPayment = await new Payment(getClient(config.accessToken, mode)).get({
        id: headers.dataId,
      });
      if (
        providerPayment.id === undefined ||
        providerPayment.external_reference === undefined ||
        providerPayment.status === undefined ||
        providerPayment.transaction_amount === undefined ||
        providerPayment.currency_id !== "MXN" ||
        !Number.isFinite(providerPayment.transaction_amount) ||
        providerPayment.transaction_amount <= 0
      ) {
        return null;
      }

      return {
        providerPaymentId: String(providerPayment.id),
        externalReference: providerPayment.external_reference,
        status: paymentStatus(providerPayment.status),
        amount: Money.fromPesos(providerPayment.transaction_amount),
      };
    },
  };
}
