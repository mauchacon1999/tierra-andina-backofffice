import { sumDecimals } from "@ta/core";
import type { Database, Executor } from "@ta/db";
import type { MembershipRole, MobilePaymentFields, MobilePaymentListQuery } from "@ta/validators";

import { diffChanges, recordAudit } from "@/lib/audit";
import { AppError, ErrorCode } from "@/lib/errors";
import { isUniqueViolation } from "@/lib/pg-errors";
import type { Actor } from "@/lib/types";

import {
  attachPendingPayments,
  deletePaymentById,
  findClosePayments,
  findMobilePaymentMethodId,
  findPaymentById,
  findPendingPayments,
  insertPayment,
  releaseClosePayments,
  updatePaymentById,
  upsertCloseMethodAmount,
  type MobilePaymentRecord,
  type MobilePaymentRow,
} from "./mobile-payments.repository";

/*
 * Pagos móviles received from customers (docs/modules/mobile-payments.md). The manager
 * registers them during the day; they stay pending until a daily close takes them, and then
 * the close's "Pago móvil" amount is their sum. Once in a close only the owner changes them.
 */

export type { MobilePaymentRow };
export type StaffActor = Actor & { role: MembershipRole };

const DUPLICATE_MESSAGE = "Ese pago ya está registrado (misma referencia)";

function duplicate(): AppError {
  return new AppError(ErrorCode.MOBILE_PAYMENT_DUPLICATE, DUPLICATE_MESSAGE, undefined, {
    fieldErrors: { reference: [DUPLICATE_MESSAGE] },
  });
}

/** A payment can't be dated after today (Caracas): it has not happened yet. */
function assertNotFuture(operationDate: string, today: string): void {
  if (operationDate <= today) return;
  const text = "La fecha del pago no puede ser posterior a hoy";
  throw new AppError(ErrorCode.MOBILE_PAYMENT_FUTURE_DATE, text, undefined, {
    fieldErrors: { operationDate: [text] },
  });
}

async function loadPayment(db: Executor, storeId: string, id: string): Promise<MobilePaymentRow> {
  const row = await findPaymentById(db, storeId, id);
  if (!row) throw new AppError(ErrorCode.MOBILE_PAYMENT_NOT_FOUND, "El pago móvil no existe");
  return row;
}

/** Only the owner touches a payment already summed into a close. */
function assertEditable(actor: StaffActor, payment: MobilePaymentRecord): void {
  if (payment.dailyCloseId === null || actor.role === "owner") return;
  throw new AppError(
    ErrorCode.MOBILE_PAYMENT_LOCKED,
    "Ese pago ya está en un cierre. Solo el dueño puede cambiarlo.",
  );
}

/** Sum of the payments' Bs amounts (4 decimals). */
export function totalBs(payments: readonly { amountBs: string }[]): string {
  return sumDecimals(payments.map((p) => p.amountBs));
}

/** The pending payments of the store, or those summed into one close. */
export function listMobilePayments(
  db: Database,
  storeId: string,
  query: MobilePaymentListQuery,
): Promise<MobilePaymentRow[]> {
  return query.closeId
    ? findClosePayments(db, storeId, query.closeId)
    : findPendingPayments(db, storeId);
}

/**
 * Registers a payment (pending until the next close). Audited.
 * @throws AppError MOBILE_PAYMENT_DUPLICATE, MOBILE_PAYMENT_FUTURE_DATE
 */
export async function createMobilePayment(
  db: Database,
  actor: Actor,
  input: MobilePaymentFields,
  today: string,
): Promise<MobilePaymentRow> {
  assertNotFuture(input.operationDate, today);
  try {
    const id = await db.transaction(async (tx) => {
      const row = await insertPayment(tx, {
        ...input,
        storeId: actor.storeId,
        registeredBy: actor.userId,
        createdBy: actor.userId,
        updatedBy: actor.userId,
      });
      await recordAudit(tx, actor, {
        tableName: "mobile_payments",
        recordId: row.id,
        action: "insert",
        changes: row,
      });
      return row.id;
    });
    return loadPayment(db, actor.storeId, id);
  } catch (error) {
    if (isUniqueViolation(error, "mobile_payments_store_id_reference_key")) throw duplicate();
    throw error;
  }
}

/**
 * Corrects a payment (every field). A pending one: the manager or the owner; one in a close:
 * the owner only, and the close's "Pago móvil" amount is recalculated. Audited.
 * @throws AppError MOBILE_PAYMENT_NOT_FOUND, MOBILE_PAYMENT_LOCKED, MOBILE_PAYMENT_DUPLICATE,
 *   MOBILE_PAYMENT_FUTURE_DATE
 */
export async function updateMobilePayment(
  db: Database,
  actor: StaffActor,
  id: string,
  input: MobilePaymentFields,
  today: string,
): Promise<MobilePaymentRow> {
  const before = await loadPayment(db, actor.storeId, id);
  assertEditable(actor, before);
  assertNotFuture(input.operationDate, today);
  try {
    await db.transaction(async (tx) => {
      const after = await updatePaymentById(tx, id, { ...input, updatedBy: actor.userId });
      if (after.dailyCloseId) await syncCloseAmount(tx, actor, after.dailyCloseId);
      const { registeredByName: _name, ...beforeRecord } = before;
      await recordAudit(tx, actor, {
        tableName: "mobile_payments",
        recordId: id,
        action: "update",
        changes: diffChanges(beforeRecord, after),
      });
    });
  } catch (error) {
    if (isUniqueViolation(error, "mobile_payments_store_id_reference_key")) throw duplicate();
    throw error;
  }
  return loadPayment(db, actor.storeId, id);
}

/**
 * Deletes a payment (same permissions as correcting it); if it was in a close, the close's
 * "Pago móvil" amount is recalculated. Audited with the deleted row.
 * @throws AppError MOBILE_PAYMENT_NOT_FOUND, MOBILE_PAYMENT_LOCKED
 */
export async function deleteMobilePayment(
  db: Database,
  actor: StaffActor,
  id: string,
): Promise<void> {
  const before = await loadPayment(db, actor.storeId, id);
  assertEditable(actor, before);
  await db.transaction(async (tx) => {
    await deletePaymentById(tx, id);
    if (before.dailyCloseId) await syncCloseAmount(tx, actor, before.dailyCloseId);
    await recordAudit(tx, actor, {
      tableName: "mobile_payments",
      recordId: id,
      action: "delete",
      changes: before,
    });
  });
}

// Daily close integration (called by the daily-closes service inside its transaction) ----------

/** Id of the "Pago móvil" payment method. Fails loudly if the seed is missing it. */
export async function mobilePaymentMethodId(db: Executor): Promise<string> {
  const id = await findMobilePaymentMethodId(db);
  if (!id) throw new Error("payment method 'mobile_payment' is missing (run the seed)");
  return id;
}

/**
 * A close takes every pending payment of the store dated up to its day (a payment registered
 * after the close of its day goes to the next one). Returns the payments taken.
 */
export function takePendingPayments(
  tx: Executor,
  actor: Actor,
  closeId: string,
  businessDate: string,
): Promise<MobilePaymentRecord[]> {
  return attachPendingPayments(tx, actor.storeId, closeId, businessDate, actor.userId);
}

/** Payments summed into a close (to override the typed "Pago móvil" amount). */
export function paymentsOfClose(
  tx: Executor,
  storeId: string,
  closeId: string,
): Promise<MobilePaymentRecord[]> {
  return findClosePayments(tx, storeId, closeId);
}

/** A deleted close gives its payments back: they become pending again. Returns how many. */
export function releasePaymentsOfClose(
  tx: Executor,
  actor: Actor,
  closeId: string,
): Promise<number> {
  return releaseClosePayments(tx, closeId, actor.userId);
}

/** After a payment of a close changed: the close's "Pago móvil" amount is their sum again. */
async function syncCloseAmount(tx: Executor, actor: Actor, closeId: string): Promise<void> {
  const payments = await findClosePayments(tx, actor.storeId, closeId);
  await upsertCloseMethodAmount(tx, {
    dailyCloseId: closeId,
    paymentMethodId: await mobilePaymentMethodId(tx),
    amount: totalBs(payments),
    userId: actor.userId,
  });
}
