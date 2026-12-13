import { toBusinessDate } from "@ta/core";
import { mobilePaymentInputSchema, mobilePaymentListQuerySchema } from "@ta/validators";
import { Hono } from "hono";
import { z } from "zod";

import type { AppEnv } from "@/lib/types";
import { validate } from "@/lib/validate";
import { getActor, getMembership, requireRole } from "@/middleware/auth";

import { toMobilePaymentDto, toMobilePaymentListDto } from "./mobile-payments.mapper";
import {
  createMobilePayment,
  deleteMobilePayment,
  listMobilePayments,
  updateMobilePayment,
} from "./mobile-payments.service";

const idParam = z.object({ id: z.uuid({ error: "Identificador inválido" }) });

/**
 * /api/v1/mobile-payments — pagos móviles received from customers, registered during the day
 * by the manager (or the owner) and summed into the next daily close.
 */
export function mobilePaymentsRoutes(): Hono<AppEnv> {
  const staff = requireRole("owner", "manager");
  return new Hono<AppEnv>()
    .get("/", staff, validate("query", mobilePaymentListQuerySchema), async (c) => {
      const rows = await listMobilePayments(
        c.get("db"),
        getMembership(c).storeId,
        c.req.valid("query"),
      );
      return c.json(toMobilePaymentListDto(rows));
    })
    .post("/", staff, validate("json", mobilePaymentInputSchema), async (c) => {
      const payment = await createMobilePayment(
        c.get("db"),
        getActor(c),
        c.req.valid("json"),
        toBusinessDate(new Date()),
      );
      return c.json(toMobilePaymentDto(payment), 201);
    })
    .put(
      "/:id",
      staff,
      validate("param", idParam),
      validate("json", mobilePaymentInputSchema),
      async (c) => {
        const payment = await updateMobilePayment(
          c.get("db"),
          { ...getActor(c), role: getMembership(c).role },
          c.req.valid("param").id,
          c.req.valid("json"),
          toBusinessDate(new Date()),
        );
        return c.json(toMobilePaymentDto(payment));
      },
    )
    .delete("/:id", staff, validate("param", idParam), async (c) => {
      await deleteMobilePayment(
        c.get("db"),
        { ...getActor(c), role: getMembership(c).role },
        c.req.valid("param").id,
      );
      return c.body(null, 204);
    });
}
