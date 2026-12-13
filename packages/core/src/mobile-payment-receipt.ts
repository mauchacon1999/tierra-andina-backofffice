import Decimal from "decimal.js";

import { isBusinessDate } from "./business-date";
import {
  isValidIdDocument,
  isValidMobilePhone,
  normalizeIdDocument,
  normalizeMobilePhone,
  VE_BANKS,
  type BankCode,
} from "./mobile-payment";

/*
 * Reading a pago móvil a customer shows on their phone (docs/modules/mobile-payments.md). The
 * web runs OCR on the photo and passes the raw text here; the photo is never stored. OCR text is
 * noisy and every bank app lays out its receipt differently, so each field is a best guess
 * (`null` when unsure) that the manager confirms or corrects before saving.
 */

/** What could be read from a receipt. Every field is `null` when it was not found. */
export type MobilePaymentReading = {
  /** Bs, plain decimal string with "." ("1250.5"). */
  amountBs: string | null;
  /** Digits only, 4 to 20. */
  reference: string | null;
  /** YYYY-MM-DD. */
  operationDate: string | null;
  payerBankCode: BankCode | null;
  /** Normalized ("04141234567"). */
  payerPhone: string | null;
  /** Normalized ("V12345678"). */
  payerIdDocument: string | null;
};

const AMOUNT_LABEL = /\b(monto|importe|total|bs\.?|bs\.s\.?|ves)(?![a-z])/i;
// "1.250,50", "1250,50", "1,250.50", "1250.50", "1250": digits with optional separators.
const AMOUNT_VALUE = /(?<![\d.,])\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?(?![\d])/g;
const REFERENCE_LABEL =
  /\b(referencia|ref\.?|n(?:ro|ú|u)?m?(?:ero)?\.?\s*de\s*(?:operaci[oó]n|referencia|comprobante)|operaci[oó]n|comprobante|secuencia)\b/i;
const REFERENCE_VALUE = /(?<![\d])\d{4,20}(?![\d])/;
const NUMERIC_DATE = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b/;
const NUMERIC_DATES = new RegExp(NUMERIC_DATE.source, "g");
const DATE_LABEL = /\bfecha\b/i;
const TEXT_DATE =
  /\b(\d{1,2})\s*(?:de\s+)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(?:de\s+|del\s+)?(\d{4})\b/i;
const MONTHS: Record<string, number> = {
  ene: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  sep: 9,
  set: 9,
  oct: 10,
  nov: 11,
  dic: 12,
};
const PHONE_VALUE =
  /(?<![\d+])(?:\+?58[\s\-.]?)?\(?0?4(?:12|14|16|22|24|26)\)?(?:[\s\-.]?\d){7}(?!\d)/g;
const ID_DOCUMENT_VALUE = /\b[VEJGP][\s\-.]*\d{1,3}(?:[.\s]?\d{3}){1,2}(?:-\d)?\b/gi;
// The payer's side of the receipt; the shop's (destination) side is labeled differently.
const PAYER_LABEL = /\b(origen|emisor|ordenante|pagador|remitente|desde|de la cuenta)\b/i;
const PAYEE_LABEL = /\b(destino|beneficiario|receptor|destinatario|hacia)\b/i;

/** Names as the bank apps print them, longest first so "Banco Nacional de Crédito" wins. */
const BANK_ALIASES: readonly { code: BankCode; pattern: RegExp }[] = [
  { code: "0102", pattern: /banco\s+de\s+venezuela|\bbdv\b/i },
  { code: "0104", pattern: /venezolano\s+de\s+cr[eé]dito/i },
  { code: "0105", pattern: /mercantil/i },
  { code: "0108", pattern: /provincial|\bbbva\b/i },
  { code: "0114", pattern: /bancaribe/i },
  { code: "0115", pattern: /banco\s+exterior|\bexterior\b/i },
  { code: "0128", pattern: /caron[ií]/i },
  { code: "0134", pattern: /banesco/i },
  { code: "0137", pattern: /sofitasa/i },
  { code: "0138", pattern: /banco\s+plaza/i },
  { code: "0146", pattern: /bangente/i },
  { code: "0151", pattern: /fondo\s+com[uú]n|\bbfc\b/i },
  { code: "0156", pattern: /100\s*%\s*banco/i },
  { code: "0157", pattern: /del\s*sur/i },
  { code: "0163", pattern: /banco\s+del\s+tesoro|\btesoro\b/i },
  { code: "0166", pattern: /agr[ií]cola/i },
  { code: "0168", pattern: /bancrecer/i },
  { code: "0169", pattern: /\br4\b/i },
  { code: "0171", pattern: /banco\s+activo/i },
  { code: "0172", pattern: /bancamiga/i },
  { code: "0173", pattern: /internacional\s+de\s+desarrollo/i },
  { code: "0174", pattern: /banplus/i },
  { code: "0175", pattern: /digital\s+de\s+los\s+trabajadores|bicentenario/i },
  { code: "0177", pattern: /banfanb/i },
  { code: "0178", pattern: /\bn58\b/i },
  { code: "0191", pattern: /nacional\s+de\s+cr[eé]dito|\bbnc\b/i },
];
const BANK_CODE_VALUE = new RegExp(`\\b(${VE_BANKS.map((b) => b.code).join("|")})\\b`);

/**
 * A number as the receipt prints it, to a plain decimal string. The last "," or "." followed by
 * 1–2 digits is the decimal mark; every other separator groups thousands.
 * "1.250,50" → "1250.5", "1,250.50" → "1250.5", "1.250" → "1250", "35" → "35".
 * Returns `null` when it is not a number greater than 0.
 */
export function parseReceiptAmount(raw: string): string | null {
  const compact = raw.replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(compact)) return null;
  const decimalMark = /[.,](\d{1,2})$/.exec(compact);
  const integerPart = decimalMark ? compact.slice(0, decimalMark.index) : compact;
  const digits = integerPart.replace(/[.,]/g, "");
  const value = new Decimal(decimalMark ? `${digits}.${decimalMark[1]}` : digits);
  return value.gt(0) ? value.toFixed() : null;
}

const FIELD_LABELS: readonly RegExp[] = [
  AMOUNT_LABEL,
  REFERENCE_LABEL,
  DATE_LABEL,
  PAYER_LABEL,
  PAYEE_LABEL,
];

/**
 * The text right after the label on its line, then the next line (labels often sit above their
 * value) unless that line is another field's label.
 */
function afterLabel(lines: readonly string[], label: RegExp): string[] {
  const found: string[] = [];
  lines.forEach((line, index) => {
    const match = label.exec(line);
    if (!match) return;
    found.push(line.slice(match.index + match[0].length));
    const next = lines[index + 1];
    const isOtherField = FIELD_LABELS.some((other) => other !== label && other.test(next ?? ""));
    if (next !== undefined && !isOtherField) found.push(next);
  });
  return found;
}

function readAmount(lines: readonly string[]): string | null {
  for (const candidate of afterLabel(lines, AMOUNT_LABEL)) {
    // Skip dates and phones sharing the line: a date is not an amount.
    const cleaned = candidate.replace(NUMERIC_DATES, " ").replace(PHONE_VALUE, " ");
    for (const raw of cleaned.match(AMOUNT_VALUE) ?? []) {
      const amount = parseReceiptAmount(raw);
      if (amount) return amount;
    }
  }
  return null;
}

function readReference(lines: readonly string[]): string | null {
  for (const candidate of afterLabel(lines, REFERENCE_LABEL)) {
    // OCR often reads a "0" as "O" inside long numbers.
    const cleaned = candidate
      .replace(NUMERIC_DATES, " ")
      .replace(PHONE_VALUE, " ")
      .replace(/(?<=\d)[oO](?=\d)/g, "0");
    const match = REFERENCE_VALUE.exec(cleaned);
    if (match) return match[0];
  }
  return null;
}

function toIsoDate(day: number, month: number, year: number): string | null {
  const fullYear = year < 100 ? 2000 + year : year;
  const iso = `${String(fullYear).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isBusinessDate(iso) ? iso : null;
}

function readDate(text: string): string | null {
  const numeric = NUMERIC_DATE.exec(text);
  if (numeric) {
    // Venezuelan receipts are day first.
    const date = toIsoDate(Number(numeric[1]), Number(numeric[2]), Number(numeric[3]));
    if (date) return date;
  }
  const written = TEXT_DATE.exec(text);
  if (!written?.[2]) return null;
  const month = MONTHS[written[2].toLowerCase().slice(0, 3)];
  return month ? toIsoDate(Number(written[1]), month, Number(written[3])) : null;
}

/** Banks named on a line: the code if printed, otherwise the names it mentions. */
function banksIn(line: string): BankCode[] {
  const code = BANK_CODE_VALUE.exec(line);
  if (code?.[1]) return [code[1] as BankCode];
  return BANK_ALIASES.filter((b) => b.pattern.test(line)).map((b) => b.code);
}

type Side = "payer" | "payee" | "unknown";

/** Which side of the payment each line belongs to: a label opens a side until the other one. */
function sidesOf(lines: readonly string[]): Side[] {
  let side: Side = "unknown";
  return lines.map((line) => {
    if (PAYEE_LABEL.test(line)) side = "payee";
    else if (PAYER_LABEL.test(line)) side = "payer";
    return side;
  });
}

/**
 * The payer's value: the first one on the payer's side of the receipt; with no side labeled,
 * only a value that is the sole distinct one outside the destination's side, since the receipt
 * also shows the shop's own bank, phone and RIF.
 */
function pickPayerValue<T extends string>(
  lines: readonly string[],
  sides: readonly Side[],
  read: (line: string) => T[],
): T | null {
  const onSide = (side: Side) => lines.flatMap((line, i) => (sides[i] === side ? read(line) : []));
  const [payer] = onSide("payer");
  if (payer) return payer;
  const unlabeled = new Set(onSide("unknown"));
  if (unlabeled.size !== 1) return null;
  const [only] = unlabeled;
  return only ?? null;
}

function phonesIn(line: string): string[] {
  return (
    (line.match(PHONE_VALUE) ?? [])
      .map(normalizeMobilePhone)
      // "+58 414…" and "4141234567" lose or never had the leading 0.
      .map((phone) => (/^4\d{9}$/.test(phone) ? `0${phone}` : phone))
      .filter(isValidMobilePhone)
  );
}

function idDocumentsIn(line: string): string[] {
  return (line.match(ID_DOCUMENT_VALUE) ?? []).map(normalizeIdDocument).filter(isValidIdDocument);
}

/**
 * Best guess of a pago móvil's data from the OCR text of a receipt photo. Labels are matched
 * in Spanish ("Monto", "Referencia", "Banco origen"…), with the value on the same line or the
 * next one. Amount and reference are read only next to their labels; the date is the first
 * valid day-first date. Bank, phone and cédula come from the payer's side (from a label such as
 * "Banco origen" or "Desde" until one such as "Destino" or "Hacia"); with no side labeled, only
 * a value that appears alone is taken, since the receipt also shows the shop's own data.
 * Never throws: whatever was not found is `null`.
 */
export function readMobilePaymentReceipt(text: string): MobilePaymentReading {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0);
  const sides = sidesOf(lines);
  return {
    amountBs: readAmount(lines),
    reference: readReference(lines),
    operationDate: readDate(lines.join("\n")),
    payerBankCode: pickPayerValue(lines, sides, banksIn),
    payerPhone: pickPayerValue(lines, sides, phonesIn),
    payerIdDocument: pickPayerValue(lines, sides, idDocumentsIn),
  };
}
