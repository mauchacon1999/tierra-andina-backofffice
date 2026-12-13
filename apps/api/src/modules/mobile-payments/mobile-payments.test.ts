import { beforeAll, describe, expect, test } from "bun:test";

import { toBusinessDate } from "@ta/core";
import {
  dailyCloseSchema,
  mobilePaymentListSchema,
  mobilePaymentSchema,
  paymentMethodListSchema,
  type PaymentMethod,
} from "@ta/validators";

import { call, errorOf, signInOwnStore, type Json, type RoleSession } from "@/testing/http";

// Each test that involves a close gets its own store: a close takes every pending payment of
// its store, so stores keep tests apart.

const NOW = new Date();
const TODAY = toBusinessDate(NOW);
const dayOffset = (days: number) =>
  toBusinessDate(new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000));
const YESTERDAY = dayOffset(-1);

let methods: Record<string, PaymentMethod>;
let referenceCounter = 0;

/** A fresh reference per payment (references are unique per store). */
const nextReference = () => {
  referenceCounter += 1;
  return `0045${String(referenceCounter).padStart(8, "0")}`;
};

const payment = (extra: Json = {}): Json => ({
  operationDate: TODAY,
  amountBs: "1250.50",
  reference: nextReference(),
  payerBankCode: "0134",
  payerPhone: "0414-123.45.67",
  payerIdDocument: "V-12.345.678",
  ...extra,
});

const register = async (s: RoleSession, cookie: string, extra: Json = {}) => {
  const res = await call(s.app, "POST", "/mobile-payments", cookie, payment(extra));
  expect(res.status).toBe(201);
  return mobilePaymentSchema.parse(res.body);
};

const pending = async (s: RoleSession) =>
  mobilePaymentListSchema.parse((await call(s.app, "GET", "/mobile-payments", s.owner)).body);

const ofClose = async (s: RoleSession, closeId: string) =>
  mobilePaymentListSchema.parse(
    (await call(s.app, "GET", `/mobile-payments?closeId=${closeId}`, s.owner)).body,
  );

/** A close with "Pago móvil" typed as 999 (ignored when payments were registered). */
const closeBody = (businessDate: string): Json => ({
  businessDate,
  cashDestination: "kept",
  payments: [
    { paymentMethodId: methods.card_terminal!.id, amount: "100" },
    { paymentMethodId: methods.mobile_payment!.id, amount: "999" },
  ],
});

const submitClose = async (s: RoleSession, cookie: string, businessDate: string) => {
  const res = await call(s.app, "POST", "/daily-closes", cookie, closeBody(businessDate));
  expect(res.status).toBe(201);
  return dailyCloseSchema.parse(res.body);
};

const mobileAmount = async (s: RoleSession, businessDate: string) => {
  const res = await call(s.app, "GET", `/daily-closes/${businessDate}`, s.owner);
  const close = dailyCloseSchema.parse(res.body);
  return close.payments.find((p) => p.code === "mobile_payment")?.amount;
};

beforeAll(async () => {
  const s = await signInOwnStore();
  const res = await call(s.app, "GET", "/payment-methods", s.owner);
  methods = Object.fromEntries(
    paymentMethodListSchema.parse(res.body).data.map((m) => [m.code, m]),
  );
});

describe("POST /api/v1/mobile-payments", () => {
  let s: RoleSession;
  beforeAll(async () => {
    s = await signInOwnStore();
  });

  test("the manager registers a payment: pending, phone and cédula normalized", async () => {
    const created = await register(s, s.manager, { reference: "0045 1234 9999" });
    expect(created).toMatchObject({
      operationDate: TODAY,
      amountBs: "1250.5000",
      reference: "004512349999",
      payerBankCode: "0134",
      payerBankName: "Banesco",
      payerPhone: "04141234567",
      payerIdDocument: "V12345678",
      dailyCloseId: null,
    });
    expect(created.registeredByName.length).toBeGreaterThan(0);
  });

  test("bank, phone and cédula are optional", async () => {
    const created = await register(s, s.manager, {
      payerBankCode: "",
      payerPhone: undefined,
      payerIdDocument: null,
    });
    expect(created).toMatchObject({ payerBankCode: null, payerBankName: null, payerPhone: null });
  });

  test("rejects a reference already registered in the store", async () => {
    const first = await register(s, s.manager);
    const res = await call(
      s.app,
      "POST",
      "/mobile-payments",
      s.owner,
      payment({ reference: first.reference, amountBs: "10" }),
    );
    expect(res.status).toBe(409);
    expect(errorOf(res.body)).toMatchObject({
      code: "MOBILE_PAYMENT_DUPLICATE",
      details: { fieldErrors: { reference: [expect.any(String)] } },
    });
  });

  test("the same reference in another store is a different payment", async () => {
    const other = await signInOwnStore();
    const reference = nextReference();
    await register(s, s.manager, { reference });
    await register(other, other.manager, { reference });
  });

  test("rejects a payment dated after today", async () => {
    const res = await call(
      s.app,
      "POST",
      "/mobile-payments",
      s.manager,
      payment({ operationDate: dayOffset(1) }),
    );
    expect(res.status).toBe(422);
    expect(errorOf(res.body).code).toBe("MOBILE_PAYMENT_FUTURE_DATE");
  });

  test("a payment from an earlier day can be registered late", async () => {
    expect((await register(s, s.manager, { operationDate: YESTERDAY })).operationDate).toBe(
      YESTERDAY,
    );
  });

  test("validation errors answer 400 in Spanish", async () => {
    const res = await call(
      s.app,
      "POST",
      "/mobile-payments",
      s.manager,
      payment({ reference: "12", amountBs: "0" }),
    );
    expect(res.status).toBe(400);
    expect(errorOf(res.body).code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(errorOf(res.body).details)).toContain(
      "La referencia debe tener entre 4 y 20 dígitos",
    );
  });

  test("receivers and anonymous users cannot register payments", async () => {
    expect((await call(s.app, "POST", "/mobile-payments", s.receiver, payment())).status).toBe(403);
    expect((await call(s.app, "POST", "/mobile-payments", null, payment())).status).toBe(401);
  });
});

describe("GET /api/v1/mobile-payments", () => {
  test("lists the store's pending payments, oldest first, with their total", async () => {
    const s = await signInOwnStore();
    const today = await register(s, s.manager, { amountBs: "100.25" });
    const older = await register(s, s.manager, { amountBs: "50", operationDate: YESTERDAY });

    const list = await pending(s);
    expect(list.data.map((p) => p.id)).toEqual([older.id, today.id]);
    expect(list.totalBs).toBe("150.2500");
    expect((await call(s.app, "GET", "/mobile-payments", s.receiver)).status).toBe(403);
  });
});

describe("PUT and DELETE /api/v1/mobile-payments/:id", () => {
  test("the manager corrects and deletes a pending payment", async () => {
    const s = await signInOwnStore();
    const created = await register(s, s.manager);

    const res = await call(
      s.app,
      "PUT",
      `/mobile-payments/${created.id}`,
      s.manager,
      payment({ reference: created.reference, amountBs: "300", payerBankCode: "0105" }),
    );
    expect(res.status).toBe(200);
    expect(mobilePaymentSchema.parse(res.body)).toMatchObject({
      amountBs: "300.0000",
      payerBankName: "Mercantil",
    });

    expect((await call(s.app, "DELETE", `/mobile-payments/${created.id}`, s.manager)).status).toBe(
      204,
    );
    expect((await pending(s)).data).toEqual([]);
  });

  test("correcting into another payment's reference is a duplicate", async () => {
    const s = await signInOwnStore();
    const first = await register(s, s.manager);
    const second = await register(s, s.manager);
    const res = await call(
      s.app,
      "PUT",
      `/mobile-payments/${second.id}`,
      s.manager,
      payment({ reference: first.reference }),
    );
    expect(res.status).toBe(409);
  });

  test("an unknown or another store's payment is not found", async () => {
    const s = await signInOwnStore();
    const other = await signInOwnStore();
    const theirs = await register(other, other.manager);
    for (const id of [theirs.id, "01a14314-2825-7000-a1d1-bdf734d05981"]) {
      const res = await call(s.app, "DELETE", `/mobile-payments/${id}`, s.owner);
      expect(res.status).toBe(404);
      expect(errorOf(res.body).code).toBe("MOBILE_PAYMENT_NOT_FOUND");
    }
  });
});

describe("mobile payments and the daily close", () => {
  test("the close takes the pending payments and its 'Pago móvil' is their sum", async () => {
    const s = await signInOwnStore();
    const late = await register(s, s.manager, { amountBs: "200", operationDate: YESTERDAY });
    const now = await register(s, s.manager, { amountBs: "1050.50" });

    const close = await submitClose(s, s.manager, TODAY);

    expect(close.payments.find((p) => p.code === "mobile_payment")?.amount).toBe("1250.5000");
    expect(close.payments.find((p) => p.code === "card_terminal")?.amount).toBe("100.0000");
    const taken = await ofClose(s, close.id);
    expect(taken.data.map((p) => p.id)).toEqual([late.id, now.id]);
    expect(taken.data.every((p) => p.dailyCloseId === close.id)).toBe(true);
    expect((await pending(s)).data).toEqual([]);
  });

  test("a payment registered after the close waits for the next one", async () => {
    const s = await signInOwnStore();
    await register(s, s.manager, { amountBs: "10" });
    await submitClose(s, s.manager, TODAY);

    const after = await register(s, s.manager, { amountBs: "20" });
    expect((await pending(s)).data.map((p) => p.id)).toEqual([after.id]);
    expect(await mobileAmount(s, TODAY)).toBe("10.0000");
  });

  test("an earlier day's close leaves later payments pending", async () => {
    const s = await signInOwnStore();
    const yesterday = await register(s, s.manager, { amountBs: "40", operationDate: YESTERDAY });
    const today = await register(s, s.manager, { amountBs: "60" });

    const close = await submitClose(s, s.owner, YESTERDAY);

    expect((await ofClose(s, close.id)).data.map((p) => p.id)).toEqual([yesterday.id]);
    expect((await pending(s)).data.map((p) => p.id)).toEqual([today.id]);
  });

  test("without registered payments the typed 'Pago móvil' amount stands", async () => {
    const s = await signInOwnStore();
    const close = await submitClose(s, s.manager, TODAY);
    expect(close.payments.find((p) => p.code === "mobile_payment")?.amount).toBe("999.0000");
  });

  test("once in a close, only the owner changes a payment and the close follows", async () => {
    const s = await signInOwnStore();
    const a = await register(s, s.manager, { amountBs: "100" });
    const b = await register(s, s.manager, { amountBs: "50" });
    await submitClose(s, s.manager, TODAY);

    const byManager = await call(
      s.app,
      "PUT",
      `/mobile-payments/${a.id}`,
      s.manager,
      payment({ reference: a.reference, amountBs: "1" }),
    );
    expect(byManager.status).toBe(403);
    expect(errorOf(byManager.body).code).toBe("MOBILE_PAYMENT_LOCKED");
    expect((await call(s.app, "DELETE", `/mobile-payments/${a.id}`, s.manager)).status).toBe(403);

    const byOwner = await call(
      s.app,
      "PUT",
      `/mobile-payments/${a.id}`,
      s.owner,
      payment({ reference: a.reference, amountBs: "120" }),
    );
    expect(byOwner.status).toBe(200);
    expect(await mobileAmount(s, TODAY)).toBe("170.0000");

    expect((await call(s.app, "DELETE", `/mobile-payments/${b.id}`, s.owner)).status).toBe(204);
    expect(await mobileAmount(s, TODAY)).toBe("120.0000");

    expect((await call(s.app, "DELETE", `/mobile-payments/${a.id}`, s.owner)).status).toBe(204);
    expect(await mobileAmount(s, TODAY)).toBe("0.0000");
  });

  test("the owner's correction of the close keeps the sum of its payments", async () => {
    const s = await signInOwnStore();
    await register(s, s.manager, { amountBs: "75" });
    const close = await submitClose(s, s.manager, TODAY);
    const { businessDate: _day, ...contents } = closeBody(TODAY);

    const res = await call(s.app, "PATCH", `/daily-closes/${close.id}`, s.owner, contents);

    expect(res.status).toBe(200);
    expect(await mobileAmount(s, TODAY)).toBe("75.0000");
  });

  test("deleting the close makes its payments pending again", async () => {
    const s = await signInOwnStore();
    const created = await register(s, s.manager, { amountBs: "75" });
    const close = await submitClose(s, s.manager, TODAY);

    expect((await call(s.app, "DELETE", `/daily-closes/${close.id}`, s.owner)).status).toBe(204);

    const list = await pending(s);
    expect(list.data.map((p) => [p.id, p.dailyCloseId])).toEqual([[created.id, null]]);
  });
});
