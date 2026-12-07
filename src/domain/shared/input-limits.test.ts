import { describe, expect, it } from "vitest";

import {
  ANNOUNCEMENT_MESSAGE_INPUT_PROPS,
  ANNOUNCEMENT_TITLE_INPUT_PROPS,
  CASH_COUNTED_INPUT_PROPS,
  DEVICE_NAME_INPUT_PROPS,
  EMAIL_INPUT_PROPS,
  PASSWORD_INPUT_PROPS,
  PERSON_NAME_INPUT_PROPS,
  PHONE_DIGITS_LENGTH,
  PHONE_INPUT_PROPS,
  PLATE_INPUT_PROPS,
  sanitizeMexicanPhoneInput,
  SHORT_REASON_INPUT_PROPS,
  VESSEL_PASSENGER_CAPACITY_INPUT_PROPS,
  VESSEL_VEHICLE_CAPACITY_INPUT_PROPS,
} from "./input-limits";
import {
  emailValidator,
  intRangeSchema,
  longTextSchema,
  mexicanPhoneSchema,
  personNameSchema,
  pesoAmountSchema,
  plateValidator,
  sharedPasswordSchema,
  shortTextSchema,
} from "./validators";

describe("input-limits alineados con esquemas Zod", () => {
  it("teléfono: exige exactamente 10 dígitos en HTML y en Zod", () => {
    const schema = mexicanPhoneSchema();
    expect(PHONE_INPUT_PROPS.minLength).toBe(PHONE_DIGITS_LENGTH);
    expect(PHONE_INPUT_PROPS.maxLength).toBe(PHONE_DIGITS_LENGTH);
    expect(PHONE_INPUT_PROPS.inputMode).toBe("numeric");
    expect(new RegExp(`^${PHONE_INPUT_PROPS.pattern}$`).test("9211234567")).toBe(true);
    expect(new RegExp(`^${PHONE_INPUT_PROPS.pattern}$`).test("921123456")).toBe(false);
    expect(new RegExp(`^${PHONE_INPUT_PROPS.pattern}$`).test("92112345678")).toBe(false);

    expect(schema.safeParse("9211234567").success).toBe(true);
    expect(schema.safeParse("9".repeat(PHONE_INPUT_PROPS.maxLength + 1)).success).toBe(false);
  });

  it("sanitizeMexicanPhoneInput normaliza pegado con espacios, guiones y +52", () => {
    expect(sanitizeMexicanPhoneInput("229 123 4567")).toBe("2291234567");
    expect(sanitizeMexicanPhoneInput("+52 (229) 123-4567")).toBe("2291234567");
    expect(sanitizeMexicanPhoneInput("52 229 123 4567")).toBe("2291234567");
    expect(sanitizeMexicanPhoneInput("abc229-123-456789")).toBe("2291234567");
  });

  it("placas: 3 a 10 caracteres en HTML y en Zod", () => {
    const schema = plateValidator();
    expect(PLATE_INPUT_PROPS.minLength).toBe(3);
    expect(PLATE_INPUT_PROPS.maxLength).toBe(10);

    expect(schema.safeParse("A".repeat(PLATE_INPUT_PROPS.minLength)).success).toBe(true);
    expect(schema.safeParse("A".repeat(PLATE_INPUT_PROPS.maxLength)).success).toBe(true);
    expect(schema.safeParse("A".repeat(PLATE_INPUT_PROPS.minLength - 1)).success).toBe(false);
    expect(schema.safeParse("A".repeat(PLATE_INPUT_PROPS.maxLength + 1)).success).toBe(false);
  });

  it("nombre de persona y correo coinciden con personNameSchema y emailValidator", () => {
    const nameSchema = personNameSchema();
    expect(nameSchema.safeParse("A".repeat(PERSON_NAME_INPUT_PROPS.minLength)).success).toBe(true);
    expect(nameSchema.safeParse("A".repeat(PERSON_NAME_INPUT_PROPS.maxLength)).success).toBe(true);
    expect(nameSchema.safeParse("A".repeat(PERSON_NAME_INPUT_PROPS.maxLength + 1)).success).toBe(
      false,
    );

    const emailSchema = emailValidator();
    const tooLongEmail = `${"a".repeat(EMAIL_INPUT_PROPS.maxLength - 10)}@ejemplo.com`;
    expect(tooLongEmail.length).toBeGreaterThan(EMAIL_INPUT_PROPS.maxLength);
    expect(emailSchema.safeParse(tooLongEmail).success).toBe(false);
  });

  it("contraseña, motivos, avisos, dispositivos, capacidades y efectivo coinciden con Zod", () => {
    expect(
      sharedPasswordSchema.safeParse(`a1${"x".repeat(PASSWORD_INPUT_PROPS.maxLength - 2)}`).success,
    ).toBe(true);
    expect(
      sharedPasswordSchema.safeParse(`a1${"x".repeat(PASSWORD_INPUT_PROPS.maxLength - 1)}`).success,
    ).toBe(false);

    const reasonSchema = shortTextSchema({
      min: SHORT_REASON_INPUT_PROPS.minLength,
      max: SHORT_REASON_INPUT_PROPS.maxLength,
    });
    expect(reasonSchema.safeParse("x".repeat(SHORT_REASON_INPUT_PROPS.maxLength)).success).toBe(
      true,
    );
    expect(reasonSchema.safeParse("x".repeat(SHORT_REASON_INPUT_PROPS.maxLength + 1)).success).toBe(
      false,
    );

    const titleSchema = shortTextSchema({
      min: ANNOUNCEMENT_TITLE_INPUT_PROPS.minLength,
      max: ANNOUNCEMENT_TITLE_INPUT_PROPS.maxLength,
    });
    expect(
      titleSchema.safeParse("a".repeat(ANNOUNCEMENT_TITLE_INPUT_PROPS.maxLength + 1)).success,
    ).toBe(false);

    const msgSchema = longTextSchema({
      min: ANNOUNCEMENT_MESSAGE_INPUT_PROPS.minLength,
      max: ANNOUNCEMENT_MESSAGE_INPUT_PROPS.maxLength,
    });
    expect(
      msgSchema.safeParse("a".repeat(ANNOUNCEMENT_MESSAGE_INPUT_PROPS.maxLength + 1)).success,
    ).toBe(false);

    const deviceSchema = shortTextSchema({
      min: DEVICE_NAME_INPUT_PROPS.minLength,
      max: DEVICE_NAME_INPUT_PROPS.maxLength,
    });
    expect(deviceSchema.safeParse("a".repeat(DEVICE_NAME_INPUT_PROPS.maxLength + 1)).success).toBe(
      false,
    );

    const passengerCapSchema = intRangeSchema({
      min: VESSEL_PASSENGER_CAPACITY_INPUT_PROPS.min,
      max: VESSEL_PASSENGER_CAPACITY_INPUT_PROPS.max,
    });
    expect(passengerCapSchema.safeParse(VESSEL_PASSENGER_CAPACITY_INPUT_PROPS.max).success).toBe(
      true,
    );
    expect(
      passengerCapSchema.safeParse(VESSEL_PASSENGER_CAPACITY_INPUT_PROPS.max + 1).success,
    ).toBe(false);

    const vehicleCapSchema = intRangeSchema({
      min: VESSEL_VEHICLE_CAPACITY_INPUT_PROPS.min,
      max: VESSEL_VEHICLE_CAPACITY_INPUT_PROPS.max,
    });
    expect(vehicleCapSchema.safeParse(VESSEL_VEHICLE_CAPACITY_INPUT_PROPS.max).success).toBe(true);
    expect(vehicleCapSchema.safeParse(VESSEL_VEHICLE_CAPACITY_INPUT_PROPS.max + 1).success).toBe(
      false,
    );

    const cashSchema = pesoAmountSchema({
      min: CASH_COUNTED_INPUT_PROPS.min,
      max: CASH_COUNTED_INPUT_PROPS.max,
    });
    expect(cashSchema.safeParse(CASH_COUNTED_INPUT_PROPS.max).success).toBe(true);
    expect(cashSchema.safeParse(CASH_COUNTED_INPUT_PROPS.max + 1).success).toBe(false);
  });
});
