import type { MobilePayment } from "@ta/validators";

/** A pago móvil paid from Banesco, pending (not in a close yet). */
export const BANESCO_PAYMENT: MobilePayment = {
  id: "0199f000-0000-7000-8000-0000000000c1",
  operationDate: "2026-12-12",
  amountBs: "1250.5000",
  reference: "004512345678",
  payerBankCode: "0134",
  payerBankName: "Banesco",
  payerPhone: "04141234567",
  payerIdDocument: "V12345678",
  dailyCloseId: null,
  registeredByName: "María",
  createdAt: "2026-12-12T14:00:00.000Z",
};

export const NO_MOBILE_PAYMENTS = { data: [], totalBs: "0.0000" };
