import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  approveDailyClose,
  deleteDailyClose,
  getDailyClose,
  listDailyCloses,
  listPaymentMethods,
  updateDailyClose,
} from "@/features/daily-closes/api/daily-close-requests";
import { CloseDetailScreen } from "@/features/daily-closes/components/close-detail-screen";
import { ClosesScreen } from "@/features/daily-closes/components/closes-screen";
import { listMobilePayments } from "@/features/mobile-payments/api/mobile-payment-requests";
import { METHODS, TUESDAY_CLOSE } from "@/testing/close-fixtures";
import { getDateField, pickDate } from "@/testing/date-field";
import { setDesktop } from "@/testing/media";
import { BANESCO_PAYMENT, NO_MOBILE_PAYMENTS } from "@/testing/mobile-payment-fixtures";
import { SwrTestWrapper } from "@/testing/swr-wrapper";

const { push, replace, search } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: { value: "" },
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ date: "2026-10-13" }),
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock("@/utils/format-date", async () => {
  const actual = (await vi.importActual("@/utils/format-date")) as Record<string, unknown>;
  return { ...actual, todayBusinessDate: () => "2026-10-17" };
});
vi.mock("@/features/daily-closes/api/daily-close-requests", () => ({
  listPaymentMethods: vi.fn(),
  listDailyCloses: vi.fn(),
  getDailyClose: vi.fn(),
  approveDailyClose: vi.fn(),
  deleteDailyClose: vi.fn(),
  updateDailyClose: vi.fn(),
  searchCustomers: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/features/mobile-payments/api/mobile-payment-requests", () => ({
  listMobilePayments: vi.fn(),
}));

const { credits: _c, expenses: _e, ...SUMMARY } = TUESDAY_CLOSE;

describe("ClosesScreen (owner)", () => {
  beforeEach(() => {
    vi.mocked(listPaymentMethods).mockResolvedValue(METHODS);
    vi.mocked(listDailyCloses).mockResolvedValue([SUMMARY]);
  });

  it("one column per method like the Excel, totals per currency, batch and status", async () => {
    setDesktop(true);
    render(<ClosesScreen />, { wrapper: SwrTestWrapper });

    const table = await screen.findByRole("table", { name: "Cierres" });
    await waitFor(() =>
      expect(
        within(table)
          .getAllByRole("columnheader")
          .map((h) => h.textContent),
      ).toEqual([
        "Fecha",
        "Punto de venta",
        "Efectivo Bs",
        "Efectivo USD",
        "Pago móvil",
        "Total Bs",
        "Total $",
        "Lote",
        "Estado",
        "Acciones",
      ]),
    );
    const row = within(table).getAllByRole("row")[1]!;
    for (const text of ["163.344,00 Bs", "252.413,00 Bs", "16", "Por revisar"]) {
      expect(within(row).getByText(text)).toBeDefined();
    }
    // Dólares column and Total $ (the only dollar method), never mixed with the Bs.
    expect(within(row).getAllByText("18.000,00 $")).toHaveLength(2);
    expect(within(row).getByRole("link", { name: "martes 13/10/2026" }).getAttribute("href")).toBe(
      "/closes/2026-10-13",
    );
    expect(listDailyCloses).toHaveBeenCalledWith("2026-10-01", "2026-10-31");
    expect(screen.getByRole("button", { name: "Este mes" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    const totals = screen.getByRole("group", { name: "Venta del período" });
    expect(within(totals).getByText("Total Bs 252.413,00")).toBeDefined();
    expect(within(totals).getByText("Total $ 18.000,00")).toBeDefined();
  });

  it("a chip asks for that period, and inverted dates are not sent", async () => {
    setDesktop(true);
    render(<ClosesScreen />, { wrapper: SwrTestWrapper });
    await screen.findByRole("table", { name: "Cierres" });

    fireEvent.click(screen.getByRole("button", { name: "Semana pasada" }));
    await waitFor(() => expect(listDailyCloses).toHaveBeenCalledWith("2026-10-05", "2026-10-11"));
    expect(screen.getByRole("button", { name: "Semana pasada" }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    pickDate("Desde", "2026-10-20");
    pickDate("Hasta", "2026-10-01");

    expect(screen.getByText("La fecha inicial no puede ser posterior a la final.")).toBeDefined();
    expect(listDailyCloses).not.toHaveBeenCalledWith("2026-10-20", "2026-10-01");
  });

  it("asks before deleting a close of the list", async () => {
    setDesktop(true);
    vi.mocked(deleteDailyClose).mockResolvedValue(undefined);
    render(<ClosesScreen />, { wrapper: SwrTestWrapper });
    await screen.findByRole("table", { name: "Cierres" });

    fireEvent.click(screen.getByRole("button", { name: "Acciones de martes 13/10/2026" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Eliminar" }));
    const dialog = screen.getByRole("dialog", {
      name: "¿Eliminar el cierre del martes 13/10/2026? Ese día se puede cargar de nuevo.",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleteDailyClose).toHaveBeenCalledWith(TUESDAY_CLOSE.id));
  });
});

describe("CloseDetailScreen (owner)", () => {
  beforeEach(() => {
    vi.mocked(listPaymentMethods).mockResolvedValue(METHODS);
    vi.mocked(getDailyClose).mockResolvedValue(TUESDAY_CLOSE);
    vi.mocked(approveDailyClose).mockReset();
    vi.mocked(deleteDailyClose).mockReset();
    vi.mocked(updateDailyClose).mockReset();
    push.mockReset();
    replace.mockReset();
    search.value = "";
    vi.mocked(listMobilePayments).mockResolvedValue(NO_MOBILE_PAYMENTS);
  });

  it("lists the close's pagos móviles; its 'Pago móvil' is their sum when correcting", async () => {
    setDesktop(true);
    vi.mocked(listMobilePayments).mockResolvedValue({
      data: [{ ...BANESCO_PAYMENT, dailyCloseId: TUESDAY_CLOSE.id }],
      totalBs: "1250.5000",
    });
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    const table = await screen.findByRole("table", { name: "Pagos móviles del cierre" });
    expect(within(table).getByText("004512345678")).toBeDefined();
    expect(listMobilePayments).toHaveBeenCalledWith(TUESDAY_CLOSE.id);
    expect(screen.getByText(/^1 pago · 1\.250,50/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Corregir" }));
    const mobile = (await screen.findByLabelText("Pago móvil")) as HTMLInputElement;
    await waitFor(() => expect(mobile.value).toBe("1250.5"));
    expect(mobile.readOnly).toBe(true);
  });

  it("a close without registered pagos móviles shows no list of them", async () => {
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });
    await screen.findByRole("button", { name: "Aprobar" });
    await waitFor(() => expect(listMobilePayments).toHaveBeenCalled());
    expect(screen.queryByText("Pagos móviles del cierre")).toBeNull();
  });

  it("approves after confirming", async () => {
    vi.mocked(approveDailyClose).mockResolvedValue({
      ...TUESDAY_CLOSE,
      status: "approved",
      approvedBy: { id: "o1", name: "Dueño" },
      approvedAt: "2026-10-14T12:00:00.000Z",
    });
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    const confirm = screen.getByRole("group", {
      name: "¿Aprobar el cierre del martes 13/10/2026?",
    });
    fireEvent.click(within(confirm).getByRole("button", { name: "Aprobar" }));

    await waitFor(() => expect(approveDailyClose).toHaveBeenCalledWith(TUESDAY_CLOSE.id));
    expect(await screen.findByText("Aprobado por Dueño", { exact: false })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Aprobar" })).toBeNull();
  });

  it("corrects with the same form, prefilled with the close", async () => {
    vi.mocked(updateDailyClose).mockResolvedValue({ ...TUESDAY_CLOSE, cardBatch: "17" });
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    expect(((await screen.findByLabelText("Punto de venta")) as HTMLInputElement).value).toBe(
      "163344",
    );
    expect((screen.getByLabelText("Concepto") as HTMLInputElement).value).toBe("Bolsas");
    fireEvent.input(screen.getByLabelText("Lote del punto"), { target: { value: "17" } });
    fireEvent.click(screen.getByRole("button", { name: "Revisar corrección" }));
    expect(updateDailyClose).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Guardar corrección" }));

    await waitFor(() => expect(updateDailyClose).toHaveBeenCalledOnce());
    expect(vi.mocked(updateDailyClose).mock.calls[0]).toEqual([
      TUESDAY_CLOSE.id,
      expect.objectContaining({
        cardBatch: "17",
        expenses: [{ concept: "Bolsas", amount: "379", currency: "USD" }],
      }),
    ]);
    expect(await screen.findByText("Corrección guardada.")).toBeDefined();
  });

  it("moves the close to another day and continues on that day's page", async () => {
    vi.mocked(updateDailyClose).mockResolvedValue({ ...TUESDAY_CLOSE, businessDate: "2026-10-12" });
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    fireEvent.click(await screen.findByRole("button", { name: "Corregir" }));
    await screen.findByText("Cámbiala si el cierre quedó en otro día.", { exact: false });
    expect(getDateField("Fecha").textContent).toContain("martes 13/10/2026");
    pickDate("Fecha", "2026-10-12");
    fireEvent.click(screen.getByRole("button", { name: "Revisar corrección" }));
    expect(await screen.findByText("lunes 12/10/2026")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Guardar corrección" }));

    await waitFor(() => expect(updateDailyClose).toHaveBeenCalledOnce());
    expect(vi.mocked(updateDailyClose).mock.calls[0]?.[1]).toMatchObject({
      businessDate: "2026-10-12",
    });
    expect(replace).toHaveBeenCalledWith("/closes/2026-10-12?moved=1");
  });

  it("says the close was moved here after a move", async () => {
    search.value = "moved=1";
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    expect(
      await screen.findByText("Corrección guardada. El cierre pasó al martes 13/10/2026."),
    ).toBeDefined();
  });

  it("deletes the day after confirming and goes back to the list", async () => {
    vi.mocked(deleteDailyClose).mockResolvedValue(undefined);
    render(<CloseDetailScreen />, { wrapper: SwrTestWrapper });

    fireEvent.click(await screen.findByRole("button", { name: "Eliminar" }));
    const confirm = screen.getByRole("group", {
      name: "¿Eliminar el cierre del martes 13/10/2026? Ese día se puede cargar de nuevo.",
    });
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));

    await waitFor(() => expect(deleteDailyClose).toHaveBeenCalledWith(TUESDAY_CLOSE.id));
    expect(push).toHaveBeenCalledWith("/closes");
  });
});
