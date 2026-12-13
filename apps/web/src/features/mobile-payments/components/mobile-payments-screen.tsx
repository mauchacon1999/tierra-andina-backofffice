"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MobilePaymentsTable } from "@/features/mobile-payments/components/mobile-payments-table";
import { useMobilePaymentsScreen } from "@/features/mobile-payments/hooks/use-mobile-payments-screen";
import { formatBs } from "@/utils/format-number";

/** Pagos móviles registered during the day, waiting for the daily close. */
export function MobilePaymentsScreen(): React.JSX.Element {
  const t = useTranslations("mobilePayments");
  const s = useMobilePaymentsScreen();
  const { list } = s;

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
      <MobilePaymentsTable s={s} label={t("label")} empty={t("empty")} />
    </div>
  );
}
