import { describe, expect, it } from "vitest";

import { createPendingOnlinePayment } from "@/domain/payments/online-payment";
import { Money } from "@/domain/shared/money";

import { InMemoryPaymentRepository } from "./in-memory-payment-repository";

describe("InMemoryPaymentRepository", () => {
  function createRepository() {
    const repository = new InMemoryPaymentRepository({
      minimum: Money.fromPesos("20.00"),
      maximum: Money.fromPesos("500.00"),
    });
    return repository;
  }

  async function createPendingPayment(repository: InMemoryPaymentRepository) {
    await repository.createPending(
      createPendingOnlinePayment({
        id: "payment-id",
        userId: "passenger-id",
        amount: Money.fromPesos("50.00"),
        idempotencyKey: "idempotency-key",
        createdAt: new Date("2026-11-23T12:00:00.000Z"),
      }),
    );
  }

  it("credits an approved provider payment once and audits the credit", async () => {
    const repository = createRepository();
    await createPendingPayment(repository);
    const approval = {
      providerPaymentId: "provider-payment-id",
      externalReference: "payment-id",
      status: "APPROVED" as const,
      amount: Money.fromPesos("50.00"),
    };
    const confirmedAt = new Date("2026-11-23T12:05:00.000Z");

    await expect(repository.processProviderPayment(approval, confirmedAt)).resolves.toMatchObject({
      status: "APPROVED",
    });
    await expect(repository.processProviderPayment(approval, confirmedAt)).resolves.toMatchObject({
      status: "ALREADY_APPROVED",
    });
    expect(repository.getBalance("passenger-id")).toEqual(Money.fromPesos("50.00"));
    expect(repository.getPayment("payment-id")).toMatchObject({
      status: "APPROVED",
      providerPaymentId: "provider-payment-id",
      confirmedAt,
    });
    expect(repository.auditEntries).toHaveLength(1);
    expect(repository.auditEntries[0]).toMatchObject({ action: "TOPUP_ONLINE_CONFIRMED" });
  });

  it("does not credit pending or rejected payments", async () => {
    const repository = createRepository();
    await createPendingPayment(repository);

    await expect(
      repository.processProviderPayment(
        {
          providerPaymentId: "provider-payment-id",
          externalReference: "payment-id",
          status: "PENDING",
          amount: Money.fromPesos("50.00"),
        },
        new Date(),
      ),
    ).resolves.toMatchObject({ status: "PENDING" });
    await expect(
      repository.processProviderPayment(
        {
          providerPaymentId: "provider-payment-id",
          externalReference: "payment-id",
          status: "REJECTED",
          amount: Money.fromPesos("50.00"),
        },
        new Date(),
      ),
    ).resolves.toMatchObject({ status: "REJECTED" });

    expect(repository.getBalance("passenger-id")).toEqual(Money.zero());
    expect(repository.auditEntries).toMatchObject([
      {
        action: "WEBHOOK_REJECTED",
        details: { reason: "PROVIDER_PAYMENT_NOT_APPROVED" },
      },
    ]);
  });

  it.each(["PENDING", "REJECTED"] as const)(
    "accepts a new approved provider payment after a prior %s attempt",
    async (priorStatus) => {
      const repository = createRepository();
      await createPendingPayment(repository);
      const firstProviderPaymentId = "first-provider-payment-id";
      const retryProviderPaymentId = "retry-provider-payment-id";
      const amount = Money.fromPesos("50.00");

      await repository.processProviderPayment(
        {
          providerPaymentId: firstProviderPaymentId,
          externalReference: "payment-id",
          status: priorStatus,
          amount,
        },
        new Date("2026-11-23T12:01:00.000Z"),
      );

      const retry = {
        providerPaymentId: retryProviderPaymentId,
        externalReference: "payment-id",
        status: "APPROVED" as const,
        amount,
      };
      await expect(
        repository.processProviderPayment(retry, new Date("2026-11-23T12:05:00.000Z")),
      ).resolves.toMatchObject({ status: "APPROVED" });
      await expect(
        repository.processProviderPayment(retry, new Date("2026-11-23T12:06:00.000Z")),
      ).resolves.toMatchObject({ status: "ALREADY_APPROVED" });

      expect(repository.getBalance("passenger-id")).toEqual(amount);
      expect(repository.getPayment("payment-id")).toMatchObject({
        status: "APPROVED",
        providerPaymentId: retryProviderPaymentId,
      });
      expect(
        repository.auditEntries.filter((entry) => entry.action === "TOPUP_ONLINE_CONFIRMED"),
      ).toHaveLength(1);
    },
  );

  it("rejects mismatched amounts without changing the balance and records the rejection", async () => {
    const repository = createRepository();
    await createPendingPayment(repository);

    await expect(
      repository.processProviderPayment(
        {
          providerPaymentId: "provider-payment-id",
          externalReference: "payment-id",
          status: "APPROVED",
          amount: Money.fromPesos("49.99"),
        },
        new Date(),
      ),
    ).resolves.toMatchObject({ status: "REJECTED" });

    expect(repository.getBalance("passenger-id")).toEqual(Money.zero());
    expect(repository.auditEntries).toMatchObject([
      { action: "WEBHOOK_REJECTED", details: { reason: "PAYMENT_DATA_MISMATCH" } },
    ]);
  });

  it("flags a different approved provider payment for a refund without crediting again", async () => {
    const repository = createRepository();
    await createPendingPayment(repository);
    await repository.processProviderPayment(
      {
        providerPaymentId: "provider-payment-id",
        externalReference: "payment-id",
        status: "APPROVED",
        amount: Money.fromPesos("50.00"),
      },
      new Date(),
    );

    await expect(
      repository.processProviderPayment(
        {
          providerPaymentId: "different-provider-payment-id",
          externalReference: "payment-id",
          status: "APPROVED",
          amount: Money.fromPesos("50.00"),
        },
        new Date(),
      ),
    ).resolves.toMatchObject({ status: "REJECTED" });
    expect(repository.getBalance("passenger-id")).toEqual(Money.fromPesos("50.00"));
    expect(repository.auditEntries).toMatchObject([
      { action: "TOPUP_ONLINE_CONFIRMED" },
      {
        action: "WEBHOOK_REJECTED",
        details: {
          reason: "DOUBLE_PAYMENT_REFUND_NEEDED",
          approvedProviderPaymentId: "provider-payment-id",
          receivedProviderPaymentId: "different-provider-payment-id",
        },
      },
    ]);
  });

  it("does not credit a payment that was already refunded", async () => {
    const repository = createRepository();
    await createPendingPayment(repository);
    const providerPaymentId = "refunded-provider-payment-id";
    repository.markRefunded("payment-id", providerPaymentId);

    await expect(
      repository.processProviderPayment(
        {
          providerPaymentId,
          externalReference: "payment-id",
          status: "APPROVED",
          amount: Money.fromPesos("50.00"),
        },
        new Date(),
      ),
    ).resolves.toMatchObject({ status: "REJECTED" });

    expect(repository.getBalance("passenger-id")).toEqual(Money.zero());
    expect(repository.getPayment("payment-id")).toMatchObject({
      status: "REJECTED",
      providerPaymentId,
    });
    expect(repository.auditEntries).toMatchObject([
      {
        action: "WEBHOOK_REJECTED",
        details: {
          reason: "PAYMENT_ALREADY_REFUNDED",
          paymentId: "payment-id",
        },
      },
    ]);
  });
});
