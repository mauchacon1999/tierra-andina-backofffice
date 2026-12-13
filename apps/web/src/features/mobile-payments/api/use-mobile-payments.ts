"use client";

import type { MobilePayment, MobilePaymentFields, MobilePaymentList } from "@ta/validators";
import useSWR, { useSWRConfig } from "swr";
import useSWRMutation from "swr/mutation";

import {
  createMobilePayment,
  deleteMobilePayment,
  listMobilePayments,
  updateMobilePayment,
} from "@/features/mobile-payments/api/mobile-payment-requests";
import type { ApiError } from "@/lib/api";
import { isDailyClosesKey, isMobilePaymentsKey, queryKeys } from "@/lib/query-keys";

const NO_PAYMENTS: MobilePayment[] = [];

export type UseMobilePaymentsResult = {
  payments: MobilePayment[];
  /** Sum of the listed payments in Bs ("0" while loading). */
  totalBs: string;
  isLoading: boolean;
  error: ApiError | undefined;
  retry: () => void;
};

/** The store's pending payments, or those summed into `closeId`. */
export function useMobilePayments(closeId?: string): UseMobilePaymentsResult {
  const { data, error, isLoading, mutate } = useSWR<MobilePaymentList, ApiError>(
    closeId ? queryKeys.mobilePayments.ofClose(closeId) : queryKeys.mobilePayments.pending,
    () => listMobilePayments(closeId),
  );
  return {
    payments: data?.data ?? NO_PAYMENTS,
    totalBs: data?.totalBs ?? "0",
    isLoading,
    error,
    retry: () => void mutate(),
  };
}

/** Payments and closes after a change (a payment in a close changes its "Pago móvil"). */
function useRefresh(): () => Promise<void> {
  const { mutate } = useSWRConfig();
  return async () => {
    await Promise.all([mutate(isMobilePaymentsKey), mutate(isDailyClosesKey)]);
  };
}

export type SaveMobilePaymentArg = { id?: string; input: MobilePaymentFields };

/** Registers a payment, or corrects `id`. */
export function useSaveMobilePayment(): {
  run: (arg: SaveMobilePaymentArg) => Promise<MobilePayment>;
  isRunning: boolean;
} {
  const refresh = useRefresh();
  const { trigger, isMutating } = useSWRMutation<
    MobilePayment,
    ApiError,
    readonly string[],
    SaveMobilePaymentArg
  >([...queryKeys.mobilePayments.all, "save"], (_key, { arg }) =>
    arg.id ? updateMobilePayment(arg.id, arg.input) : createMobilePayment(arg.input),
  );
  return {
    run: async (arg) => {
      const saved = await trigger(arg);
      await refresh();
      return saved;
    },
    isRunning: isMutating,
  };
}

export function useDeleteMobilePayment(): { run: (id: string) => Promise<void> } {
  const refresh = useRefresh();
  const { trigger } = useSWRMutation<void, ApiError, readonly string[], string>(
    [...queryKeys.mobilePayments.all, "delete"],
    (_key, { arg }) => deleteMobilePayment(arg),
  );
  return {
    run: async (id) => {
      await trigger(id);
      await refresh();
    },
  };
}
