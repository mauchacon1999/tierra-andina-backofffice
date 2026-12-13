"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { DataTable } from "@/components/shared/data-table/data-table";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { MobilePaymentForm } from "@/features/mobile-payments/components/mobile-payment-form";
import { useMobilePaymentsScreen } from "@/features/mobile-payments/hooks/use-mobile-payments-screen";
import { useErrorMessage } from "@/i18n/use-error-message";
import { formatBs } from "@/utils/format-number";

/** Pagos móviles registered during the day, waiting for the daily close. */
export function MobilePaymentsScreen(): React.JSX.Element {
  const t = useTranslations("mobilePayments");
  const tc = useTranslations("common");
  const errorMessage = useErrorMessage();
  const s = useMobilePaymentsScreen();
  const { list, dialog } = s;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Card className="flex-1 py-3">
          <p className="text-sm text-muted">{t("pendingCount", { count: list.payments.length })}</p>
          <p className="text-2xl font-bold" aria-label={t("totalLabel")}>
            {formatBs(list.totalBs)}
          </p>
        </Card>
        <Button onClick={s.openNew} className="w-full sm:w-auto">
          <Plus aria-hidden className="size-5" />
          {t("new")}
        </Button>
      </div>
      {s.actionError && <Alert tone="error">{s.actionError}</Alert>}
      <DataTable
        label={t("label")}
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
        empty={<p className="text-muted">{t("empty")}</p>}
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
    </div>
  );
}
