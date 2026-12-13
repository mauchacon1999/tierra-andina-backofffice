import {
  mobilePaymentListSchema,
  mobilePaymentSchema,
  type MobilePayment,
  type MobilePaymentFields,
  type MobilePaymentList,
} from "@ta/validators";

import { api } from "@/lib/api";

/** Payments not in a close yet, or those summed into `closeId`. */
export function listMobilePayments(closeId?: string): Promise<MobilePaymentList> {
  const query = closeId ? `?closeId=${encodeURIComponent(closeId)}` : "";
  return api.get(`/api/v1/mobile-payments${query}`, { schema: mobilePaymentListSchema });
}

export function createMobilePayment(input: MobilePaymentFields): Promise<MobilePayment> {
  return api.post("/api/v1/mobile-payments", input, { schema: mobilePaymentSchema });
}

export function updateMobilePayment(
  id: string,
  input: MobilePaymentFields,
): Promise<MobilePayment> {
  return api.put(`/api/v1/mobile-payments/${id}`, input, { schema: mobilePaymentSchema });
}

export function deleteMobilePayment(id: string): Promise<void> {
  return api.delete(`/api/v1/mobile-payments/${id}`);
}
