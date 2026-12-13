"use client";

import { VE_BANKS } from "@ta/core";
import type { MobilePayment } from "@ta/validators";
import { useTranslations } from "next-intl";
import { Controller, useWatch } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ComboboxField } from "@/components/ui/combobox-field";
import { DateField } from "@/components/ui/date-field";
import { TextField } from "@/components/ui/text-field";
import { ReceiptPhotoButton } from "@/features/mobile-payments/components/receipt-photo-button";
import { useMobilePaymentForm } from "@/features/mobile-payments/hooks/use-mobile-payment-form";
import { useReceiptReader } from "@/features/mobile-payments/hooks/use-receipt-reader";

const BANK_OPTIONS = VE_BANKS.map((bank) => ({
  value: bank.code,
  label: `${bank.code} · ${bank.name}`,
}));

export type MobilePaymentFormProps = {
  /** Corrects this payment; a new one otherwise. */
  payment?: MobilePayment;
  onDone: (saved: MobilePayment) => void;
};

/** A pago móvil: read from a photo of the customer's phone, or typed. */
export function MobilePaymentForm({ payment, onDone }: MobilePaymentFormProps): React.JSX.Element {
  const t = useTranslations("mobilePayments.form");
  const f = useMobilePaymentForm(payment, onDone);
  const reader = useReceiptReader(f.applyReading);
  const { errors } = f.form.formState;
  const bankCode = useWatch({ control: f.form.control, name: "payerBankCode" });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void f.onSubmit();
      }}
    >
      {f.formError && <Alert tone="error">{f.formError}</Alert>}
      <ReceiptPhotoButton reader={reader} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t("amount")}
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          suffix="Bs"
          error={errors.amountBs?.message}
          {...f.form.register("amountBs")}
        />
        <TextField
          label={t("reference")}
          required
          inputMode="numeric"
          autoComplete="off"
          error={errors.reference?.message}
          {...f.form.register("reference")}
        />
        <Controller
          control={f.form.control}
          name="operationDate"
          render={({ field }) => (
            <DateField
              label={t("date")}
              required
              max={f.today}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.operationDate?.message}
            />
          )}
        />
        <ComboboxField
          label={t("bank")}
          placeholder={t("bankPlaceholder")}
          options={BANK_OPTIONS}
          value={bankCode ?? ""}
          onValueChange={(code) =>
            f.form.setValue("payerBankCode", code, {
              shouldDirty: true,
              shouldValidate: f.form.formState.isSubmitted,
            })
          }
          emptyText={t("bankEmpty")}
          openLabel={t("bankOpen")}
          {...(errors.payerBankCode?.message ? { error: errors.payerBankCode.message } : {})}
        />
        <TextField
          label={t("phone")}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          error={errors.payerPhone?.message}
          {...f.form.register("payerPhone")}
        />
        <TextField
          label={t("idDocument")}
          autoComplete="off"
          autoCapitalize="characters"
          error={errors.payerIdDocument?.message}
          {...f.form.register("payerIdDocument")}
        />
      </div>
      <Button
        type="submit"
        className="w-full"
        disabled={reader.state.status === "reading"}
        isLoading={f.isSubmitting}
        loadingText={t("saving")}
      >
        {f.isEdit ? t("saveEdit") : t("save")}
      </Button>
    </form>
  );
}
