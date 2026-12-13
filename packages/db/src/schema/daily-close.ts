import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { cashDestination, currency, dailyCloseStatus } from "./_enums";
import { auditColumns, id, money, timestamps } from "./_shared";
import { users } from "./auth";
import { stores } from "./organization";

/**
 * How the shop gets paid (card terminal, mobile payment, cash Bs, cash USD). Records, not
 * columns, so new methods need no migration. `code` is the stable key, `name` the Spanish label.
 */
export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: id(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    currency: currency("currency").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
    ...auditColumns,
  },
  (t) => [unique("payment_methods_code_key").on(t.code)],
);

/**
 * One close per store and business day, submitted by the manager. Amounts only, each in its own
 * currency (owner decision 2026-10-17): no rate and no conversion; totals per currency are
 * computed from the payments (@ta/core daily-close). The owner reviews and approves it.
 */
export const dailyCloses = pgTable(
  "daily_closes",
  {
    id: id(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    businessDate: date("business_date", { mode: "string" }).notNull(),
    submittedBy: uuid("submitted_by")
      .notNull()
      .references(() => users.id),
    /** Batch ("lote") number of the card terminal's close that day, to match the bank. */
    cardBatch: text("card_batch"),
    cashDestination: cashDestination("cash_destination").notNull(),
    status: dailyCloseStatus("status").notNull().default("submitted"),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    note: text("note"),
    ...timestamps,
    ...auditColumns,
  },
  (t) => [
    // Also serves lookups by store_id (leading column).
    unique("daily_closes_store_id_business_date_key").on(t.storeId, t.businessDate),
    index("daily_closes_business_date_idx").on(t.businessDate),
    index("daily_closes_submitted_by_idx").on(t.submittedBy),
    index("daily_closes_approved_by_idx").on(t.approvedBy),
    check(
      "daily_closes_approval_check",
      sql`(${t.status} = 'approved') = (${t.approvedBy} IS NOT NULL AND ${t.approvedAt} IS NOT NULL)`,
    ),
  ],
);

/** Amount collected per payment method in a close. `amount` is in the method's currency. */
export const dailyClosePayments = pgTable(
  "daily_close_payments",
  {
    id: id(),
    dailyCloseId: uuid("daily_close_id")
      .notNull()
      .references(() => dailyCloses.id),
    paymentMethodId: uuid("payment_method_id")
      .notNull()
      .references(() => paymentMethods.id),
    amount: money("amount").notNull(),
    ...timestamps,
    ...auditColumns,
  },
  (t) => [
    // Also serves lookups by daily_close_id (leading column).
    unique("daily_close_payments_daily_close_id_payment_method_id_key").on(
      t.dailyCloseId,
      t.paymentMethodId,
    ),
    index("daily_close_payments_payment_method_id_idx").on(t.paymentMethodId),
    check("daily_close_payments_amount_check", sql`${t.amount} >= 0`),
  ],
);

/**
 * A pago móvil a customer paid into the shop, registered one by one during the day (read from a
 * photo of the customer's phone or typed; the photo is never stored). `daily_close_id` stays
 * NULL while pending: submitting a close takes every pending payment of the store, and the
 * close's "Pago móvil" amount is their sum. A payment registered after that close waits for the
 * next one. Bs only, no rate (like the rest of the close).
 */
export const mobilePayments = pgTable(
  "mobile_payments",
  {
    id: id(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id),
    /** Date of the operation as the bank shows it. */
    operationDate: date("operation_date", { mode: "string" }).notNull(),
    amountBs: money("amount_bs").notNull(),
    /** Bank reference, digits only. Unique per store: the same payment cannot be counted twice. */
    reference: text("reference").notNull(),
    /** SUDEBAN code of the payer's bank (`VE_BANKS` in @ta/core). */
    payerBankCode: text("payer_bank_code"),
    payerPhone: text("payer_phone"),
    payerIdDocument: text("payer_id_document"),
    dailyCloseId: uuid("daily_close_id").references(() => dailyCloses.id),
    registeredBy: uuid("registered_by")
      .notNull()
      .references(() => users.id),
    ...timestamps,
    ...auditColumns,
  },
  (t) => [
    // Also serves lookups by store_id (leading column).
    unique("mobile_payments_store_id_reference_key").on(t.storeId, t.reference),
    index("mobile_payments_daily_close_id_idx").on(t.dailyCloseId),
    index("mobile_payments_registered_by_idx").on(t.registeredBy),
    check("mobile_payments_amount_bs_check", sql`${t.amountBs} > 0`),
    check("mobile_payments_reference_check", sql`${t.reference} ~ '^[0-9]{4,20}$'`),
    check(
      "mobile_payments_payer_bank_code_check",
      sql`${t.payerBankCode} IS NULL OR ${t.payerBankCode} ~ '^[0-9]{4}$'`,
    ),
  ],
);

// Relations ------------------------------------------------------------------------------------

export const paymentMethodsRelations = relations(paymentMethods, ({ many }) => ({
  dailyClosePayments: many(dailyClosePayments),
}));

export const dailyClosesRelations = relations(dailyCloses, ({ one, many }) => ({
  store: one(stores, { fields: [dailyCloses.storeId], references: [stores.id] }),
  submitter: one(users, { fields: [dailyCloses.submittedBy], references: [users.id] }),
  payments: many(dailyClosePayments),
  mobilePayments: many(mobilePayments),
}));

export const mobilePaymentsRelations = relations(mobilePayments, ({ one }) => ({
  store: one(stores, { fields: [mobilePayments.storeId], references: [stores.id] }),
  dailyClose: one(dailyCloses, {
    fields: [mobilePayments.dailyCloseId],
    references: [dailyCloses.id],
  }),
  registrar: one(users, { fields: [mobilePayments.registeredBy], references: [users.id] }),
}));

export const dailyClosePaymentsRelations = relations(dailyClosePayments, ({ one }) => ({
  dailyClose: one(dailyCloses, {
    fields: [dailyClosePayments.dailyCloseId],
    references: [dailyCloses.id],
  }),
  paymentMethod: one(paymentMethods, {
    fields: [dailyClosePayments.paymentMethodId],
    references: [paymentMethods.id],
  }),
}));

export const storesDailyCloseRelations = relations(stores, ({ many }) => ({
  dailyCloses: many(dailyCloses),
}));
