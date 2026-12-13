"use client";

import { useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/text-field";
import type { UseCloseFormResult } from "@/features/daily-closes/hooks/use-close-form";

export type ClosePaymentFieldsProps = {
  f: UseCloseFormResult;
};

/**
 * What came in per payment method, plus the card batch. "Pago móvil" is the sum of the
 * registered pagos móviles when there are any, and then it cannot be typed.
 */
export function ClosePaymentFields({ f }: ClosePaymentFieldsProps): React.JSX.Element {
  const t = useTranslations("dailyClose");
  const { errors } = f.form.formState;

  return (
    <Card className="space-y-4">
      <h2 className="font-semibold">{t("payments")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {f.methods.map((method, index) => {
          const isLocked = method.id === f.mobilePayments.lockedMethodId;
          return (
            <TextField
              key={method.id}
              label={method.name}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              readOnly={isLocked}
              hint={
                isLocked ? t("mobileFromRegistered", { count: f.mobilePayments.count }) : undefined
              }
              suffix={t(`currencies.${method.currency}`)}
              error={errors.payments?.[index]?.amount?.message}
              {...f.form.register(`payments.${index}.amount`)}
            />
          );
        })}
        <TextField
          label={t("cardBatch")}
          autoComplete="off"
          inputMode="numeric"
          hint={t("cardBatchHint")}
          error={errors.cardBatch?.message}
          {...f.form.register("cardBatch")}
        />
      </div>
    </Card>
  );
}
