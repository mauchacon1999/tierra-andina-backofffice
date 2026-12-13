# Mobile payments (pagos móviles recibidos)

The pagos móviles customers pay into the shop, registered one by one during the day and summed
into the daily close (owner decisions, 2026-12-13). Business rules: `docs/domain-model.md` §5.

## Registering a payment

- **Who:** the manager (and the owner), from the manager's phone, as each customer pays.
- **With a photo:** the customer shows the receipt on their phone; the manager takes a photo.
  The web runs OCR on the phone (tesseract.js) and passes the text to
  `readMobilePaymentReceipt` (`@ta/core`), which fills the form. **The photo is never uploaded or
  stored**: only the data the manager confirms is saved.
- **Without a photo:** the same form, typed.
- **Data:** amount in Bs (> 0), reference (digits, 4–20), operation date, and optionally the
  payer's bank (`VE_BANKS` code), phone and cédula (normalized like the supplier accounts).
- **Duplicates:** a reference already registered in the store is rejected.
- No verification step: being registered is enough.

## Screen `/mobile-payments` (manager and owner)

- Count and total in Bs of the payments waiting for the close, and their list (`DataTable`:
  amount, reference, date, bank, phone / cédula, who registered it) with "Corregir" and
  "Eliminar" (asks first).
- "Registrar pago" opens the form. "Tomar foto del pago" opens the camera (or the gallery); the
  photo is read on the phone (`features/mobile-payments/api/receipt-ocr.ts`, tesseract.js) and
  the fields it could read are filled. The form says whether everything was read, what is
  missing, or that the photo could not be read; the data can always be typed.
- tesseract.js downloads its engine and the Spanish model from cdn.jsdelivr.net the first time
  (a few MB, then cached by the browser); only that code and model come from the CDN, the photo
  never leaves the phone. The worker stays alive between photos.

## In the daily close screens

- `/close`: with pending payments the close will take (`mobilePaymentsForClose` in @ta/core:
  dated up to its day), the "Pago móvil" field shows their sum, read-only, with how many there
  are. Without any, it is typed as before.
- `/closes/[date]` (owner): "Pagos móviles del cierre" lists the payments of that close with
  "Corregir" and "Eliminar" (the close's amount is recalculated). It does not show for a close
  without registered payments. Correcting the close keeps "Pago móvil" read-only on their sum.

## Reading the receipt (`readMobilePaymentReceipt`)

Best guess per field, `null` when unsure; the manager always reviews the form before saving.

- Amount and reference are read only next to their labels ("Monto", "Bs", "Referencia",
  "Nro. de operación"…), on the same line or the next one. Dates and phones on those lines are
  skipped. Both "1.250,50" and "1,250.50" are read.
- Date: the first valid day-first date ("13/10/2026", "13/10/26", "7 de dic. de 2026").
- Bank, phone and cédula: from the payer's side of the receipt (after "Banco origen",
  "Desde"… until "Destino", "Hacia"…). Without labeled sides, only a value that appears alone,
  because receipts also show the shop's own bank, phone and RIF.

## Link to the daily close

- `mobile_payments.daily_close_id` is NULL while the payment is **pending**.
- Submitting a close takes **every pending payment of the store dated up to the close's day**
  and the close's "Pago móvil" amount (`daily_close_payments`) becomes their sum; the typed
  amount is ignored. A close that took no payments keeps the typed amount (closes from before
  this module, or a day nobody registered them).
- When the owner corrects the close, the amount stays the sum of its payments.
- A payment registered after the close of its day stays pending and goes to the **next close**.
- The manager can edit or delete a pending payment; once in a close, **only the owner** can,
  and the close's "Pago móvil" amount is recalculated (0 if the owner deletes them all).
- A payment cannot be dated after today; one from an earlier day can be registered late.
- Deleting a close releases its payments (they become pending again).
- Closes submitted before this module keep their typed "Pago móvil" amount.

## Status

- [x] Table `mobile_payments` (migration `0016_mobile_payments`) and constraint tests.
- [x] `readMobilePaymentReceipt` / `parseReceiptAmount` in `@ta/core`.
- [x] API `/api/v1/mobile-payments` (`docs/api.http`) and the close taking pending payments.
- [x] Screen `/mobile-payments` (camera + OCR + form, pending list).
- [x] `/close` and `/closes/[date]` show the payments of the close.
