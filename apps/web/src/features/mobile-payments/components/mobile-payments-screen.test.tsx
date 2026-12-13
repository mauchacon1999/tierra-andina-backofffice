import type { MobilePayment } from "@ta/validators";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createMobilePayment,
  deleteMobilePayment,
  listMobilePayments,
  updateMobilePayment,
} from "@/features/mobile-payments/api/mobile-payment-requests";
import { recognizeReceiptText } from "@/features/mobile-payments/api/receipt-ocr";
import { MobilePaymentsScreen } from "@/features/mobile-payments/components/mobile-payments-screen";
import { ApiError } from "@/lib/api";
import { setDesktop } from "@/testing/media";
import { SwrTestWrapper } from "@/testing/swr-wrapper";
import { todayBusinessDate } from "@/utils/format-date";

vi.mock("@/features/mobile-payments/api/mobile-payment-requests", () => ({
  listMobilePayments: vi.fn(),
  createMobilePayment: vi.fn(),
  updateMobilePayment: vi.fn(),
  deleteMobilePayment: vi.fn(),
}));
vi.mock("@/features/mobile-payments/api/receipt-ocr", () => ({ recognizeReceiptText: vi.fn() }));

const TODAY = todayBusinessDate();

const BANESCO_PAYMENT: MobilePayment = {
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

// What the OCR returns from a photo of the customer's phone.
const RECEIPT_TEXT = `Pago Móvil
Fecha: 12/12/2026 10:35 AM
Monto: Bs. 350,00
Banco origen: Mercantil
Teléfono origen: 0424-555.12.34
Referencia: 987654321`;

const openNewPayment = () => {
  fireEvent.click(screen.getByRole("button", { name: "Registrar pago" }));
  return within(screen.getByRole("dialog", { name: "Registrar pago" }));
};

const takePhoto = (dialog: ReturnType<typeof within>) => {
  const photo = new File(["fake"], "pago.jpg", { type: "image/jpeg" });
  fireEvent.change(dialog.getByLabelText("Foto del pago móvil"), { target: { files: [photo] } });
};

describe("MobilePaymentsScreen", () => {
  beforeEach(() => {
    vi.mocked(listMobilePayments).mockResolvedValue({
      data: [BANESCO_PAYMENT],
      totalBs: "1250.5000",
    });
    vi.mocked(createMobilePayment).mockReset();
    vi.mocked(updateMobilePayment).mockReset();
    vi.mocked(deleteMobilePayment).mockReset();
    vi.mocked(recognizeReceiptText).mockReset();
  });

  it("lists the payments waiting for the close with their count and total", async () => {
    setDesktop(true);
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });

    const table = await screen.findByRole("table", { name: "Pagos móviles por cerrar" });
    const [, row] = within(table).getAllByRole("row");
    expect(within(row!).getByText("004512345678")).toBeDefined();
    expect(within(row!).getByText("Banesco")).toBeDefined();
    expect(within(row!).getByText("04141234567 · V12345678")).toBeDefined();
    expect(screen.getByText("1 pago por cerrar")).toBeDefined();
    expect(screen.getByLabelText("Total por cerrar").textContent).toContain("1.250,50");
  });

  it("registers a payment typed by hand, dated today, without the optional data", async () => {
    vi.mocked(createMobilePayment).mockResolvedValue(BANESCO_PAYMENT);
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByText("1 pago por cerrar");

    const dialog = openNewPayment();
    fireEvent.change(dialog.getByLabelText(/^Monto/), { target: { value: "35.5" } });
    fireEvent.change(dialog.getByLabelText(/^Referencia/), { target: { value: "0045 1234" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar pago" }));

    await waitFor(() =>
      expect(createMobilePayment).toHaveBeenCalledWith({
        operationDate: TODAY,
        amountBs: "35.5",
        reference: "00451234",
        payerBankCode: null,
        payerPhone: null,
        payerIdDocument: null,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Registrar pago" })).toBeNull(),
    );
  });

  it("fills the form from a photo of the receipt; the manager reviews and saves", async () => {
    vi.mocked(recognizeReceiptText).mockResolvedValue(RECEIPT_TEXT);
    vi.mocked(createMobilePayment).mockResolvedValue(BANESCO_PAYMENT);
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByText("1 pago por cerrar");

    const dialog = openNewPayment();
    takePhoto(dialog);

    expect(
      await dialog.findByText("Listo. Revisa los datos leídos antes de guardar."),
    ).toBeDefined();
    expect((dialog.getByLabelText(/^Monto/) as HTMLInputElement).value).toBe("350");
    expect((dialog.getByLabelText(/^Referencia/) as HTMLInputElement).value).toBe("987654321");
    fireEvent.click(dialog.getByRole("button", { name: "Guardar pago" }));

    await waitFor(() =>
      expect(createMobilePayment).toHaveBeenCalledWith({
        operationDate: "2026-12-12",
        amountBs: "350",
        reference: "987654321",
        payerBankCode: "0105",
        payerPhone: "04245551234",
        payerIdDocument: null,
      }),
    );
  });

  it("says what to fill when the photo could not be read completely", async () => {
    vi.mocked(recognizeReceiptText).mockResolvedValue("Monto: Bs 20,00");
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByText("1 pago por cerrar");

    const dialog = openNewPayment();
    takePhoto(dialog);

    expect(
      await dialog.findByText(
        "No se pudo leer todo. Completa los campos vacíos y revisa los demás.",
      ),
    ).toBeDefined();
    expect((dialog.getByLabelText(/^Monto/) as HTMLInputElement).value).toBe("20");
    expect((dialog.getByLabelText(/^Referencia/) as HTMLInputElement).value).toBe("");
  });

  it("offers typing the data when the photo cannot be read", async () => {
    vi.mocked(recognizeReceiptText).mockRejectedValue(new Error("no model"));
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByText("1 pago por cerrar");

    const dialog = openNewPayment();
    takePhoto(dialog);

    expect(
      await dialog.findByText("No se pudo leer la foto. Toma otra o escribe los datos."),
    ).toBeDefined();
    expect(dialog.getByRole("button", { name: "Tomar otra foto" })).toBeDefined();
  });

  it("shows a repeated reference on its field", async () => {
    const message = "Ese pago ya está registrado (misma referencia)";
    vi.mocked(createMobilePayment).mockRejectedValue(
      new ApiError({
        status: 409,
        code: "MOBILE_PAYMENT_DUPLICATE",
        message,
        details: { fieldErrors: { reference: [message] } },
      }),
    );
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByText("1 pago por cerrar");

    const dialog = openNewPayment();
    fireEvent.change(dialog.getByLabelText(/^Monto/), { target: { value: "10" } });
    fireEvent.change(dialog.getByLabelText(/^Referencia/), {
      target: { value: "004512345678" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar pago" }));

    expect(await dialog.findByText(message)).toBeDefined();
  });

  it("corrects a payment from its row", async () => {
    setDesktop(true);
    vi.mocked(updateMobilePayment).mockResolvedValue(BANESCO_PAYMENT);
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByRole("table", { name: "Pagos móviles por cerrar" });

    fireEvent.click(screen.getByRole("button", { name: "Acciones de Pago 004512345678" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Corregir" }));
    const dialog = within(screen.getByRole("dialog", { name: "Corregir pago" }));
    expect((dialog.getByLabelText(/^Monto/) as HTMLInputElement).value).toBe("1250.5");
    fireEvent.change(dialog.getByLabelText(/^Monto/), { target: { value: "1300" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(updateMobilePayment).toHaveBeenCalledWith(BANESCO_PAYMENT.id, {
        operationDate: "2026-12-12",
        amountBs: "1300",
        reference: "004512345678",
        payerBankCode: "0134",
        payerPhone: "04141234567",
        payerIdDocument: "V12345678",
      }),
    );
  });

  it("asks before deleting a payment", async () => {
    setDesktop(true);
    vi.mocked(deleteMobilePayment).mockResolvedValue(undefined);
    render(<MobilePaymentsScreen />, { wrapper: SwrTestWrapper });
    await screen.findByRole("table", { name: "Pagos móviles por cerrar" });

    fireEvent.click(screen.getByRole("button", { name: "Acciones de Pago 004512345678" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar" }));
    const dialog = screen.getByRole("dialog", { name: "¿Eliminar este pago móvil?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleteMobilePayment).toHaveBeenCalledWith(BANESCO_PAYMENT.id));
  });
});
