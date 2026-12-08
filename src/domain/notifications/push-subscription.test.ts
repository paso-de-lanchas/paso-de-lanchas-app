import { describe, expect, it } from "vitest";

import {
  deletePushSubscriptionInputSchema,
  pushSubscriptionInputSchema,
} from "./push-subscription";

const VALID_SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123_def456-789",
  keys: {
    p256dh:
      "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
    auth: "tBHItJI5svbpez7KI4CCXg",
  },
};

describe("validación Zod de suscripción Web Push", () => {
  it("acepta una suscripción HTTPS válida con llaves base64url", () => {
    const parsed = pushSubscriptionInputSchema.safeParse(VALID_SUBSCRIPTION);
    expect(parsed.success).toBe(true);
  });

  it("rechaza endpoints que no sean HTTPS o excedan 1000 caracteres", () => {
    const http = pushSubscriptionInputSchema.safeParse({
      ...VALID_SUBSCRIPTION,
      endpoint: "http://example.com/push/123",
    });
    expect(http.success).toBe(false);

    const tooLong = pushSubscriptionInputSchema.safeParse({
      ...VALID_SUBSCRIPTION,
      endpoint: `https://example.com/${"a".repeat(1000)}`,
    });
    expect(tooLong.success).toBe(false);
  });

  it("rechaza llaves que no sean base64url o con longitud inválida", () => {
    const badChars = pushSubscriptionInputSchema.safeParse({
      ...VALID_SUBSCRIPTION,
      keys: {
        ...VALID_SUBSCRIPTION.keys,
        auth: "not valid+/base64!",
      },
    });
    expect(badChars.success).toBe(false);

    const shortKey = pushSubscriptionInputSchema.safeParse({
      ...VALID_SUBSCRIPTION,
      keys: {
        ...VALID_SUBSCRIPTION.keys,
        p256dh: "short",
      },
    });
    expect(shortKey.success).toBe(false);
  });

  it("valida la entrada de borrado con endpoint HTTPS", () => {
    expect(
      deletePushSubscriptionInputSchema.safeParse({ endpoint: VALID_SUBSCRIPTION.endpoint })
        .success,
    ).toBe(true);
    expect(
      deletePushSubscriptionInputSchema.safeParse({ endpoint: "javascript:alert(1)" }).success,
    ).toBe(false);
  });
});
