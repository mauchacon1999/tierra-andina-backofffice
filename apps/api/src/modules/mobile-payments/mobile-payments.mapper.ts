import { bankName } from "@ta/core";
import type { MobilePayment, MobilePaymentList } from "@ta/validators";

import { totalBs, type MobilePaymentRow } from "./mobile-payments.service";

export function toMobilePaymentDto(row: MobilePaymentRow): MobilePayment {
  return {
    id: row.id,
    operationDate: row.operationDate,
    amountBs: row.amountBs,
    reference: row.reference,
    payerBankCode: row.payerBankCode,
    payerBankName: row.payerBankCode ? bankName(row.payerBankCode) : null,
    payerPhone: row.payerPhone,
    payerIdDocument: row.payerIdDocument,
    dailyCloseId: row.dailyCloseId,
    registeredByName: row.registeredByName,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toMobilePaymentListDto(rows: readonly MobilePaymentRow[]): MobilePaymentList {
  return { data: rows.map(toMobilePaymentDto), totalBs: totalBs(rows) };
}
