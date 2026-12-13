"use client";

import { useTranslations } from "next-intl";

import { DataTable } from "@/components/shared/data-table/data-table";
import { Alert } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { MobilePaymentForm } from "@/features/mobile-payments/components/mobile-payment-form";
import type { UseMobilePaymentsScreenResult } from "@/features/mobile-payments/hooks/use-mobile-payments-screen";
import { useErrorMessage } from "@/i18n/use-error-message";

export type MobilePaymentsTableProps = {
  s: UseMobilePaymentsScreenResult;
  label: string;
  empty: string;
};

/** Payments with "Corregir" and "Eliminar", and the dialog of the form (new or correcting). */
export function MobilePaymentsTable({
  s,
  label,
  empty,
}: MobilePaymentsTableProps): React.JSX.Element {
  const t = useTranslations("mobilePayments");
  const tc = useTranslations("common");
  const errorMessage = useErrorMessage();
  const { list, dialog } = s;

  return (
    <>
      {s.actionError && <Alert tone="error">{s.actionError}</Alert>}
      <DataTable
        label={label}
        data={list.isLoading ? undefined : list.payments}
        columns={s.columns}
        getRowId={(payment) => payment.id}
        rowName={(payment) => t("rowName", { reference: payment.reference })}
        rowActions={s.rowActions}
        sorting={{ mode: "client", initial: { id: "date", desc: false } }}
        isLoading={list.isLoading}
        error={
          list.error
            ? { message: errorMessage(list.error, t("loadFailed")), onRetry: list.retry }
            : undefined
        }
        empty={<p className="text-muted">{empty}</p>}
      />
      <Dialog
        isOpen={dialog.kind !== "closed"}
        onClose={s.closeDialog}
        title={dialog.kind === "edit" ? t("editTitle") : t("new")}
        closeLabel={tc("close")}
      >
        {dialog.kind !== "closed" && (
          <MobilePaymentForm
            key={dialog.kind === "edit" ? dialog.payment.id : "new"}
            {...(dialog.kind === "edit" ? { payment: dialog.payment } : {})}
            onDone={s.closeDialog}
          />
        )}
      </Dialog>
    </>
  );
}
