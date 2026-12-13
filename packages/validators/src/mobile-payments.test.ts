import { describe, expect, test } from "bun:test";

import { formatValidationMessage as text } from "./messages";
import { mobilePaymentInputSchema, mobilePaymentListQuerySchema } from "./mobile-payments";

const PAYMENT = {
  operationDate: "2026-12-13",
  amountBs: "1250.50",
  reference: "004512345678",
  payerBankCode: "0134" as const,
  payerPhone: "0414-123.45.67",
  payerIdDocument: "v-12.345.678",
};

const errors = (r: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((r.error?.issues ?? []).map((i) => [i.path.join("."), text(i.message)]));

describe("mobilePaymentInputSchema", () => {
  test("normalizes the payer's phone and cédula as the banks write them", () => {
    expect(mobilePaymentInputSchema.parse(PAYMENT)).toEqual({
      ...PAYMENT,
      payerPhone: "04141234567",
      payerIdDocument: "V12345678",
    });
  });

  test("the payer's bank, phone and cédula are optional: empty or missing is null", () => {
    expect(
      mobilePaymentInputSchema.parse({
        operationDate: "2026-12-13",
        amountBs: "35",
        reference: "1234",
        payerBankCode: "",
        payerPhone: "  ",
      }),
    ).toEqual({
      operationDate: "2026-12-13",
      amountBs: "35",
      reference: "1234",
      payerBankCode: null,
      payerPhone: null,
      payerIdDocument: null,
    });
  });

  test("the reference keeps only its digits and needs 4 to 20 of them", () => {
    expect(
      mobilePaymentInputSchema.parse({ ...PAYMENT, reference: "0045 1234-56" }).reference,
    ).toBe("0045123456");
    for (const reference of ["123", "12AB34", "1".repeat(21)]) {
      expect(errors(mobilePaymentInputSchema.safeParse({ ...PAYMENT, reference }))).toEqual({
        reference: "La referencia debe tener entre 4 y 20 dígitos",
      });
    }
  });

  test("the amount must be greater than 0, written with a dot", () => {
    expect(errors(mobilePaymentInputSchema.safeParse({ ...PAYMENT, amountBs: "0" }))).toEqual({
      amountBs: "El monto debe ser mayor que 0",
    });
    expect(
      errors(mobilePaymentInputSchema.safeParse({ ...PAYMENT, amountBs: "1.250,50" })),
    ).toEqual({ amountBs: "El monto debe ser un número con punto decimal (p. ej. 15.50)" });
  });

  test("rejects an unknown bank, a bad phone or cédula and a malformed date", () => {
    expect(
      errors(
        mobilePaymentInputSchema.safeParse({
          ...PAYMENT,
          operationDate: "13/12/2026",
          payerBankCode: "9999",
          payerPhone: "02121234567",
          payerIdDocument: "12345678",
        }),
      ),
    ).toEqual({
      operationDate: "La fecha no es válida (AAAA-MM-DD)",
      payerBankCode: "Elige un banco de la lista",
      payerPhone:
        "El teléfono debe tener 11 dígitos y empezar por 0412, 0414, 0416, 0422, 0424 o 0426",
      payerIdDocument: "Escribe la cédula o RIF con su letra (V, E, J, G o P) y sin puntos",
    });
  });
});

describe("mobilePaymentListQuerySchema", () => {
  test("no close means the pending payments; a close id must be a uuid", () => {
    expect(mobilePaymentListQuerySchema.parse({})).toEqual({});
    expect(mobilePaymentListQuerySchema.safeParse({ closeId: "abc" }).success).toBe(false);
  });
});
