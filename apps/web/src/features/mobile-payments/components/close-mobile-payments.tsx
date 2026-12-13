"use client";

import { useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { MobilePaymentsTable } from "@/features/mobile-payments/components/mobile-payments-table";
import { useMobilePaymentsScreen } from "@/features/mobile-payments/hooks/use-mobile-payments-screen";
import { formatBs } from "@/utils/format-number";

export type CloseMobilePaymentsProps = {
  closeId: string;
};

/**
 * The pagos móviles summed into a close (owner's close detail): correcting or deleting one
 * recalculates the close's "Pago móvil". Nothing shows for a close without registered ones.
 */
export function CloseMobilePayments({
  closeId,
}: CloseMobilePaymentsProps): React.JSX.Element | null {
  const t = useTranslations("mobilePayments.ofClose");
  const s = useMobilePaymentsScreen(closeId);
  if (!s.list.isLoading && s.list.payments.length === 0 && !s.list.error) return null;

  return (
    <Card className="space-y-3">
      <div>
        <h3 className="font-semibold">{t("title")}</h3>
        <p className="text-sm text-muted">
          {t("summary", { count: s.list.payments.length, total: formatBs(s.list.totalBs) })}
        </p>
      </div>
      <MobilePaymentsTable s={s} label={t("title")} empty={t("empty")} />
    </Card>
  );
}
