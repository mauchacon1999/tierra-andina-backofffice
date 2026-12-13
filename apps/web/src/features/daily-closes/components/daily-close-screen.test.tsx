import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDailyClose,
  listPaymentMethods,
  submitDailyClose,
} from "@/features/daily-closes/api/daily-close-requests";
import { DailyCloseScreen } from "@/features/daily-closes/components/daily-close-screen";
import { listMobilePayments } from "@/features/mobile-payments/api/mobile-payment-requests";
import { ApiError } from "@/lib/api";
import { METHODS, TUESDAY_CLOSE } from "@/testing/close-fixtures";
import { getDateField, pickDate } from "@/testing/date-field";
import { BANESCO_PAYMENT, NO_MOBILE_PAYMENTS } from "@/testing/mobile-payment-fixtures";
import { SwrTestWrapper } from "@/testing/swr-wrapper";
import { formatBusinessDateLong, todayBusinessDate } from "@/utils/format-date";

const session = vi.hoisted(() => ({ role: "manager" as "owner" | "manager" }));

vi.mock("@/features/auth/hooks/use-require-session", () => ({
  useRequireSession: () => ({
    activeMembership: { storeId: "store", storeName: "Tierra Andina", role: session.role },
  }),
}));

vi.mock("@/features/daily-closes/api/daily-close-requests", () => ({
  listPaymentMethods: vi.fn(),
  getDailyClose: vi.fn(),
  submitDailyClose: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([{ id: "c1", name: "Sra. María", phone: null }]),
}));

vi.mock("@/features/mobile-payments/api/mobile-payment-requests", () => ({
  listMobilePayments: vi.fn(),
}));

const notFound = new ApiError({ status: 404, code: "CLOSE_NOT_FOUND", message: "No hay cierre" });
const type = (label: string | RegExp, value: string, within_: HTMLElement = document.body) =>
  fireEvent.input(within(within_).getByLabelText(label), { target: { value } });

describe("DailyCloseScreen", () => {
  beforeEach(() => {
    session.role = "manager";
    vi.mocked(listPaymentMethods).mockResolvedValue(METHODS);
    vi.mocked(getDailyClose).mockReset();
    vi.mocked(submitDailyClose).mockReset();
    vi.mocked(listMobilePayments).mockResolvedValue(NO_MOBILE_PAYMENTS);
  });

  it("with registered pagos móviles, 'Pago móvil' is their sum and cannot be typed", async () => {
    const today = todayBusinessDate();
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    vi.mocked(listMobilePayments).mockResolvedValue({
      data: [
        { ...BANESCO_PAYMENT, operationDate: today },
        { ...BANESCO_PAYMENT, id: "p2", reference: "1111", amountBs: "200.0000" },
      ],
      totalBs: "1450.5000",
    });
    vi.mocked(submitDailyClose).mockImplementation(async (close) => ({
      ...TUESDAY_CLOSE,
      businessDate: close.businessDate,
    }));
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    const mobile = (await screen.findByLabelText("Pago móvil")) as HTMLInputElement;
    await waitFor(() => expect(mobile.value).toBe("1450.5"));
    expect(mobile.readOnly).toBe(true);
    expect(
      screen.getByText("Suma de 2 pagos móviles registrados. Se corrigen en su lista, no aquí."),
    ).toBeDefined();

    type("Punto de venta", "100");
    fireEvent.click(screen.getByRole("button", { name: "Revisar cierre" }));
    fireEvent.click(await screen.findByRole("button", { name: "Enviar cierre" }));

    await waitFor(() => expect(submitDailyClose).toHaveBeenCalledOnce());
    expect(vi.mocked(submitDailyClose).mock.calls[0]![0].payments).toContainEqual({
      paymentMethodId: METHODS[3]!.id,
      amount: "1450.5",
    });
  });

  it("without registered pagos móviles, 'Pago móvil' is typed as before", async () => {
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    const mobile = (await screen.findByLabelText("Pago móvil")) as HTMLInputElement;
    expect(mobile.readOnly).toBe(false);
    expect(screen.queryByText(/pagos? móvil(es)? registrados?/)).toBeNull();
  });

  it("shows today as text; only the owner can change the date", async () => {
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    const { unmount } = render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    expect(await screen.findByText(formatBusinessDateLong(todayBusinessDate()))).toBeDefined();
    expect(screen.queryByLabelText("Fecha")).toBeNull();

    unmount();
    session.role = "owner";
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    await screen.findByLabelText("Punto de venta");
    expect(getDateField("Fecha").textContent?.toLowerCase()).toContain(
      formatBusinessDateLong(todayBusinessDate()),
    );
    pickDate("Fecha", "2026-10-12");
    await waitFor(() => expect(getDailyClose).toHaveBeenCalledWith("2026-10-12"));
  });

  it("one amount per method in the Excel's order, totals per currency while typing", async () => {
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    await screen.findByLabelText("Punto de venta");
    const labels = METHODS.map((m) => screen.getByLabelText(m.name));
    expect(labels).toHaveLength(4);
    type("Punto de venta", "163344");
    type("Efectivo Bs", "5500");
    type("Efectivo USD", "18000");
    type("Pago móvil", "83569");

    const totals = screen.getByLabelText("Totales del día");
    await waitFor(() => expect(totals.textContent).toContain("252.413,00 Bs"));
    expect(totals.textContent).toContain("18.000,00 $");
  });

  it("sends amounts only, with batch, a credit sale and an expense", async () => {
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    vi.mocked(submitDailyClose).mockImplementation(async (close) => ({
      ...TUESDAY_CLOSE,
      businessDate: close.businessDate,
    }));
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    await screen.findByLabelText("Punto de venta");
    type("Punto de venta", "163344");
    type("Efectivo USD", "18000");
    type("Lote del punto", "16");
    fireEvent.click(screen.getByRole("button", { name: "+ Agregar fiado" }));
    type("Cliente", "Sra. María");
    type(/^Monto/, "1200");
    fireEvent.click(screen.getByRole("button", { name: "+ Agregar gasto" }));
    type("Concepto", "Bolsas");
    fireEvent.input(screen.getAllByLabelText(/^Monto/)[1]!, { target: { value: "379" } });
    fireEvent.click(screen.getByRole("radio", { name: "Depositado" }));
    fireEvent.click(screen.getByRole("button", { name: "Revisar cierre" }));

    const review = await screen.findByRole("region", { name: "Revisa el cierre" });
    expect(submitDailyClose).not.toHaveBeenCalled();
    expect(review.textContent).toContain("163.344,00 Bs");
    expect(review.textContent).toContain("Sra. María");
    expect(review.textContent).toContain("Bolsas");
    expect(review.textContent).toContain("Depositado");

    fireEvent.click(screen.getByRole("button", { name: "Corregir" }));
    expect((screen.getByLabelText("Punto de venta") as HTMLInputElement).value).toBe("163344");

    fireEvent.click(screen.getByRole("button", { name: "Revisar cierre" }));
    fireEvent.click(await screen.findByRole("button", { name: "Enviar cierre" }));

    await waitFor(() => expect(submitDailyClose).toHaveBeenCalledOnce());
    const sent = vi.mocked(submitDailyClose).mock.calls[0]![0];
    expect(sent).toMatchObject({
      cardBatch: "16",
      cashDestination: "deposited",
      payments: [
        { paymentMethodId: METHODS[0]!.id, amount: "163344" },
        { paymentMethodId: METHODS[1]!.id, amount: "0" },
        { paymentMethodId: METHODS[2]!.id, amount: "18000" },
        { paymentMethodId: METHODS[3]!.id, amount: "0" },
      ],
      credits: [{ customerName: "Sra. María", amount: "1200", currency: "VES" }],
      expenses: [{ concept: "Bolsas", amount: "379", currency: "USD" }],
    });
    expect(sent).not.toHaveProperty("rate");
    // The day now shows the close that was sent, read-only.
    expect(await screen.findByText("Cierre enviado. El dueño lo revisa.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Enviar cierre" })).toBeNull();
  });

  it("a day already sent shows it read-only: only the owner corrects it", async () => {
    vi.mocked(getDailyClose).mockResolvedValue(TUESDAY_CLOSE);
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    expect(await screen.findByText(/El cierre de este día ya fue enviado/)).toBeDefined();
    expect(screen.getByText("Por revisar")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Enviar cierre" })).toBeNull();
    expect(screen.getByLabelText("Totales del día").textContent).toContain("379,00 $");
  });

  it("shows the API's answer when the day was closed meanwhile", async () => {
    vi.mocked(getDailyClose).mockRejectedValue(notFound);
    vi.mocked(submitDailyClose).mockRejectedValue(
      new ApiError({ status: 409, code: "CLOSE_EXISTS", message: "Ese día ya tiene cierre." }),
    );
    render(<DailyCloseScreen />, { wrapper: SwrTestWrapper });

    await screen.findByLabelText("Punto de venta");
    fireEvent.click(screen.getByRole("button", { name: "Revisar cierre" }));
    fireEvent.click(await screen.findByRole("button", { name: "Enviar cierre" }));

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toBe("Ese día ya tiene cierre.");
  });
});
