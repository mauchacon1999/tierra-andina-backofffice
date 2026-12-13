import { z } from "zod";

import { positiveAmount } from "./daily-closes";
import { businessDateSchema } from "./exchange-rates";
import { message } from "./messages";
import { supplierPaymentAccountInputSchema } from "./payables";

/*
 * Pagos móviles received from customers (docs/modules/mobile-payments.md): registered one by
 * one during the day and summed into the next daily close. Bs only, no rate. Messages are
 * tokens (messages.ts).
 */

/** Code of the "Pago móvil" payment method (seed data): the close's amount of the payments. */
export const MOBILE_PAYMENT_METHOD_CODE = "mobile_payment";

/** Digits only: spaces, dots and dashes typed or read by the OCR are removed. 4 to 20 digits. */
export const mobilePaymentReferenceSchema = z
  .string({ error: message("mobilePayment.referenceInvalid") })
  .transform((v) => v.replace(/[\s.-]/g, ""))
  .refine((v) => /^\d{4,20}$/.test(v), message("mobilePayment.referenceInvalid"));

/** An empty or missing value is `null` (a cleared form field). */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (v: string | null | undefined) => (v === undefined || v?.trim() === "" ? null : v),
    schema.nullable(),
  );

const { bankCode, phone, idDocument } = supplierPaymentAccountInputSchema.shape;

/** POST /api/v1/mobile-payments and PUT /:id (replaces every field). */
export const mobilePaymentInputSchema = z.object({
  operationDate: businessDateSchema,
  amountBs: positiveAmount,
  reference: mobilePaymentReferenceSchema,
  payerBankCode: optional(bankCode),
  payerPhone: optional(phone),
  payerIdDocument: optional(idDocument),
});

export type MobilePaymentInput = z.input<typeof mobilePaymentInputSchema>;
export type MobilePaymentFields = z.output<typeof mobilePaymentInputSchema>;

/** GET /api/v1/mobile-payments — the pending ones, or those of one close. */
export const mobilePaymentListQuerySchema = z.object({ closeId: z.uuid().optional() });

export type MobilePaymentListQuery = z.infer<typeof mobilePaymentListQuerySchema>;

export const mobilePaymentSchema = z.object({
  id: z.uuid(),
  operationDate: z.string(),
  amountBs: z.string(),
  reference: z.string(),
  payerBankCode: z.string().nullable(),
  payerBankName: z.string().nullable(),
  payerPhone: z.string().nullable(),
  payerIdDocument: z.string().nullable(),
  /** `null` while pending (not in a close yet). */
  dailyCloseId: z.uuid().nullable(),
  registeredByName: z.string(),
  createdAt: z.string(),
});

export type MobilePayment = z.infer<typeof mobilePaymentSchema>;

export const mobilePaymentListSchema = z.object({
  data: z.array(mobilePaymentSchema),
  /** Sum of `amountBs` of the listed payments. */
  totalBs: z.string(),
});

export type MobilePaymentList = z.infer<typeof mobilePaymentListSchema>;
