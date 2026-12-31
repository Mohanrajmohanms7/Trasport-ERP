# TransaFlow — Change history

Every merged change, newest first: date, pull request, database migration (if any) and what changed for users.
Add one entry **with every pull request** (see `.github/pull_request_template.md`). Detail lives in the PR and in the
module documents listed in [`README.md`](README.md).

| Next Flyway migration | **V93** |
|---|---|
| Latest migration on `main` | V92 (role module permissions) |

## 2026-12-31
- **Update: cleaner `ESTIMATE` wording & subtle grey styling on adjusted-copy PDF** (no migration)
  - Changed `SalesInvoicePdfGenerator` proforma/estimate layout from `"PROFORMA INVOICE"` + harsh red watermark/notice to `"ESTIMATE"` with subtle grey watermark (`NOT A TAX INVOICE` kept in header) and calm grey footer note referencing the official invoice total.
  - Updated button label in `invoice-custom-export.ts` to **Download Estimate (invoice layout)**.
- **Feature: Click-to-preview popup for company logos** (frontend only, no migration)
  - Added shared `LogoPreviewService` & `<app-logo-preview-host>` (`shared/logo-upload/logo-preview.ts`) mounted once in `app.html` with large preview, **Download** button, **Close**, backdrop click & `Esc` support.
  - Enabled on all logo thumbnails: `<app-logo-upload>` (**Company Settings** & **Platform Admin** onboarding/edit), **Platform Admin → Clients table**, **App Sidebar**, and **Renewal page**.
- **Fix: show company logo on Invoices Print view & Renewal page after login** (frontend only, no migration)
  - Rendered `data.companyLogo` (validated PNG/JPEG data URL) in `invoice-details-console` `buildPrintHtml()`.
  - Preserved `companyLogo` in `AuthService.persistSession()` and called `refreshTenantBrand()` on `RenewalComponent.ngOnInit()` so expired users see their logo immediately on `/renewal`.

## 2026-12-30
- **Feature: Company logo upload & display across app, Platform Admin, Renewal & PDFs** (no migration)
  - Added reusable `<app-logo-upload>` picker (`shared/logo-upload/logo-upload.ts`) — accepts PNG/JPG/WebP, auto-resizes to max `320×160` px in browser, outputs compact **PNG/JPEG** `data:image/...` URL so OpenPDF/iText Invoice & Proforma PDFs render reliably (zero S3/DevOps needed).
  - Wired into **Company Settings** (calls `refreshTenantBrand()` right after save) and **Platform Admin** (**Onboarding Step 1** & **Edit Client Profile**).
  - Returned `companyLogo` from `/api/v1/auth/tenant-brand` and displayed the client logo in the **App Sidebar** & **Renewal** top bar (with existing initials / `TF` fallback).
  - Added `CompanyLogo.normalizeForSave()` (`CompanyService`, `PlatformAdminServiceImpl`) to validate PNG/JPEG data URLs, block `javascript:` / oversized payloads, and prevent `null` updates from wiping an existing logo.

## 2026-12-29
- **Feature: Custom PDF button on Quick Trip completion card** (frontend only, no migration)
  - Reuses the existing `<app-invoice-custom-export>` line-by-line modal on **Quick Trip**'s completion card when `invoiceId` is present (`EN` / `தமிழ்` labels), letting users download an adjusted Custom PDF immediately without leaving Quick Trip (saved invoice remains untouched).
- **Feature: 5 transport UX improvements — WhatsApp share, Dashboard Today's Work, Reminder Alerts, Tamil Mode & slip photo uploads** (frontend only, no migration)
  - **WhatsApp Send helper** (`shared/whatsapp.ts`, `wa.me` with auto `91` prefix for 10-digit Indian numbers): added 1-tap WhatsApp buttons on **Quick Trip** completion card, **Invoices**, **Customer Receipts** (approved rows), and **Driver Payroll** (salary slip summary). Falls back to contact picker if no phone is saved.
  - **Simple Home ("Today's Work" 3-box bar)** at the top of `/dashboard`: **Running Trips** (`+ Quick Trip` / `View Trips`), **Ready to Bill** (live count from `/api/v1/trips/ready-for-billing`), and **Pending Payments** (outstanding amount & `Collect Payment`), adapting cleanly for Driver view.
  - **Morning Reminder Alerts** on `/dashboard`: reuses existing Report Hub APIs (`compliance-expiry`, `customer-outstanding`, `supplier-outstanding`) to flag expired/expiring Insurance, FC, Permit, Driver Licences, overdue customer invoices (30+ days), and overdue supplier bills with direct action links.
  - **Tamil Mode (`EN | தமிழ்`) on Quick Trip**: persisted in `localStorage` (`qt-lang`), translates header, sections, labels, dropdown options, slip upload prompts, action buttons, and completion summary.
  - **Slip Photo Uploads in Quick Trip**: optional **Weighbridge Slip** (attached to `BOOKING`) and **Diesel Bill** (attached to `FUEL_ENTRY` or fallback `BOOKING`) pickers (`accept="image/*,.pdf"`, 5 MB image / 10 MB PDF guard) reusing `POST /api/v1/attachments`, with soft warning on upload error so the saved trip is never blocked.
- **Fix: app-wide mobile responsiveness sweep (Invoices + 11 screens + 2 dialogs)** (frontend only)
  - **Invoices:** scrollable tab bar, wrapping header/totals/footer buttons, attachments moved inside scrollable modal body.
  - **Cut-off modals fixed:** `user-role-management` (User & Role), `accounts-details-console` (Account & Journal), `company-administration` (Branch & Financial Year), `driver-payroll-console` (Pay Salary & Advance), `payables-console` (Payment detail + `grid-cols-1 sm:grid-cols-3` KPIs), `trip-details-console` (Complete trip modal + dedicated horizontal table wrapper), `platform-admin` (Password Reset `max-w-sm` + scroll).
  - **Horizontal overflow fixed:** `master-management` (header + toolbar wrap), `payment-details-console` (Customer Ledger toolbar), `report-details-console` (Financial Reports sub-nav).
  - **Tab bars made horizontally scrollable:** Invoices, Accounts, Users & Roles, Expenses, Fuel.
  - **Dialogs bounded to phone viewport:** `app-shell.ts` and `ff-dialog.service.ts` (`maxWidth: 'calc(100vw - 32px)'`).
- **Feature: Quick Trip `+` Quick Create buttons on all 5 dropdowns** (frontend only)
  - Reuses `app-quick-create` / `QuickCreateService` on **Customer**, **Material**, **Lorry**, **Driver**, and **Quarry** dropdowns (44×44px tap targets, permission & feature-flag aware); newly added records are inserted and auto-selected immediately (auto-filling material rate / regular driver when applicable).
- **Fix: Quick Trip mobile layout & driver loading** (frontend only)
  - Switched `/quick-trip` from `.console-page` (non-scrolling flex box) to `.ops-page` (scrollable on phones and desktops), made all inputs/selects `w-full min-w-0` with 44px tap height, and stacked action buttons full-width on phones.
  - Fetched master lists without strict `status=ACTIVE` query param (matching Dispatch Loads so records with null code/name or custom active statuses aren't dropped), ensured an assigned vehicle driver is always added to the dropdown, added empty-driver link to Driver Master, and surfaced real API errors instead of swallowing them.

## 2026-12-28
- **Fix: `/renewal` page scrolling & blank plans guard** (BE + FE)
  - Enabled scrolling on `/renewal` (`styles.css` `html/body/app-root:has(app-renewal)` + `h-full overflow-y-auto` wrapper) — previously `html, body, app-root { overflow: hidden }` clipped the plans grid below the hero.
  - Replaced blank `animate-pulse` boxes with a clear loading spinner, Retry button on empty state, and error display if `res.success` is false.
  - Made `AuthService.getActivePlans()` null-safe (`equalsIgnoreCase` + `!Boolean.TRUE.equals(p.getIsDeleted())`).
- **UI: modern responsive redesign of `/renewal` page** (frontend only)
  - Full-page light/dark-mode-aware layout with sticky top bar, hero status banner (Expired vs Early Renewal), skeleton loading, clean responsive plan grid (fixed invalid `slate-350`/`450`/`850` classes, `0` limits shown as `Unlimited`), and a **Copy Renewal Request** action for client admins (keeps direct `Renew & Reactivate` strictly for `SUPER_ADMIN`, matching Batch 1 security fix). Fixed `logout()` error cleanup.
- **Feature: Quick Trip single-entry daily workflow** (no migration, **ON by default for all clients**)
  - Added `quick-trip` module in `FeatureCatalog` (Platform Admin → Feature Access toggle, default ON for all clients).
  - Backend: `POST /api/v1/quick-trips` (`QuickTripController`, `QuickTripService`, `QuickTripDTO`) runs Booking → Trip → optional Fuel / Bata (customer-paid or owner expense) → optional GST Invoice → optional Customer Receipt inside one transaction, reusing existing services and enforcing V92 role permissions up front.
  - Frontend: `/quick-trip` screen + sidebar link at the top of **OPERATIONS** (`bolt`), with auto-filled regular driver, live GST total preview, permission-aware buttons (`Save Trip`, `Save & Complete`, `Save, Bill & Download PDF`), automatic Tax Invoice PDF download, and completion summary card.

## 2026-12-25
- **Fix: audit Batch 3 & 4 — locking, branch isolation, calculations, and frontend reliability** (no migration)
  - Locking & concurrency: pessimistic locks (`findAndLockById` / `findByIdForUpdate`) and branch write checks on `BookingService` (approve/reject/delete), `TripService` (dispatch/complete), `SalesInvoiceService` (update/delete), `ExpenseService` (reject + DRAFT/SUBMITTED guard), `FuelEntryService` (update/delete), `PayablesService` (bill lock, branch checks, sorted bill unlock on cancel), `CustomerReceiptService` (sorted active allocations + idempotent multi-JV reversal using each JV's own amount), and `JournalVoucherService` (ascending-ID `ChartOfAccount` row locks + reject soft-deleted accounts).
  - Calculations & rules: clamped `InvoiceTaxCalculator` last-line discount remainder `>= 0`; fixed `SalesInvoiceService.generateProformaPdf` intra-state CGST/SGST odd-paise split; filtered deleted booking details & case-insensitive `PER_TRIP` in `addTripLines`; `TripService.updateTrip` checks locked payroll months even when `tripDate` is unchanged; `WorkOrderFinancialPosting` requires a supplier whenever payment mode resolves to `CREDIT`; `InventoryReceiptService` blocks non-`ACTIVE` spare parts; `InventoryService.listBranchFilter` honors company-wide admins; `MaintenanceRequestService` allows drivers to report issues on authorized cross-branch vehicles; `AttachmentService` enforces branch visibility; `CustomerReceiptService` enforces branch visibility on `getReceiptById` and null-safe JV description; `RolePermissionService` maps `/companies`, `/customer-ledger`, `/maintenance`, and `review`/`convert`/`apply-advance` actions.
  - Frontend reliability: `jwtInterceptor` calls `authService.clearLocalSession()` (which also removes `subscriptionExpired`); `subscriptionGuard` clears session & redirects even when `/logout` fails; error/success notifications added to `company-administration`, `master-management`, and `report-details-console`; `ui-playground` gated behind `isDevMode()`.
- **Fix: audit Batch 1 & 2 — security blockers, GL drift, and broken flows** (no migration)
  - Security: `POST /api/v1/auth/renew-subscription` restricted to `SUPER_ADMIN` until payment verification exists; `forcePasswordChange` enforced even when `companyId` is null; `logout` revokes JWT sessions (`tokenVersion`); DB-stored file downloads (`StoredFile`) enforce `FAMILY_EXPENSE` admin-only, driver ownership, and branch checks; `/api/v1/sales-invoices` added to `RolePermissionService` `invoices` module (V92); `authGuard` and `subscriptionGuard` added to `canActivateChild` in `app.routes.ts`.
  - Money & GL: `DriverPayrollService.postJv` updates `ChartOfAccount.runningBalance`; `PayablesService.pay` rejects duplicate `billId` allocations; legacy `CustomerReceiptService.createReceipt` stays `DRAFT` (no double ledger posting), validates positive amount and date; `ExpenseService` re-checks `assertNotCustomerPaidBata` & `assertMatchesTrip` on update/approve and verifies vehicle/driver company ownership; `ExpenseRepository.sumDriverBata` scoped to driver's company; removed hardcoded `branchId = 1L` fallback in `FuelEntryService` and `FuelRequestService`.
  - Broken flows: Driver App litres-only fuel requests (`amount = 0`) allowed for `DRIVER`-only logins; fixed 404 Excel export URLs for Fuel (`/api/v1/fuel/export/xlsx`) and Receipts (`/api/v1/receipts/export/xlsx`).

## 2026-12-23
- **Docs: bring `HANDOVER.md` up to date with `V92` and live codebase** (docs only)
  - Updated migration range (`V1…V77` → `V1…V92`, next `V93`), documented the `RoleService`/`UserService`/`user-role-management` fixes, removed the stale "force password change UI not built" note (already in `platform-admin.html`), clarified that same-unit payload checks (`V90`) are built, and listed remaining unbuilt items from `ACCESS_CONTROL.md`.

## 2026-12-20
- **Fix: User Roles & Permissions guards and UI reliability** (no migration)
  - Backend: core roles (`SUPER_ADMIN`, `COMPANY_ADMIN`, `DRIVER`) cannot be deleted or deactivated; deleting a role still assigned to users is refused with a clear message; deactivating a user or changing their roles bumps `tokenVersion` to end existing sessions immediately; `CustomUserDetailsService` status check is now case-insensitive (matching `JwtAuthenticationFilter`).
  - Frontend (`Users & Roles`): shows error/success notifications on user and role create/update/delete; preserves extra roles when editing multi-role users (and shows `+N` badge); refreshes `PermissionStore` immediately after saving/resetting permissions; labels the legacy `Roles & Matrix` tab to point admins to the enforced `Permissions` tab.

## 2026-11-10
- **Fix: driver "Create login" failed with "The DRIVER role is missing"** for companies onboarded before the Driver App: the company's DRIVER role is now created automatically; onboarding creates it for new companies (no migration)
- **Role permissions (roles phase 2)** · **V92**
  `role_module_permissions` per company: 16 modules x View / Add / Edit / Delete / Approve. No saved grid = full access (no change on deploy). `ModulePermissionFilter` enforces every API call ("Your role cannot Approve Invoices."); lists of masters / vehicles / drivers / bookings / trips stay readable for other screens' dropdowns. SUPER_ADMIN and DRIVER not managed; Company Admin keeps Settings & Users. API `/api/v1/role-permissions` (roles, grid, save, reset, me).
- **Driver App (roles phase 1)** (no migration)
  Driver login lands on My Trips: own trips (lines, loaded / delivered, customer bata), My Bata (owner + customer paid), fuel requests for own open trips, My Salary, Maintenance — English + Tamil labels, phone-first (`/api/v1/driver-app/*`, own data only). Privacy: a driver login no longer reads all vehicles / drivers. Driver Master: Create login (DRIVER role, linked in one step), Reset password (signs out), Enable / Disable — Company Admin / Branch Manager only.

## 2026-11-07
- **Customer-paid driver bata per trip** · **V91**
  `trips.customer_paid_bata`: entered on Dispatch loads / trip form / Complete dialog (varies per trip; locked once the trip is on an active invoice). Invoice PDF, Proforma and Custom PDF list it per trip below the totals ("paid by you directly to the driver — not part of this invoice"); never in taxable, GST, net, receivables, receipts, journals or payroll. An owner Driver Bata expense for such a trip is refused (no double payment).
- **Custom PDF / Proforma: change the transport amount per line** (no migration)
  Next to Qty / Rate / Amount / GST %: Transport ₹ (official = per-unit transport × qty + per-load amount); Amount = Qty × Rate (excl. transport) + Transport. Sent as optional `transport` to `/exports/invoices/{id}/custom-lines` and `/invoices/{id}/proforma-pdf`; without it the old behaviour is unchanged. PDF shows official vs adjusted transport. Nothing saved.

## 2026-11-01
- **Itemized lines polish:** "Swipe sideways to see all fields" hint on phones / tablets; booking label "Rate ₹ / Unit" fits one line (frontend only)
- **No duplicate vouchers; consistent itemized lines; Dispatch loads page; receipts Ready for billing** (no migration)
  Server `DuplicateSubmitFilter`: an identical POST by the same user within 5 s is answered with the first result (no second voucher / booking / receipt; refused requests are not remembered); Save buttons disabled while saving (13 forms). S.No + one-row itemized lines with sideways scroll (Booking, Trip, Invoice). Booking "Transport charged" in its own column, Per load default for new lines. Trip lines auto-fill loaded / delivered / transport from the booking. Dispatch loads as a full-screen page (/dispatch-loads) from Booking and Trips with loading / empty states. Receipts: Ready for billing panel (draft invoice from un-invoiced trips, approve and allocate). Expense amount must be > 0.
- **One lorry load = one trip: Dispatch loads, payload, per-load transport** · **V90**
  Dispatch loads dialog (Trips page / approved booking row): progress per material, lorry → payload + regular driver + quantity, Repeat ×N, mixed loads, live checks; saves one planned trip per load (`POST /trips/plan-loads`, all-or-nothing). Rules on every trip: one material per load, not above the lorry's payload (same unit). Vehicle payload per load (optional). Booking line transport **per unit** (× qty, as before) or **per load** (fixed / distance amount entered per trip, added once on the invoice and PDF). Payroll counts each load as a trip on its own date / driver. Trip editor lines fully visible on phones.
- **HANDOVER up to date** with October features (trips, invoices, receipts, fuel, driver payroll, Platform Admin, confirm dialog) (docs only)

## 2026-10-29
- **Wheel count mandatory for vehicles and daily pay slabs** (no migration)
  Vehicle create / edit (Vehicle Master, quick create, Excel import with a required Wheel count column) and every slab row need a wheel count ("All vehicles" removed). Payroll pays each trip only from its lorry's wheel-count slabs and refuses with what to fix ("Set the wheel count in Vehicle Master for: …" / "No daily pay slabs for: 12 wheel") — never a guessed rate. Existing payrolls unchanged; old "All vehicles" slabs no longer used for new payrolls.
- **Fix: Daily Pay Slabs screen dropped the Wheel count when saving** (frontend only)
  Every row was sent as "All vehicles", so wheel-wise rows with the same trip range were refused as overlapping. The wheel count (optional; empty = All vehicles) is now sent.
- **Driver payroll Part 2: flexible pay periods** · **V89**
  Generate Payroll takes From / To inside one month (Whole month, 1–10, 11–20, 21–end buttons); active periods of a driver never overlap (a day is never paid twice); trips, bata, deduction / posting dates, the salary slip and the trip-date lock use the period; existing payrolls = whole month. Slab rule on the slip in a stable order.

## 2026-10-28
- **Driver payroll Part 1: wheel-based daily pay slabs; trips already paid by Driver Bata not paid twice** (**V88**)
  Vehicle Master "Wheel count" (6 / 10 / 12 / 14 / 16 / 18 / 22 / Equipment); slabs per wheel count (existing slabs = All vehicles, unchanged results); a day is paid once at the highest-paying lorry type driven that day; owner setting DRIVER_BATA_EXCLUDES_TRIP (default: trips with approved / paid Driver Bata are left out of daily pay); salary slip shows the wheel rate per day and the excluded trips. Basic salary, allowances, deductions, advances, approvals, postings and cancellation unchanged.
- **Driver salary slip PDF: new design** (no migration)
  Same style as the invoice: company + slip facts (period, pay date, paid by, vouchers), driver (licence expiry, regular vehicle), work summary, earnings | deductions (basic salary shown only when above 0 — trip-based pay), net pay in words, daily trip earnings with trip numbers and vehicle, advance account (given in period, recovered, outstanding), signatures; DRAFT / CANCELLED watermark. Payroll calculations unchanged.

## 2026-10-27
- **Line-level Custom PDF: GST column reads "5% to 12%"** (the PDF font has no arrow sign; it printed "5%  12%")
- **User guides (EN + TA, in-app Help) brought up to date** (docs only)
  "What's new (October 2026)" summary; booking rate suggestions; trip auto-fill, regular driver / other-driver confirmation, complete with delivery, one trip at a time; fuel odometer and trip fill; invoice auto-fill up to the invoice date, Edit & PDF, Custom PDF / Proforma; receipts oldest first; GST registration, Bank & Invoice, HSN. Corrected Material Master (only material rate + HSN; transport / royalty / loading on the booking).

## 2026-10-26
- **Proforma in the invoice layout** (no migration)
  Custom PDF popup (row) → "Download Proforma": same layout as the Normal PDF, titled "PROFORMA INVOICE — NOT A TAX INVOICE", PROFORMA watermark, official invoice total noted; only Qty / Rate / Taxable / GST % changed, tax and totals recalculated (`POST /api/v1/invoices/{id}/proforma-pdf`, read-only). Normal PDF unchanged.
- **Draft invoices: "Edit & PDF"; Custom PDF lines: Rate and GST % adjustable** (no migration)
  Draft row action opens the invoice editor and downloads the Normal PDF after saving (the real invoice changes; Normal PDF unchanged). Line-level Custom PDF: Qty × Rate = Amount (or Amount ÷ Qty = Rate), GST % 0–28 recalculates tax; official vs adjusted qty / rate / amount / GST % printed; still "NOT a tax invoice", nothing saved.
- **Fix: confirm button invisible in "Generate Invoice" (Trips, Invoices) and a Driver Payroll popup** (frontend only)
  Those dialogs passed type 'info', which the shared confirmation dialog does not style (white button on white); unknown types now use the standard primary (blue) style.

## 2026-10-25
- **Complete trip with delivery in one step; receipts allocate to the oldest invoices first** (frontend only)
  Trip Complete opens a dialog with loaded / delivered pre-filled (planned) and saves them with the same calls as Edit ("Complete without quantities" keeps the old behaviour). Receipts: the amount received fills the oldest outstanding invoices first until the user edits an allocation; "Allocate oldest first" re-applies it.
- **Invoice row action Custom PDF: one invoice line by line, Quantity / Amount adjustable (file only)** (no migration)
  `POST /api/v1/exports/invoices/{id}/custom-lines` (read-only, finance roles): official qty / amount next to adjusted, GST recalculated per line (CGST + SGST or IGST), marked "ADJUSTED — NOT a tax invoice". Normal PDF and list-level custom export unchanged.
- **New invoice: choosing a customer fills lines from their completed, uninvoiced trips; a trip is invoiced whole and once** (no migration)
  `GET /api/v1/invoices/billable-lines?customerId=&upTo=` (period billing: only trips on or before the invoice date, oldest first, delivery site shown; later trips counted for the next invoice) builds lines exactly like invoice-from-trip (nothing saved); invoiced trips left out; removing a line removes its whole trip; the server refuses an invoice with only part of a trip's materials (the rest could never be billed).
- **Trip form: booking materials still to dispatch auto-filled with their pending quantity** (no migration)
  Booking balance adds `pending` per line (booked − on trips, without tolerance); lines fully on trips are left out (before, the tolerance re-added them); quantity pre-filled; message when nothing is left.
- **Fix: vehicle / user limit of a client on an unlimited plan can be edited** (no migration)
  The number entered is that client's own cap (0 = unlimited), no extras; previously refused with "Plan Is Unlimited" while the onboarding number (e.g. 5) stayed enforced.

## 2026-10-23
- **Platform Admin: refused saves (e.g. a client limit edit) pop up with the reason** (frontend only)
  Errors also show as a notification, not only in the page banner (the client edit form had none); the save result / over-use warning too.

## 2026-10-21
- **Fuel odometer rules + per-invoice Custom PDF** (no migration)
  Fuel: current below previous refused (save and approve); previous below the lorry's last reading (on or before the fuel date) refused unless an admin confirms a meter replacement / reset (`odometerReset`, request only). Fuel screen shows the full reason. Invoice List row action **Custom PDF** for one invoice (same marked read-only custom export).
- **Tests: flow coverage — fuel entry, receipt cancellation reversal, accounts integrity over the whole test run** (tests only)
  Fuel posting / odometer / trip match; receipt cancel makes the invoice unpaid and nets its entries to zero; every journal entry positive, not same-account, not cross-company; every approved invoice has its entry; trial balance balances per company.
- **Documentation: change history (this file), docs index with what-to-update rules, PR checklist; HANDOVER up to date** (docs only)
  `docs/CHANGELOG.md`, `docs/README.md`, `.github/pull_request_template.md`; HANDOVER: next migration V88, GST status, trip driver vs Vehicle Master, custom invoice export.
- **Driver flow: open-trip lorry for driver logins; trip form pre-fills regular driver; fuel / expense fill from trip** (PR #35)
  Driver login may act (e.g. report a breakdown) for the lorry on their open trip; trip form pre-fills the regular driver; fuel / expense fill vehicle + driver from the chosen trip (new entries only).

## 2026-10-20
- **Invoice List: Custom Excel / Custom PDF with adjusted amounts (file only; official amounts shown)** (PR #34)
  Statement of the listed invoices with editable amounts for one file only; nothing saved; official amounts and difference always printed; read-only `POST /api/v1/exports/invoices/custom`.

## 2026-10-18
- **GST registration status at onboarding: GSTIN optional unless Registered (V87)** (PR #33 · **V87**)
  Status REGISTERED / UNREGISTERED / PENDING; GSTIN required (format checked) only when Registered, NULL otherwise; existing clients keep their GSTIN; unrelated updates never erase it.
- **Trips: another driver than the vehicle's regular driver after confirmation (Vehicle Master unchanged)** (PR #32)
  Vehicle Master driver = regular driver, not a restriction; another driver needs confirmation (`confirmDriverOverride`); vehicle / driver must belong to the trip company; Vehicle Master never changed.

## 2026-10-17
- **Fix: editing a client's vehicle / user limits after onboarding is saved** (PR #31)
  Platform Admin limit edit was silently ignored for plan clients; now saved as plan + extras; below-plan refused; over-use warned, nothing removed.

## 2026-10-13
- **Invoice PDF Design A (Classic GST) + bank / UPI / terms and HSN (V86)** (PR #30 · **V86**)
  New invoice PDF layout; company bank / UPI / terms and material HSN (all optional); amount in words (Lakh / Crore); DRAFT / CANCELLED watermark.

## 2026-10-11
- **Client billing basis: Delivered (default) or Ordered per client, delivered quantity always shown (V85)** (PR #29 · **V85**)
  Per client (Platform Admin): bill delivered (default) or ordered quantity; delivered quantity always kept and printed; shared rule `billed_qty()` / `BillingQuantityPolicy`.
- **Rename 'Freight' to 'Transport charge' (labels only)** (PR #28)
- **Booking rate parts: freight, royalty, loading on the booking line (suggested from last booking), flowing to trip and invoice** (PR #27)
  Freight (transport charge), royalty and loading per unit on the booking line, suggested from the customer's last booking; copied to trip and invoice.

## 2026-10-10
- **App confirmation dialog instead of browser confirm / alert / prompt** (PR #26)

## 2026-10-08
- **Business rules: one trip at a time, trip-matched costs, inactive records, duplicate GSTIN / supplier bill, payroll-locked trip dates** (PR #25)
  One dispatched trip per lorry / driver; fuel / expenses must match the trip; inactive records refused on new entries; unique customer GSTIN and supplier bill number; payroll-locked trip dates.
- **Security: password-reset hole closed, lockout, real force logout, suspended clients blocked (V84)** (PR #24 · **V84**)
  Password-reset hole closed, 5-try lockout, real force logout (token version), suspended clients blocked.

## 2026-10-07
- **+ Add New on Dropdown-List dropdowns (admins), driver/customer document type fixes** (PR #23)

## 2026-10-06
- **Render: database settings from the dashboard (move to Neon)** (PR #20)
- **Responsive UI: pinned row actions, touch targets, drawers, tabs, dashboard, filters + CI responsive audit** (PR #19)
- **Dashboard by branch (branch users: own branch; admins: all or pick one) + fuel branch checks** (PR #18)
- **Flow review 2: booking edit/close branch check; work orders + maintenance lists company-wide for admins** (PR #17)

## 2026-10-05
- **Flow review: branch isolation fixes (bookings, trips, invoices, expenses, fuel, receipts) + role/branch test matrix** (PR #16)
- **Speed: batch fetching, gzip, lazy screens, indexes, keep-alive; fix company-admin billing across branches** (PR #15 · **V83**)
- **Plan pricing: monthly / yearly price, setup fee, extra truck / login / branch prices, client extras, billing estimate (merged without PR)** (no PR · **V82**)

## 2026-10-03
- **Help & Support phase 3: notification bell + critical banner (V80)** (PR #14 · **V80**)
- **Help & Support phase 2: ticket files in the database, internal files, auto-close, 10 MB uploads (V79)** (PR #13 · **V79**)
- **Help & Support phase 1: client issue reporting + platform admin ticket management** (PR #12 · **V78**)
- **Quick Create phase 3: material, delivery site, quarry, expense category + work order / vehicle service / opening balance** (PR #11)
- **Subscription plans: Trial / Starter / Growth / Professional / Enterprise with module sets and limits (merged without PR)** (no PR · **V81**)

## 2026-10-02
- **Dropdowns phase 2: Quick Create (+ Create new …) for customer, vehicle, driver, supplier, spare part** (PR #10)
- **Report filters: server-side search (no 500 limit)** (PR #9)
- **Dropdowns phase 1b: searchable work orders, maintenance, inventory, payables** (PR #7)
- **Dropdowns phase 1: server search, saved value shown, inactive hidden; receipt booking link fixed** (PR #6)
- **Trip form auto-fills from the selected booking (balance API, safe blank quantity)** (PR #5)
- **Family Expenses add-on (opt-in per client, separate from business)** (PR #4 · **V77**)

## 2026-10-01
- **Order units of measure (Unit default, per-client UOM settings, no conversion)** (PR #3 · **V76**)
- **Client feature access: module / tab / action catalog, plan defaults + per-client overrides (merged without PR)** (no PR · **V75**)

## Before 2026-10-01
- Base system (V1 – V74): masters, bookings, trips, invoices with GST, receipts, fuel, expenses, payroll, maintenance,
  stores, payables, accounts (double entry), reports, multi-company / branch SaaS with Platform Admin. See `ARCHITECTURE.md`
  and `BUSINESS_FLOW.md`.
