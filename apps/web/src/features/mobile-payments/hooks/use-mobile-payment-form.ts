"use client";

import { normalizeDecimal, type MobilePaymentReading } from "@ta/core";
import {
  mobilePaymentInputSchema,
  type MobilePayment,
  type MobilePaymentFields,
  type MobilePaymentInput,
} from "@ta/validators";
import { useTranslations } from "next-intl";
import { useForm, type UseFormReturn } from "react-hook-form";

import { useSaveMobilePayment } from "@/features/mobile-payments/api/use-mobile-payments";
import { useFormError } from "@/hooks/use-form-error";
import { useZodResolver } from "@/i18n/use-zod-resolver";
import { todayBusinessDate } from "@/utils/format-date";

export type UseMobilePaymentFormResult = {
  form: UseFormReturn<MobilePaymentInput, unknown, MobilePaymentFields>;
  /** Puts what was read from a photo into the form; fields not read keep their value. */
  applyReading: (reading: MobilePaymentReading) => void;
  onSubmit: () => Promise<void>;
  isSubmitting: boolean;
  formError: string | undefined;
  isEdit: boolean;
  today: string;
};

function defaultsOf(payment: MobilePayment | undefined, today: string): MobilePaymentInput {
  return {
    operationDate: payment?.operationDate ?? today,
    amountBs: payment ? normalizeDecimal(payment.amountBs) : "",
    reference: payment?.reference ?? "",
    payerBankCode: payment?.payerBankCode ?? "",
    payerPhone: payment?.payerPhone ?? "",
    payerIdDocument: payment?.payerIdDocument ?? "",
  };
}

/**
 * A pago móvil: amount in Bs, reference, date and the payer's bank, phone and cédula.
 * `payment` corrects an existing one; otherwise a new one dated today. Server errors (a
 * repeated reference) land on their field.
 */
export function useMobilePaymentForm(
  payment: MobilePayment | undefined,
  onDone: (saved: MobilePayment) => void,
  now: Date = new Date(),
): UseMobilePaymentFormResult {
  const t = useTranslations("mobilePayments");
  const today = todayBusinessDate(now);
  const save = useSaveMobilePayment();
  const form = useForm<MobilePaymentInput, unknown, MobilePaymentFields>({
    resolver: useZodResolver(mobilePaymentInputSchema),
    defaultValues: defaultsOf(payment, today),
  });
  const showError = useFormError(form, t("saveFailed"));

  const applyReading = (reading: MobilePaymentReading) => {
    const read = {
      amountBs: reading.amountBs,
      reference: reading.reference,
      // A date after today is a misread: keep today.
      operationDate:
        reading.operationDate && reading.operationDate <= today ? reading.operationDate : null,
      payerBankCode: reading.payerBankCode,
      payerPhone: reading.payerPhone,
      payerIdDocument: reading.payerIdDocument,
    } as const;
    for (const [field, value] of Object.entries(read) as [keyof typeof read, string | null][]) {
      if (value !== null) form.setValue(field, value, { shouldDirty: true });
    }
    form.clearErrors();
  };

  const onSubmit = form.handleSubmit(async (input) => {
    try {
      const saved = await save.run({ id: payment?.id, input });
      form.reset(defaultsOf(undefined, today));
      onDone(saved);
    } catch (error) {
      showError(error);
    }
  });

  return {
    form,
    applyReading,
    onSubmit: () => onSubmit(),
    isSubmitting: save.isRunning || form.formState.isSubmitting,
    formError: form.formState.errors.root?.message,
    isEdit: payment !== undefined,
    today,
  };
}
