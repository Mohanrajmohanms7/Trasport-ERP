# TransaFlow — Developer Handover (read this first)

TransaFlow is a multi-tenant SaaS **transport ERP for quarry-to-site haulage** (M-Sand, blue metal, gravel…): bookings,
trips with weighbridge weights, fuel, expenses, GST invoicing, receipts, driver daily-slab payroll, maintenance, spare-parts
stock, supplier payables, accounts and 40 reports. First live client: **PKC Transport, Perambalur** (single Company Admin login).

This file is the up-to-date summary (updated through migration **V92**, Role Permissions & User Roles fixes). Older baseline docs from before
2026-09-22 (`AI_PROJECT_CONTEXT.md`, `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, `DEVELOPMENT_RULES.md`, the lower-case module
notes) are still useful background, but **where they disagree with this file or the newer docs listed below, this file wins.**

---

## 1. Stack & layout

| Part | Tech | Path |
|---|---|---|
| Backend | Spring Boot 3.4 / Java 17, Spring Security (JWT), JPA/Hibernate, Flyway, Apache POI, OpenPDF | `transport-backend/` (`com.transport.erp`: `controller`, `service`, `repository`, `model`, `dto`, `security`, `config`, `util`, `exception`) |
| Database | PostgreSQL 16, Flyway migrations `V1…V92` (next: `V93`) | `transport-backend/src/main/resources/db/migration` |
| Frontend | Angular 20 standalone components + signals, Tailwind, Angular Material, IBM Plex Sans | `transport-frontend/src/app` (`components/`, `shared/`, `shared-ui/`, `services/`, `layout/`, `guards/`, `interceptors/`) |
| Help / brand | Static user guide pages, logo | `transport-frontend/public/help`, `public/brand` |
| Tools | Demo data loader, report catalog generator/tester | `tools/demo`, `tools/reports` |
| Checks | CI workflow + end-to-end smoke | `.github/workflows/verify.yml`, `.ci/` (see `.ci/README.md`) |
| Deploy | Render (`render.yaml`: backend, frontend, Postgres) — auto-deploys on push to `main` | |

Deployment note: a **Vercel** project is also connected and has failed on every deploy since 2026-09-27; it is not used by
Render. Fix or disconnect it.

## 2. How to work on this repo

1. Branch from `main` (`feature/…`, `fix/…`).
2. Follow the existing patterns below; reuse services (never write parallel logic).
3. New DB change = new Flyway file `V93__…sql` (the next number is always at the top of `docs/CHANGELOG.md`) (never edit an applied migration). Keep entities in sync (`ddl-auto=validate`).
4. Add checks for the change to `.ci/smoke.sh`; open a PR → **verify** must be green (Gate step).
5. Update the user guide when screens/rules change: `docs/user-guide/USER_GUIDE_EN.md` + `USER_GUIDE_TA.md`, then regenerate
   `transport-frontend/public/help/user-guide-*.html` (Python `markdown`, see git history of those files).
6. Merge to `main` → Render deploys. Check the Render dashboard (Render does not report back to GitHub).
7. Never commit secrets or tokens. Use a fine-grained GitHub token limited to this repo.

## 3. Core patterns (use them)

**Tenant isolation (critical).** Every business table has `company_id` (+ `branch_id`). Always go through
`security/TenantAccessService`:
- `resolveCompanyId(requested)` for reads/creates; `assertOwned(companyId)` / `assertCompanyAccess` on every loaded record
  (get, update, delete, approve, cancel…).
- Branch scope: `assertBranchAccess`, `resolveBranchId`. **COMPANY_ADMIN / ADMIN are company-wide**
  (`isCompanyWideAdmin`) — they see and work in every branch of their own company; other roles are limited to their branch.
- Repository search methods must keep the company filter inside parentheses (derived `…AndNameContainingOrCodeContaining`
  queries leaked other tenants' data — they are now `@Query` with parentheses).
- Accounting lookups by reference are per company (`findByCompanyIdAndReferenceNumberAndIsDeletedFalse`), because document
  numbers repeat across companies.

**Security.** `config/SecurityConfig` (URL rules: admin-only writes for users/roles/companies/branches/settings; accounts-only
writes for journals/accounts; VIEWER read-only), `@EnableMethodSecurity` is on (method `@PreAuthorize` rules are enforced),
`config/DriverScopeAuthorizationManager` (DRIVER logins: maintenance requests, own salary slips, files/attachments only),
`security/JwtAuthenticationFilter` (subscription expiry block; temporary-password block `PASSWORD_CHANGE_REQUIRED`).
Access denied must surface as HTTP 403 (controllers re-throw `AccessDeniedException`; `GlobalExceptionHandler` maps it).

**Client feature access.** `features/FeatureCatalog` (modules / tabs / actions → routes + API rules),
`FeatureAccessService` (plan + client overrides), `FeatureAccessFilter` (API 403 `FEATURE_DISABLED`), frontend `FeatureService`,
`featureGuard`, `*ffFeature`. New module or tab = one catalog line + hide it in the screen. See `docs/ACCESS_CONTROL.md`.

**Units of measure on orders (V76).** Booking / trip / invoice lines store `uom_id`; a trip line takes its booking line's
unit, an invoice line its trip line's unit; nothing is converted. Which units a client may use + the default:
`company_uoms` via `OrderUomService` (PKC: Unit only). Company admin: UOM Master tab → Order units; platform admin:
Feature Access → per client. See `docs/UNITS_OF_MEASURE.md`.

**Family Expenses add-on (V77).** Opt-in feature `family-expenses` (off unless Platform Admin switches it on per client /
plan — `FeatureCatalog.OPT_IN`). Own table and API, company admins only, no accounting or business-report effect.
See `docs/FAMILY_EXPENSES.md`.

**Dropdowns of large lists** (customers, vehicles, drivers, materials, quarries, suppliers, trips, bookings, spare parts)
(incl. work orders, maintenance, inventory, payables and the report filters — reports include inactive records) search the server as you type (`ff-dropdown` `[remoteSearch]` / `[resolveMissing]` + `services/picker.service.ts`): lists
are not cut off at the first 100, a saved value always shows its name, inactive records are offered only if already
selected. APIs: `?status=ACTIVE&search=` on the master lists, `GET /trips/picker?billable=`, `GET /bookings/picker?customerId=`,
`GET /spare-parts?search=`. Receipts check that a linked booking is the same company's and customer's (and now save it).

**Quick Create** from dropdowns (`ff-dropdown` `[createLabel]` / `(ffCreate)`, `shared/quick-create`): customer (booking,
invoice, receipt), vehicle and driver (trip, fuel), supplier (stock receipt, payable bill), spare part (stock receipt, opening balance), material and delivery site (booking), quarry (trip), expense category
(expense; admins only), vehicle and supplier (work order), supplier (vehicle service).
Shown only if the client has that master's Add feature and the role may create it; saves through the normal API, then
the new record is selected.

**Help & Support tickets (V78).** Clients report issues from the header (support icon) on any screen; numbers carry the
client prefix (PKC-TKT-00001). Client API `/api/v1/support/**` (own company; non-admins own tickets; internal notes
stripped on the server); platform API `/api/v1/platform-admin/tickets/**`. Header bell for support activity (V80). See `docs/SUPPORT_TICKETS.md`.

**Popups & required fields (UI rule).** Popups close only via Cancel / Close (X) / Save — never by clicking the
background (`MAT_DIALOG_DEFAULT_OPTIONS.disableClose` for Material dialogs; custom overlays have no backdrop click).
Every `<form>` uses `shared/form-validation.directive` (import `FormValidationDirective`): an invalid form is never submitted,
fields are highlighted with "Please enter / select <Label>", the first one is focused. Mark required fields with
`Validators.required` / `[required]="true"` (ff-* fields show * automatically) or `required` + "Label *" on plain inputs.
Don't disable Save just because fields are empty — let the user click and see the messages.

**Speed.** Hibernate loads linked records in batches (`default_batch_fetch_size: 50`), API responses are gzip-compressed,
screens are lazy-loaded (`loadComponent` in `app.routes.ts`; only login + shell load up front), V83 adds list indexes.
The Render test backend (free plan) is kept awake by `.github/workflows/keep-alive.yml`; drop it on a paid plan.

**Confirmations (UI rule).** Never use the browser's `confirm()` / `alert()` / `prompt()`. Ask with
`AppConfirmService.ask({ title, message, type: 'danger' | 'warning' | 'primary', confirmText }, () => action())`
(`shared/confirmation-dialog`): the action runs only on the confirm button; Cancel / X / Esc do nothing; the background is
ignored. Messages name the record. A smoke check fails the build if a native popup is added.

**Invoice quantity basis (V85).** Per client, set only by Platform Admin (Feature Access → client → "Invoice quantity
basis"): `DELIVERED` (default, every client) bills delivered-else-planned; `ORDERED` bills each trip's planned quantity,
or more if more was delivered. One rule everywhere: `BillingQuantityPolicy` (Java) and `billed_qty()` (SQL) — invoices,
booking balance / completion, booking-delivery / pending / unbilled reports. The delivered quantity is always copied from
the trip onto the invoice line (`delivered_quantity`, never from the request) and printed ("delivered 1.75"); never hidden.
Changing the basis is audited and affects new invoices only.

**Invoice PDF — Design A, Classic GST (V86).** `util/SalesInvoicePdfGenerator` (OpenPDF) prints the saved invoice only (no
recalculation): title bar, company / invoice facts (branch GSTIN / address win when set), bill-to / ship-to (booking delivery
site, else customer), items with trip · date · vehicle and Material + Transport + Loading + Royalty, "Delivered x · billed as
ordered" for ORDERED clients, amount in words (`util/AmountInWords`, Indian Lakh / Crore), totals, HSN summary, bank / terms /
signatory, DRAFT / CANCELLED watermark, header row repeated on every page. Font: bundled DejaVu Sans Condensed (₹ sign).
Bank / UPI / terms: System Settings → Company profile → Bank & Invoice; HSN: Material Master. Empty values print blank.

**GST registration status (V87).** `companies.gst_registration_status` REGISTERED / UNREGISTERED / PENDING; one rule in
`util/GstRegistration` for onboarding, Platform Admin client edit and company profile: GSTIN required (format checked) only when
Registered, NULL otherwise; older payloads infer the status; an update without GST fields keeps the saved values. Invoices still
print "TAX INVOICE" with the line GST rates for every client (Bill of Supply for unregistered clients is an open decision).

**Trip driver vs Vehicle Master.** The Vehicle Master driver is the lorry's *regular* driver, not a restriction. A trip with another
driver is refused with title `TripService.DRIVER_CONFIRM_TITLE` until the request carries `confirmDriverOverride: true` (the trip
screen asks the user); vehicle and driver must belong to the trip's company; Vehicle Master is never changed by a trip. Payroll and
reports use the trip's driver. A driver login may act (e.g. maintenance request) for Vehicle Master lorries **and** lorries on their
open (Planned / Dispatched) trips (`DriverVehicleAuthorizationService`).

**Custom invoice export.** Invoice List → Custom Excel / PDF: editable amounts for one file only, nothing saved; read-only
`POST /api/v1/exports/invoices/custom` reads official amounts from the database and always prints them next to the adjusted
ones (title / notice row "ADJUSTED amounts").

**Trips (daily work).** Choosing a booking fills the materials still to dispatch with their pending quantity
(`GET /trips/booking-balance/{id}` → `pending` = booked − on active trips, no tolerance). Choosing a vehicle pre-fills its
regular driver. **Complete** opens a dialog for loaded / delivered (same save as Edit; "Complete without quantities" keeps
the old behaviour). Fuel / expense forms fill vehicle + driver from the chosen trip (new entries only).

**Dispatch loads (V90).** One lorry load = one trip. `TripService.planLoads` / `POST /trips/plan-loads` creates one planned
trip per load through `createTrip` (all-or-nothing). `applyBookingLines` refuses the same material twice in a trip
(`TRIP_DUPLICATE_MATERIAL`) and `assertWithinPayload` a load above `vehicles.payload_capacity` in `payload_uom` (`TRIP_OVER_PAYLOAD`).
`booking_details.transport_basis` PER_UNIT (rate × qty) / PER_TRIP (`trip_details.transport_amount`, default the booking rate,
copied to `sales_invoice_details.transport_amount` and added once by `InvoiceTaxCalculator`).

**Customer-paid driver bata (V91).** `trips.customer_paid_bata` — paid by the customer straight to the driver. Printed per
trip under the invoice totals (`SalesInvoicePrintDTO.customerBata`), never in any invoice amount, journal or payroll;
`ExpenseService` refuses an owner DRIVER_BATA expense for such a trip; `TripService` locks it once the trip is invoiced.

**Driver App.** A DRIVER-only login is limited by `DriverScopeAuthorizationManager` (auth, maintenance requests, own payroll
`/driver-payrolls/my`, files, `/driver-app/**`, lookups); `DriverAppService` answers only for the driver linked to the user
(`drivers.app_user_id`). Driver Master creates / resets / disables that login (`DriverService.createLogin` …).

**Role permissions (V92).** `RolePermissionService.MODULES` maps API path prefixes to 16 modules; `actionFor` maps GET → View,
POST → Add (approve / reject / post / pay / cancel / close → Approve; dispatch / complete → Edit), PUT → Edit, DELETE → Delete.
`ModulePermissionFilter` refuses what a saved grid does not allow; a role without rows keeps full access.
Core roles (`SUPER_ADMIN`, `COMPANY_ADMIN`, `DRIVER`) cannot be deleted or deactivated, and roles assigned to active users
cannot be deleted (`RoleService`). Deactivating a user or changing their roles bumps `tokenVersion` (`UserService`).
The `Users & Roles` screen (`user-role-management`) shows error/success toasts, preserves extra roles on multi-role edits,
and reloads `PermissionStore` immediately after saving or resetting permissions. (The legacy `Roles & Matrix` tab is
metadata only — use the `Permissions` tab for enforced rights.)

**Invoices.** A new invoice fills the customer's completed, not-yet-invoiced trips up to the invoice date
(`GET /invoices/billable-lines?customerId=&upTo=`, built by the same code as invoice-from-trip; nothing saved). A trip is
invoiced whole and once: the server refuses an invoice with only part of a trip's materials (`INVOICE_TRIP_PARTIAL`).
Draft invoices: **Edit & PDF** (editor, then the Normal PDF). Row **Custom PDF** (read-only, nothing saved): line table
(`POST /exports/invoices/{id}/custom-lines`) or **Proforma** in the invoice layout titled "PROFORMA INVOICE — NOT A TAX
INVOICE" (`POST /invoices/{id}/proforma-pdf`). The Normal PDF (tax invoice) never prints edited figures.

**Receipts.** The amount received fills the oldest outstanding invoices first until the user edits an allocation
("Allocate oldest first" re-applies). Server validation unchanged.

**Fuel.** `OperationalGuards.assertFuelOdometer`: current below previous refused (save and approve); previous below the
lorry's last reading refused unless an admin confirms a meter reset (`odometerReset`, request only).

**Driver payroll.** Daily pay = slab amount per day (never per trip), from completed trips by the trip's actual driver.
- **Wheel count is mandatory** (V88 + PR #52): vehicles (dialog, quick create, Excel import column) and every slab row.
  Each day is paid once at the highest-paying wheel type driven that day; a trip is paid only from its lorry's wheel
  slabs — missing wheel count / slabs refuse the payroll with what to fix (`PAYROLL_VEHICLE_WHEEL_MISSING`,
  `PAYROLL_WHEEL_SLABS_MISSING`). Old "All vehicles" slabs are not used for new payrolls.
- **Driver Bata**: trips with approved / paid Driver Bata linked to them are left out of daily pay — company setting
  `DRIVER_BATA_EXCLUDES_TRIP` (default true; false = bata is a food allowance). Excluded trips are recorded on the payroll
  (`excluded_trip_*`) and printed on the slip.
- **Pay periods** (V89): `period_from` / `period_to` inside one month (default whole month); active periods of a driver
  never overlap (service check under `pg_advisory_xact_lock`, start-day unique index, check constraint). Trips, bata,
  deduction / posting dates, the slip and the trip-date lock use the period.
- Status flow DRAFT → APPROVED → POSTED → PAID (CANCELLED reverses everything). Salary slip PDF:
  `DriverSalarySlipPdfGenerator` (work summary, earnings | deductions, basic only when > 0, daily trips with trip numbers,
  wheel rate, excluded trips, advance account).

**Platform Admin.** Client limits: plans with a limit = plan + extras (below plan refused); unlimited plans store the
entered number as the client's own cap (0 = unlimited). Every Platform Admin error also pops up as a notification.

**Shared confirmation dialog.** Only `primary` / `danger` / `warning` are styled; any other type falls back to primary
(an `info` type used to give an invisible white button).

**Documentation.** `docs/README.md` indexes every document and says what to update for each kind of change; every PR adds an
entry to `docs/CHANGELOG.md` (PR template checklist).

**Errors.** Business-rule failures throw `exception/BusinessValidationException(title, CODE, message, userAction)` → shown to
users verbatim. Write messages a transport clerk understands ("Customer owes ₹… — collect payment or raise the limit").

**Numbering.** `DocumentNumberService` — sequential per company per financial year, e.g. `INV-2627/00001`.

**Dates.** Transactions may be back-dated but never future-dated; accounting postings validated by
`FinancialYearPeriodValidationService` (open FY, not future). Postings use the document date.

**Accounting (double entry via `JournalVoucherService`, idempotent by reference).** Key accounts: 1000 Cash, 1010 Bank,
1100 Customer Receivables, 1150 Driver Advances, 1200 Spare Parts Inventory, 1210 GST Input, 2000 Accounts Payable,
2050 Driver Salary Payable, 2200 GST Liability, 3900 Opening Balance Equity, 4000 Freight Income, 4900 Driver Recoveries,
5150 Driver Salary, 5400 Repair & Maintenance. Every cancel reverses its postings.

**Approvals.** Documents are Draft/Submitted → Approve/Post (posts to accounts, then locked). Optional maker-checker
`REQUIRE_SEPARATE_APPROVER` (company setting) — ignored when the company has only one active staff login.

**Frontend.** Standalone components with signals; HTTP via `HttpClient` (JWT added by `interceptors/jwt.interceptor.ts`);
shared building blocks: `shared/export-buttons` (Excel/PDF), `shared/attachments-panel`, `shared/entity-photo`,
`shared/master-forms/master-form-dialog` (vehicle/customer create/edit), `shared/bulk-upload/bulk-upload-dialog`.
Menu in `layout/app-shell/app-shell.ts` (see `docs/MENU_STRUCTURE.md`). Show server messages
(`err.error.errors[0] || err.error.message`).

## 4. Business flow & rules decided so far

Masters (branches with GSTIN, materials/quarries, customers + delivery sites, vehicles, drivers, suppliers with credit days)
→ **Booking** (lines in a unit — Unit by default, one unit per material, never converted; approve; credit limit enforced: dues + booking value ≤ limit, 0 = no limit; can be back-dated; auto-COMPLETED
when fully delivered; Close early) → **Trip** (approved booking only; PLANNED → DISPATCHED (vehicle+driver) → COMPLETED;
quantity ≤ booked + tolerance %; weighbridge loaded/delivered, bill on delivered; vehicle with open work order blocked;
locked once invoiced) → **Fuel / Expenses** (approve; link to trip for trip profit) → **Invoice** (from one or many completed
trips of one customer; GST CGST+SGST vs IGST by branch/customer GSTIN state; discount before GST; approve posts) →
**Customer receipt** (allocate to invoices, rest = advance; approve; **Apply advance** later; receipt voucher PDF/print) →
**Driver settlement** (advances; monthly payroll = one slab amount per working day + basic + allowance − deductions −
advance recovery; approve → post → pay; drivers see own slips) → **Reports**.
Maintenance: request → review → approve → work order → parts issued from stock (moving average cost) → complete (parts cost
from inventory; outside cost as Credit supplier bill / Cash / Bank). Stock receipts with payment mode; credit receipts
create supplier bills automatically. Supplier bills/payments with allocation.

Details per area: `docs/ACCESS_CONTROL.md`, `MENU_STRUCTURE.md`, `MAINTENANCE_INVENTORY.md`, `PAYABLES_AND_BILLING.md`,
`REPORTS.md`, `EXPORTS_ATTACHMENTS_PHOTOS.md`, `sales_billing_gst.md`, `trip_planning_dispatch.md`, `driver_management.md`,
and the end-user view in `docs/user-guide/`.

Platform (SUPER_ADMIN): Platform Admin sections (`/platform-admin/<section>`), onboarding creates company + head office +
FY + roles + one COMPANY_ADMIN (+ `SETUP_COMPLETED`), company short name/initials shown in the header, subscription
notice 3 days before the end date and block after it (admin may still log in to renew), temporary passwords must be changed
at first login (admin-chosen onboarding passwords are not forced).

## 5. Features added in this phase (quick index)

| Area | Where |
|---|---|
| Reports hub (40 reports, filters, totals, Excel/PDF) | `service/ReportHubService`, `resources/reports/report-catalog.json` (generated by `tools/reports/generate_catalog.py`, SQL tested with `test_catalog_sql.py`), `components/reports-hub` |
| Exports for list screens | `controller/ExportController`, `service/XlsxExportService`, `util/TablePdfGenerator` |
| Attachments, photos, DB file storage | `service/AttachmentService`, `PhotoService`, `FileStorageService` (files in table `stored_files`) |
| Excel bulk upload (customers, vehicles, drivers, suppliers, materials, spare parts, opening stock) | `service/BulkImportService`, `controller/BulkImportController`, `shared/bulk-upload` |
| Stock valuation & inventory accounting | `service/InventoryValuationService` |
| Payables | `service/PayablesService`, `components/payables-console` |
| Settlement dashboard, apply advance | `CustomerReceiptService.getSettlementDashboard / applyAdvance / applyCustomerAdvances`, `components/payment-details-console` |
| Branch Master, Supplier Master, Dropdown Lists | `components/branch-master`, `supplier-master`, `master-management` (dropdowns) |
| Subscription notice, tenant brand | `AuthService.subscriptionInfo / tenantBrand`, `layout/app-shell` |
| PKC demo data | `tools/demo/seed_pkc_demo.py` (API-based; run once per environment; quantities in Units) |
| Family Expenses (add-on) | `service/FamilyExpenseService`, `controller/FamilyExpenseController`, `components/family-expenses` — `docs/FAMILY_EXPENSES.md` |
| Trip form from booking | `GET /api/v1/trips/booking-balance/{bookingId}?excludeTripId=` (customer, site, per-material booked / moved / remaining — same numbers as the trip save check); trip console fills lines from it |
| Order units of measure | `service/OrderUomService`, `model/CompanyUom`, `/api/v1/uoms/order-units` + `/order-settings`, `shared/order-units`, `shared/uom-label.ts` — `docs/UNITS_OF_MEASURE.md` |

## 6. Open items / next steps

1. **Delete the old GitHub token** used during development (full-account scope) and create a repo-scoped one.
2. Confirm Render deployed the latest `main`; fix or disconnect Vercel.
3. Load PKC demo data in Dev: `python3 tools/demo/seed_pkc_demo.py --url https://<backend>/api/v1 --username <pkc admin> --password <pwd>`.
4. Review customer credit limits (now enforced at booking approval).
5. Native Tamil review of `docs/user-guide/USER_GUIDE_TA.md`.
6. Ideas not built: supplier payment due reminders; trip-wise fuel auto-linking; e-way bill / e-invoice (IRN) integration;
   Bill of Supply for unregistered GST clients; separate weighbridge tonnage on Unit-based trips (today loaded/delivered are
   in the order unit); cross-unit vehicle capacity conversion rule (same-unit payload check `TRIP_OVER_PAYLOAD` is already
   enforced since V90); online subscription payment; add-on price catalogue; downgrade grace mode; email-token self-service
   password reset. *(Note: Platform Admin "force password change" UI already exists in `platform-admin.html`.)*
7. Confirm with PKC whether any real orders were entered before V76 — they were marked Ton (see `UNITS_OF_MEASURE.md`).

## 7. Starting prompt for a new AI session

> This is TransaFlow, a transport ERP (Angular 20 + Spring Boot 3 + PostgreSQL) in Mohanrajmohanms7/Trasport-ERP.
> Read docs/HANDOVER.md first, then the docs it links. Follow the existing patterns (TenantAccessService, BusinessValidationException,
> DocumentNumberService, JournalVoucherService, shared UI components). Every change: new Flyway migration if needed, checks added
> to .ci/smoke.sh, PR to main with a green "verify" run, user guide (EN + TA) updated when behaviour changes.
