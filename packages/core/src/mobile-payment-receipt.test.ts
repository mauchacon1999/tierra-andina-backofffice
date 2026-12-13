import { describe, expect, test } from "bun:test";

import { parseReceiptAmount, readMobilePaymentReceipt } from "./mobile-payment-receipt";

// OCR text as tesseract returns it from photos of the customer's phone: one value per line or
// label and value on the same line, accents sometimes lost, separators kept.
const SAME_LINE_RECEIPT = `Pago Móvil
Operación exitosa
Fecha: 13/10/2026 10:35 AM
Monto: Bs. 1.250,50
Banco origen: Banesco
Teléfono origen: 0414-123.45.67
Cédula: V-12.345.678
Banco destino: Banco de Venezuela
Teléfono destino: 0412-765.43.21
Referencia: 004512345678`;

const STACKED_RECEIPT = `BDV
Transacción exitosa
Monto
Bs 350,00
Fecha
05/11/2026
Nro. de Referencia
123456789012
Desde
Banco Mercantil
0424 5551234
V 9.876.543
Hacia
Bancamiga
04125557788
J-40123456-7`;

const ONE_LINE_NOTICE =
  "Recibiste un Pago Movil de V12345678 por Bs. 2.000,00 desde 04161234567 Banesco el 13/10/26 Ref: 98765432";

describe("parseReceiptAmount", () => {
  test("reads the Venezuelan format: dots group thousands, comma marks decimals", () => {
    expect(parseReceiptAmount("1.250,50")).toBe("1250.5");
    expect(parseReceiptAmount("1.234.567,89")).toBe("1234567.89");
    expect(parseReceiptAmount("350,00")).toBe("350");
  });

  test("reads the US format and plain numbers too", () => {
    expect(parseReceiptAmount("1,250.50")).toBe("1250.5");
    expect(parseReceiptAmount("1250.5")).toBe("1250.5");
    expect(parseReceiptAmount("35")).toBe("35");
  });

  test("a separator followed by 3 digits groups thousands", () => {
    expect(parseReceiptAmount("1.250")).toBe("1250");
    expect(parseReceiptAmount("1,250")).toBe("1250");
  });

  test("ignores spaces OCR puts inside the number", () => {
    expect(parseReceiptAmount("1 250,50")).toBe("1250.5");
  });

  test("returns null for zero or text", () => {
    expect(parseReceiptAmount("0,00")).toBeNull();
    expect(parseReceiptAmount("abc")).toBeNull();
    expect(parseReceiptAmount("")).toBeNull();
  });
});

describe("readMobilePaymentReceipt", () => {
  test("reads a receipt with label and value on the same line", () => {
    expect(readMobilePaymentReceipt(SAME_LINE_RECEIPT)).toEqual({
      amountBs: "1250.5",
      reference: "004512345678",
      operationDate: "2026-10-13",
      payerBankCode: "0134",
      payerPhone: "04141234567",
      payerIdDocument: "V12345678",
    });
  });

  test("reads a receipt with each value under its label and the payer under 'Desde'", () => {
    expect(readMobilePaymentReceipt(STACKED_RECEIPT)).toEqual({
      amountBs: "350",
      reference: "123456789012",
      operationDate: "2026-11-05",
      payerBankCode: "0105",
      payerPhone: "04245551234",
      payerIdDocument: "V9876543",
    });
  });

  test("reads a one-line bank notice", () => {
    expect(readMobilePaymentReceipt(ONE_LINE_NOTICE)).toEqual({
      amountBs: "2000",
      reference: "98765432",
      operationDate: "2026-10-13",
      payerBankCode: "0134",
      payerPhone: "04161234567",
      payerIdDocument: "V12345678",
    });
  });

  test("never takes the shop's (destination) bank, phone or RIF as the payer's", () => {
    const reading = readMobilePaymentReceipt(`Monto: 10,00
Referencia: 5555
Banco destino: Bancamiga
Teléfono destino: 04125557788
RIF: J-40123456-7`);
    expect(reading.payerBankCode).toBeNull();
    expect(reading.payerPhone).toBeNull();
    expect(reading.payerIdDocument).toBeNull();
  });

  test("leaves the payer's data empty when two values appear and no side is labeled", () => {
    const reading = readMobilePaymentReceipt(`Monto: 10,00
Banesco
Mercantil
04141234567
04241234567`);
    expect(reading.payerBankCode).toBeNull();
    expect(reading.payerPhone).toBeNull();
  });

  test("takes the only bank and phone when no side is labeled", () => {
    const reading = readMobilePaymentReceipt(`Pago enviado
Banco Provincial
0414.123.45.67`);
    expect(reading.payerBankCode).toBe("0108");
    expect(reading.payerPhone).toBe("04141234567");
  });

  test("prefers a printed bank code over names", () => {
    const reading = readMobilePaymentReceipt("Banco origen: 0191 - BNC Banco Nacional de Crédito");
    expect(reading.payerBankCode).toBe("0191");
  });

  test("reads a phone written with the country code", () => {
    expect(readMobilePaymentReceipt("Teléfono origen: +58 414 1234567").payerPhone).toBe(
      "04141234567",
    );
  });

  test("skips a zero total and keeps looking for the amount", () => {
    const reading = readMobilePaymentReceipt(`Comisión total: 0,00
Monto: 15,00`);
    expect(reading.amountBs).toBe("15");
  });

  test("does not take the date or the phone as the amount", () => {
    expect(readMobilePaymentReceipt("Bs 13/10/2026 04141234567 42,10").amountBs).toBe("42.1");
  });

  test("does not take the date as the reference", () => {
    const reading = readMobilePaymentReceipt(`Fecha de operación: 13/10/2026
Referencia: 00112233`);
    expect(reading.reference).toBe("00112233");
  });

  test("reads an O the OCR confused with a zero inside the reference", () => {
    expect(readMobilePaymentReceipt("Referencia: 0045O1234").reference).toBe("004501234");
  });

  test("reads a written date", () => {
    expect(readMobilePaymentReceipt("Fecha: 7 de dic. de 2026").operationDate).toBe("2026-12-07");
    expect(readMobilePaymentReceipt("Fecha: 13 octubre 2026").operationDate).toBe("2026-10-13");
  });

  test("ignores a date that does not exist", () => {
    expect(readMobilePaymentReceipt("Fecha: 31/02/2026").operationDate).toBeNull();
  });

  test("returns every field null when nothing can be read", () => {
    expect(readMobilePaymentReceipt("foto borrosa\n\n")).toEqual({
      amountBs: null,
      reference: null,
      operationDate: null,
      payerBankCode: null,
      payerPhone: null,
      payerIdDocument: null,
    });
  });
});
