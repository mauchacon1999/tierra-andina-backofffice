"use client";

import type { Worker } from "tesseract.js";

/*
 * OCR of a receipt photo, in the browser (docs/modules/mobile-payments.md): the photo never
 * leaves the phone. tesseract.js downloads its engine and the Spanish model the first time and
 * keeps them cached; the worker stays alive between photos so the next one reads faster.
 */

type ProgressListener = (fraction: number) => void;

let workerPromise: Promise<Worker> | null = null;
let onProgress: ProgressListener | null = null;

function getWorker(): Promise<Worker> {
  workerPromise ??= import("tesseract.js")
    .then(({ createWorker }) =>
      createWorker("spa", undefined, {
        logger: (message) => {
          if (message.status === "recognizing text") onProgress?.(message.progress);
        },
      }),
    )
    .catch((error: unknown) => {
      // A failed download (no signal) must not stick: the next photo tries again.
      workerPromise = null;
      throw error;
    });
  return workerPromise;
}

/** The text of a photo. `listener` gets the progress (0 to 1) while it is read. */
export async function recognizeReceiptText(
  image: File,
  listener: ProgressListener,
): Promise<string> {
  const worker = await getWorker();
  onProgress = listener;
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    onProgress = null;
  }
}
