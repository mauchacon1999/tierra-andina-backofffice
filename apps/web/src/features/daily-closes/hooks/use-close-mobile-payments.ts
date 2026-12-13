"use client";

import { mobilePaymentsForClose } from "@ta/core";

import { useMobilePayments } from "@/features/mobile-payments/api/use-mobile-payments";

export type CloseMobilePayments = {
  /** Registered pagos móviles in the close (or that the close will take). */
  count: number;
  /** Their sum in Bs: the close's "Pago móvil" amount when `count` > 0. */
  totalBs: string;
  isLoading: boolean;
};

/**
 * The pagos móviles behind a close's "Pago móvil" amount: for a new close, the pending ones it
 * will take (dated up to its day); for an existing one, those it took.
 */
export function useCloseMobilePayments(
  target: { closeId: string } | { businessDate: string },
): CloseMobilePayments {
  const list = useMobilePayments("closeId" in target ? target.closeId : undefined);
  if ("closeId" in target) {
    return { count: list.payments.length, totalBs: list.totalBs, isLoading: list.isLoading };
  }
  const taken = mobilePaymentsForClose(list.payments, target.businessDate);
  return { count: taken.payments.length, totalBs: taken.totalBs, isLoading: list.isLoading };
}
