"use client";

import type { MobilePayment } from "@ta/validators";
import { Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import type { DataColumn, RowAction } from "@/components/shared/data-table/types";
import {
  useDeleteMobilePayment,
  useMobilePayments,
  type UseMobilePaymentsResult,
} from "@/features/mobile-payments/api/use-mobile-payments";
import { useErrorMessage } from "@/i18n/use-error-message";
import { formatBusinessDate } from "@/utils/format-date";
import { formatBs } from "@/utils/format-number";

/** The form dialog: closed, a new payment, or correcting one. */
export type PaymentDialog =
  { kind: "closed" } | { kind: "new" } | { kind: "edit"; payment: MobilePayment };

export type UseMobilePaymentsScreenResult = {
  list: UseMobilePaymentsResult;
  columns: DataColumn<MobilePayment>[];
  rowActions: (payment: MobilePayment) => RowAction[];
  dialog: PaymentDialog;
  openNew: () => void;
  closeDialog: () => void;
  /** A failed delete, shown above the list. */
  actionError: string | undefined;
};

/**
 * A list of pagos móviles with its row actions (correct, delete) and the form dialog: the
 * pending ones ("Registrar pago" too), or those of `closeId` (the owner's close detail).
 */
export function useMobilePaymentsScreen(closeId?: string): UseMobilePaymentsScreenResult {
  const t = useTranslations("mobilePayments");
  const errorMessage = useErrorMessage();
  const list = useMobilePayments(closeId);
  const remove = useDeleteMobilePayment();
  const [dialog, setDialog] = useState<PaymentDialog>({ kind: "closed" });
  const [actionError, setActionError] = useState<string>();

  const columns = useMemo(
    (): DataColumn<MobilePayment>[] => [
      {
        id: "amount",
        header: t("columns.amount"),
        cell: (payment) => <span className="font-semibold">{formatBs(payment.amountBs)}</span>,
        sortValue: (payment) => payment.amountBs,
        sortAs: "decimal",
        align: "end",
        isPrimary: true,
      },
      {
        id: "reference",
        header: t("columns.reference"),
        cell: (payment) => <span className="font-mono">{payment.reference}</span>,
        sortValue: (payment) => payment.reference,
      },
      {
        id: "date",
        header: t("columns.date"),
        cell: (payment) => formatBusinessDate(payment.operationDate),
        sortValue: (payment) => payment.operationDate,
      },
      {
        id: "bank",
        header: t("columns.bank"),
        cell: (payment) => payment.payerBankName ?? "—",
      },
      {
        id: "payer",
        header: t("columns.payer"),
        cell: (payment) =>
          [payment.payerPhone, payment.payerIdDocument].filter(Boolean).join(" · ") || "—",
      },
      {
        id: "registeredBy",
        header: t("columns.registeredBy"),
        cell: (payment) => payment.registeredByName,
      },
    ],
    [t],
  );

  const rowActions = (payment: MobilePayment): RowAction[] => [
    {
      id: "edit",
      label: t("edit"),
      icon: Pencil,
      onSelect: () => setDialog({ kind: "edit", payment }),
    },
    {
      id: "delete",
      label: t("delete"),
      icon: Trash2,
      tone: "danger",
      confirm: { question: t("deleteQuestion"), confirmLabel: t("delete") },
      onSelect: async () => {
        setActionError(undefined);
        try {
          await remove.run(payment.id);
        } catch (error) {
          setActionError(errorMessage(error, t("deleteFailed")));
        }
      },
    },
  ];

  return {
    list,
    columns,
    rowActions,
    dialog,
    openNew: () => setDialog({ kind: "new" }),
    closeDialog: () => setDialog({ kind: "closed" }),
    actionError,
  };
}
