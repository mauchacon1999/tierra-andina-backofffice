"use client";

import { readMobilePaymentReceipt, type MobilePaymentReading } from "@ta/core";
import { useState } from "react";

import { recognizeReceiptText } from "@/features/mobile-payments/api/receipt-ocr";

export type ReceiptReaderState =
  | { status: "idle" }
  | { status: "reading"; progress: number }
  /** `isPartial` when some field could not be read (the form shows which to fill). */
  | { status: "read"; isPartial: boolean }
  | { status: "failed" };

export type UseReceiptReaderResult = {
  state: ReceiptReaderState;
  /** Reads the photo and hands the data to `onRead`; the photo is not kept. */
  read: (photo: File) => Promise<void>;
  reset: () => void;
};

const isComplete = (reading: MobilePaymentReading) =>
  reading.amountBs !== null && reading.reference !== null && reading.operationDate !== null;

/**
 * Reads a photo of the customer's receipt: OCR on the phone, then `readMobilePaymentReceipt`
 * (@ta/core) guesses each field. The manager reviews the form before saving.
 */
export function useReceiptReader(
  onRead: (reading: MobilePaymentReading) => void,
): UseReceiptReaderResult {
  const [state, setState] = useState<ReceiptReaderState>({ status: "idle" });

  const read = async (photo: File) => {
    setState({ status: "reading", progress: 0 });
    try {
      const text = await recognizeReceiptText(photo, (progress) =>
        setState({ status: "reading", progress }),
      );
      const reading = readMobilePaymentReceipt(text);
      onRead(reading);
      setState({ status: "read", isPartial: !isComplete(reading) });
    } catch {
      setState({ status: "failed" });
    }
  };

  return { state, read, reset: () => setState({ status: "idle" }) };
}
