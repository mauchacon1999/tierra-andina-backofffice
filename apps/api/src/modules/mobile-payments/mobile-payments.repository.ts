import { type Executor, schema } from "@ta/db";
import { and, asc, eq, getTableColumns, isNull, lte } from "drizzle-orm";

const { mobilePayments, dailyClosePayments, paymentMethods, users } = schema;

export type MobilePaymentRecord = typeof mobilePayments.$inferSelect;
export type MobilePaymentInsert = typeof mobilePayments.$inferInsert;
export type MobilePaymentRow = MobilePaymentRecord & { registeredByName: string };

/** Code of the "Pago móvil" payment method (seed data, domain-model §9.10). */
export const MOBILE_PAYMENT_METHOD_CODE = "mobile_payment";

function selectPayments(db: Executor) {
  return db
    .select({ ...getTableColumns(mobilePayments), registeredByName: users.name })
    .from(mobilePayments)
    .innerJoin(users, eq(users.id, mobilePayments.registeredBy));
}

const ORDER = [asc(mobilePayments.operationDate), asc(mobilePayments.createdAt)] as const;

/** Payments not in a close yet, oldest first. */
export function findPendingPayments(db: Executor, storeId: string): Promise<MobilePaymentRow[]> {
  return selectPayments(db)
    .where(and(eq(mobilePayments.storeId, storeId), isNull(mobilePayments.dailyCloseId)))
    .orderBy(...ORDER);
}

/** Payments summed into a close, oldest first. */
export function findClosePayments(
  db: Executor,
  storeId: string,
  closeId: string,
): Promise<MobilePaymentRow[]> {
  return selectPayments(db)
    .where(and(eq(mobilePayments.storeId, storeId), eq(mobilePayments.dailyCloseId, closeId)))
    .orderBy(...ORDER);
}

export async function findPaymentById(
  db: Executor,
  storeId: string,
  id: string,
): Promise<MobilePaymentRow | undefined> {
  const [row] = await selectPayments(db)
    .where(and(eq(mobilePayments.storeId, storeId), eq(mobilePayments.id, id)))
    .limit(1);
  return row;
}

export async function insertPayment(
  db: Executor,
  values: MobilePaymentInsert,
): Promise<MobilePaymentRecord> {
  const [row] = await db.insert(mobilePayments).values(values).returning();
  if (!row) throw new Error("insert into mobile_payments returned no row");
  return row;
}

export async function updatePaymentById(
  db: Executor,
  id: string,
  values: Partial<MobilePaymentInsert>,
): Promise<MobilePaymentRecord> {
  const [row] = await db
    .update(mobilePayments)
    .set(values)
    .where(eq(mobilePayments.id, id))
    .returning();
  if (!row) throw new Error(`update of mobile payment ${id} returned no row`);
  return row;
}

export async function deletePaymentById(db: Executor, id: string): Promise<void> {
  await db.delete(mobilePayments).where(eq(mobilePayments.id, id));
}

/** Links the store's pending payments dated up to `upTo` to a close; returns them. */
export function attachPendingPayments(
  db: Executor,
  storeId: string,
  closeId: string,
  upTo: string,
  userId: string,
): Promise<MobilePaymentRecord[]> {
  return db
    .update(mobilePayments)
    .set({ dailyCloseId: closeId, updatedBy: userId })
    .where(
      and(
        eq(mobilePayments.storeId, storeId),
        isNull(mobilePayments.dailyCloseId),
        lte(mobilePayments.operationDate, upTo),
      ),
    )
    .returning();
}

/** Makes a close's payments pending again (the close is being deleted). Returns how many. */
export async function releaseClosePayments(
  db: Executor,
  closeId: string,
  userId: string,
): Promise<number> {
  const rows = await db
    .update(mobilePayments)
    .set({ dailyCloseId: null, updatedBy: userId })
    .where(eq(mobilePayments.dailyCloseId, closeId))
    .returning({ id: mobilePayments.id });
  return rows.length;
}

export async function findMobilePaymentMethodId(db: Executor): Promise<string | undefined> {
  const [row] = await db
    .select({ id: paymentMethods.id })
    .from(paymentMethods)
    .where(eq(paymentMethods.code, MOBILE_PAYMENT_METHOD_CODE))
    .limit(1);
  return row?.id;
}

/** Writes the close's "Pago móvil" amount, creating the row if the close had none. */
export async function upsertCloseMethodAmount(
  db: Executor,
  values: { dailyCloseId: string; paymentMethodId: string; amount: string; userId: string },
): Promise<void> {
  await db
    .insert(dailyClosePayments)
    .values({
      dailyCloseId: values.dailyCloseId,
      paymentMethodId: values.paymentMethodId,
      amount: values.amount,
      createdBy: values.userId,
      updatedBy: values.userId,
    })
    .onConflictDoUpdate({
      target: [dailyClosePayments.dailyCloseId, dailyClosePayments.paymentMethodId],
      set: { amount: values.amount, updatedBy: values.userId },
    });
}
