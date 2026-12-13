"use client";

import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { UseReceiptReaderResult } from "@/features/mobile-payments/hooks/use-receipt-reader";

export type ReceiptPhotoButtonProps = {
  reader: UseReceiptReaderResult;
};

/**
 * "Tomar foto del pago": opens the phone's camera (or the gallery) and reads the photo. The
 * file input is hidden; the button opens it. Shows how the reading went.
 */
export function ReceiptPhotoButton({ reader }: ReceiptPhotoButtonProps): React.JSX.Element {
  const t = useTranslations("mobilePayments.photo");
  const input = useRef<HTMLInputElement>(null);
  const { state } = reader;

  return (
    <div className="space-y-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-label={t("input")}
        onChange={(event) => {
          const photo = event.target.files?.[0];
          // Cleared so the same photo can be chosen again after a failed reading.
          event.target.value = "";
          if (photo) void reader.read(photo);
        }}
      />
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        disabled={state.status === "reading"}
        onClick={() => input.current?.click()}
      >
        <Camera aria-hidden className="size-5" />
        {state.status === "idle" ? t("take") : t("again")}
      </Button>
      {state.status === "reading" && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="size-4" />
          {t("reading", { progress: Math.round(state.progress * 100) })}
        </p>
      )}
      {state.status === "read" && (
        <Alert tone={state.isPartial ? "warning" : "success"}>
          {state.isPartial ? t("partial") : t("review")}
        </Alert>
      )}
      {state.status === "failed" && <Alert tone="error">{t("failed")}</Alert>}
    </div>
  );
}
