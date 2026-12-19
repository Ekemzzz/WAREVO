# WAREVO

**General Inventory Management System** — a web app for tracking products, stock
levels, suppliers, purchase orders and movements, built with React and Supabase.
Sales, reports, an alert feed and a team roster sit on top of the same registers,
and the workspace settings decide how every one of them is printed and who may
write to it.

## Tech Stack

| Concern          | Library                              |
| ---------------- | ------------------------------------ |
| UI framework     | React 19 (JavaScript, no TypeScript) |
| Build tool       | Vite                                 |
| Styling          | Tailwind CSS v4 (`@tailwindcss/vite`) |
| Animation        | Framer Motion                        |
| Charts           | Recharts                             |
| Backend / DB     | Supabase (PostgreSQL, Auth, Storage) |
| Routing          | React Router v7                      |
| Icons            | lucide-react                         |

## Prerequisites

- **Node.js 20.19+** (22+ recommended) and npm 10+

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional at first — app runs in demo mode)
Copy-Item .env.example .env   # PowerShell  (cp .env.example .env on macOS/Linux)
# then set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env

# 3. Start the dev server
npm run dev                   # → http://localhost:5173
```

## Scripts

| Command           | Purpose                                  |
| ----------------- | ---------------------------------------- |
| `npm run dev`     | Start Vite dev server with HMR           |
| `npm run build`   | Production build to `dist/`              |
| `npm run preview` | Serve the production build locally       |

## Environment Variables

Defined in `.env` (git-ignored); template lives in `.env.example`.

| Variable                 | Required | Description                                    |
| ------------------------ | -------- | ---------------------------------------------- |
| `VITE_SUPABASE_URL`      | Yes*     | Supabase project URL (Dashboard → Settings → API) |
| `VITE_SUPABASE_ANON_KEY` | Yes*     | Supabase anon/public API key                    |
| `VITE_SUPABASE_STORAGE_BUCKET` | No | Storage bucket (used in later steps)            |

\* Until these are set, `src/lib/supabase.js` exports a `null` client and the
sidebar shows **“Supabase not configured”** — the UI scaffold runs fully in demo mode.

## Project Structure

```
warevo/
├── public/                  # Static assets (favicon)
├── src/
│   ├── assets/              # Images, fonts bundled with the app
│   ├── components/
│   │   ├── categories/      # CategoryCard, CategoryForm, CategoryProductsDialog,
│   │   │                    #   CategoryDeleteDialog (reassign/remove strategies)
│   │   │                    #   + barrel
│   │   ├── common/          # Reusable UI: Button, Input, Textarea, Select,
│   │   │                    #   SearchInput, Card, Badge, StatusBadge, Tabs,
│   │   │                    #   Toggle, Avatar/Thumb, ProductCell, Dropdown,
│   │   │                    #   Modal, ConfirmDialog, Spinner, Skeleton,
│   │   │                    #   EmptyState, DateRangeFilter (shared date window)
│   │   │                    #   (+ barrel index.js — import from here)
│   │   ├── dashboard/       # StatCard, SalesOverviewChart, StockTrendChart,
│   │   │                    #   CategoryDonut, StockLevelCard, BestSellersCard,
│   │   │                    #   RecentlyAddedProducts, LowStockProducts,
│   │   │                    #   RecentActivity, InventoryTable,
│   │   │                    #   DashboardSkeleton, chartTheme.jsx
│   │   ├── documents/       # OrderDetail + DocumentStatus (sales & purchase docs)
│   │   ├── movements/       # MovementForm, MovementDetail, movementColumns
│   │   │                    #   (buildMovementColumns), movementMeta
│   │   │                    #   (type badges, quantity, balance shift) + barrel
│   │   ├── notifications/   # notificationMeta (icons, tones, state chips),
│   │   │                    #   NotificationRow, NotificationStats, InboxList,
│   │   │                    #   NotificationTypeChips, notificationColumns
│   │   │                    #   (buildNotificationColumns), NotificationSkeleton + barrel
│   │   ├── products/        # ProductForm, ProductImageField, ProductDetail,
│   │   │                    #   productColumns (buildProductColumns) + barrel
│   │   ├── purchases/       # PurchaseForm, ReceiveForm, SupplierForms (pay/cancel),
│   │   │                    #   PurchaseOrder (the order sheet), purchaseColumns
│   │   │                    #   (buildPurchaseColumns), purchaseMeta (badges) + barrel
│   │   ├── reports/         # ReportControls, SummaryCards, ReportTiles, GaugeCluster,
│   │   │                    #   ReportCharts, RankCharts, OverviewSection, SalesSection,
│   │   │                    #   PurchasesSection, InventorySection, ProductPerformance,
│   │   │                    #   MovementSection, ProfitabilitySection, ReportSkeleton,
│   │   │                    #   ReportDocument (paper), reportMeta (shared pieces) + barrel
│   │   ├── sales/           # SaleForm, SaleReceipt, PaymentForm, RefundForm,
│   │   │                    #   saleColumns (buildSaleColumns), saleMeta
│   │   │                    #   (method/channel/status badges) + barrel
│   │   ├── settings/        # ProfileForm, RegionalForm, AlertRoutingCard, LogoCard,
│   │   │                    #   AccountCard, ChangeLog + SettingsSummary (ChangeLog.jsx),
│   │   │                    #   SettingSection/FormFooter (meta.jsx) + barrel
│   │   ├── suppliers/       # SupplierCard, SupplierForm, SupplierDetail,
│   │   │                    #   DeleteSupplierDialog (reassign/deactivate),
│   │   │                    #   supplierColumns (buildSupplierColumns),
│   │   │                    #   supplierMeta (status, delivery, gaps) + barrel
│   │   ├── table/           # DataTable (presentational), RecordTable (toolbar,
│   │   │                    #   filters, selection, sorting, pagination)
│   │   ├── team/            # TeamStats, memberColumns (buildMemberColumns), meta
│   │   │                    #   (role/status/capability bars), InviteDialog, InvitesPanel,
│   │   │                    #   ChangeRoleDialog, PermissionsDialog, RolePicker,
│   │   │                    #   RolesExplainer, MemberDetail, ActivityFeed + barrel
│   │   └── layout/          # AppShell, Sidebar, Topbar, NavItem (nav rows),
│   │                        #   PageContainer (routed content), GlobalSearch,
│   │                        #   UserDropdown, NotificationDropdown, LogoutDialog,
│   │                        #   PageHeader
│   ├── config/              # constants.js, navigation.js (single source of
│   │                        #   truth for routes + sidebar links)
│   ├── context/             # AppProviders + ToastContext (useToast) +
│   │                        #   InboxContext (useInbox — unread notifications)
│   ├── data/                # mockData.js — demo records until services land
│   ├── hooks/               # Shared hooks (useDebounce, useDashboard,
│   │                        #   useProducts, useCategories, useMovements,
│   │                        #   useSales, usePurchases, useSuppliers, useReports,
│   │                        #   useNotifications, useSettings, useTeam, useActor, ...)
│   ├── lib/                 # supabase.js — the configured Supabase client
│   ├── pages/               # Route-level components, one per module
│   ├── router/              # AppRouter.jsx, ProtectedRoute.jsx (session + reach)
│   ├── services/            # Data layer — one service per domain; the ONLY
│   │                        #   place that queries Supabase
│   ├── utils/               # cn.js, format.js, date.js, movements.js,
│   │                        #   sales.js, purchases.js, suppliers.js, reports.js,
│   │                        #   notifications.js, team.js (roles, capabilities,
│   │                        #   guards), settings.js (currencies, zones, validation),
│   │                        #   emitter.js (pure helpers)
│   ├── index.css            # Tailwind v4 entry + @theme design tokens
│   ├── App.jsx              # Renders the router
│   └── main.jsx             # Entry: BrowserRouter + providers + mount
├── supabase/
│   └── migrations/          # Postgres schema + RLS (notifications; businesses,
│   │                        #   business_members and the membership-backed scope)
├── .env.example             # Template for environment variables
├── index.html
├── package.json
└── vite.config.js           # React + Tailwind plugins, `@` → src alias
```

### Architecture Conventions

- **Routing & navigation from one config** — add a module by creating its page
  in `src/pages/` and appending an entry to `src/config/navigation.js`. The
  sidebar and router both derive from it, so they can't drift apart.
- **Service layer** — pages never import the Supabase client directly; they call
  functions in `src/services/`. This keeps queries centralised and testable.
- **Path alias** — import with `@/...` (maps to `src/`) instead of `../../..`.
- **Styling** — Tailwind utilities only; brand colors are tokens in
  `src/index.css` under `@theme` (`bg-base`, `bg-card`, `border-edge`,
  `text-ink`, `text-mute`, `accent`, `teal`, ...).
  Use the `cn()` helper for conditional classes.
- **List pages go through `RecordTable`** — search, filters, bulk selection and
  pagination are owned by that component so every module table looks and
  behaves identically. The search term is mirrored to `?q=` in the URL, so any
  filtered list is linkable (`/products?q=Alpine%20Down%20Jacket`) and
  `GlobalSearch` results deep-link straight into them.
- **The shell is composed, not monolithic** — `AppShell` = `Sidebar` + `Topbar`
  + `PageContainer`; header panels (`GlobalSearch`, `UserDropdown`,
  `NotificationDropdown`) and nav rows (`NavItem`/`NavAction`) are separate
  components reused by the desktop rail and the mobile drawer.
- **Animation** — Framer Motion powers page transitions (PageContainer), the
  collapsible rail and mobile drawer (Sidebar), Modal, Dropdown, toasts, the
  Tabs sliding pill and the stat-card stagger.
- **Auth seam ready** — `src/router/ProtectedRoute.jsx` now answers three questions
  before a page renders: is a workspace attached to this session, does the roster hold
  an active membership row for the address in use, and does that row carry what the
  route asks for. A refusal is a screen that names the rule and offers the way out, not
  a silent redirect or a page of zeros. `config/navigation.js` declares no `requires`
  today: Settings and Team are read by every member and refuse their writes deeper down,
  which is the bar for shutting a route on a capability.
- **Dashboard figures are derived, never stored** — no card, chart or badge owns
  a number. `src/services/dashboardService.js` turns demo records into a
  snapshot of plain figures; `useDashboard` resolves it; the cards are
  presentational. Swapping to Supabase means changing that one file.
- **One live catalog, owned by a service** — `productsService` holds the working
  product list; `dashboardService` reads it through `getCatalog()` instead of the
  raw records, so a SKU added on the Products page moves the dashboard KPIs,
  stock tiers and category shares too. No page keeps its own copy.
- **One business per session** — `src/services/sessionService.js` is the only
  place that answers “who is signed in”, and `categoriesService` filters every
  read and guards every write by `businessId`, so tenant scoping is a property of
  the data layer rather than a promise the UI makes. Since the team step, belonging to
  a business is a **row** in `business_members` matched on the signed-in address, not a
  claim the request makes about itself: `current_business_id()` in the migration resolves
  through an active membership, so every policy ever written against it — the notifications
  inbox included — became a real membership check on redefinition.
- **A permission is stated once and enforced three times** — `src/utils/team.js` holds the
  role bundles and the `can*` guards, the services refuse the call with a `PermissionError`
  carrying the same sentence, and `supabase/migrations/20261213120000_team_and_settings.sql`
  repeats the rule as row level policies plus the `guard_membership_change()` and
  `guard_business_identity()` triggers. The UI never hides a control it is refusing: it
  leaves it on screen and prints the reason, because a hidden button is the one check a
  determined user can step around.
- **Dependencies point one way** — `categoriesService` and `dashboardService` both
  read `productsService`; the reverse never happens. Instead of importing the
  category master, `productsService` asks for it through
  `registerCategorySource(getter)`, which keeps the product picker in sync with
  renames and deletes without a cycle. `salesService` hands its rows over the same
  way with `registerSaleSource(getter)`, so sell-through and the dashboard revenue
  follow a recorded sale while `productsService` still knows nothing about invoices.
  `purchasesService` sits on the same kind of seam: it reaches the shelf only through
  `postStockMovements`, and it takes the supplier master through
  `registerSupplierSource(getter)`, which `suppliersService.publish()` fills at load —
  so the register names a directory row without importing the service that owns it.
- **Stock quantities move only through the ledger** — `postStockMovement` is the single
  code path that changes an on-hand figure, and it writes the movement row in the same
  call. No page, form or service edits a quantity on a product record; the product form
  shows the number read-only and points at the Stock Movements page, and the ledger is
  append-only, so a wrong entry is corrected by a reversal rather than an edit.
  A purchase order is a document, not a quantity: only booking a delivery reaches the
  ledger, which is what makes a repeated status change harmless.
- **A multi-line write is all of it or none of it** — `postStockMovements(plans)` is what
  both multi-line documents write through: a sale issues its units, a goods receipt books
  them in, and the helper validates and balances every line against a running stock map
  before opening the ledger, so an order that oversells one SKU — or names one that has
  since been deleted — is refused without any other line moving either. The failure comes
  back as one error keyed per line, the same shape `RecordTable` forms already render.

## Dashboard

`src/pages/DashboardPage.jsx` renders six KPI cards (Total Products, Total
Inventory Value, Low Stock Items, Out of Stock Items, Total Sales, Total
Purchases), three charts (Sales Overview, Inventory Movement, Product Category
Distribution) and five sections (Best Sellers, Stock Levels, Low-Stock
Products, Recently Added Products, Recent Activity) above the inventory table.

**Data flow**

```
src/data/mockData.js        record-level history: 48 products, 158 sales,
        ↓                     50 purchase orders, movements, activity
src/services/productsService.js   getCatalog() · getLedger() · getSaleRecords()
        ↓                     the live copies — Sales registers its rows here
src/services/purchasesService.js  getPurchases() · supplierBySku()
        ↓                     the live buying register: the spend and unit cards read
                              it, and a low-stock card asks it who supplies the SKU
src/services/dashboardService.js
        getDashboardSnapshot(range) → { range, granularity, generatedAt,
                                        kpis, catalog, salesSeries,
                                        movementSeries, stockTiers,
                                        categories, lowStock, recentlyAdded,
                                        bestSellers, activity }
        fetchDashboardSnapshot(range) → the same shape behind a Promise
        ↓
src/hooks/useDashboard.js   { status, data, error, reload }  (loading/ready/error)
        ↓
DashboardPage → presentational cards in src/components/dashboard/
```

- **Date ranges** — `7 / 30 / 90` days and `12 months`, kept in the URL
  (`/?range=90`) so a view is linkable and survives a reload. Ranges of 45 days
  or fewer bucket by day, longer ones by calendar month, and the buckets are
  clamped to the KPI window — summing a chart reproduces the headline figure.
- **Comparisons** — deltas compare the range with the equally long window
  before it. When that window holds no records, the service returns `null` and
  the card simply omits the pill instead of inventing one.
- **States** — `DashboardSkeleton` mirrors the real layout while loading
  (`aria-busy`, pulse blocks), `EmptyState` covers a failed fetch (with Retry),
  an empty catalog and every empty list or chart inside a card.
- **Formatting** — components call `src/utils/format.js`
  (`formatCurrency`, `formatCurrencyWhole`, `formatCompactCurrency`,
  `formatNumber`, `formatPercent`, `formatDelta`, `formatDate`). An explicit code
  passed by the caller wins, then the workspace's own choice — published through
  `sessionService.getBusinessProfile()` once the Settings step registered it — and
  only then `src/config/constants.js`. The service returns numbers only.
- **Chart chrome** — `src/components/dashboard/chartTheme.jsx` holds the shared
  axis, grid, tooltip, series-colour and `ChartLegend` pieces, so the Reports
  page and the dashboard read as one analytics surface.

## Products

`src/pages/ProductsPage.jsx` lists the catalog with the nine columns the module
needs (image + name, SKU, category, cost price, selling price, margin,
available quantity, stock status, last modified, actions), the full
add/edit/delete/view lifecycle and a search-and-filter toolbar.

**Data flow**

```
src/data/mockData.js        48 seed products + sales + stock movements
        ↓
src/services/productsService.js
        getCatalog() / fetchProducts()  → { rows, facets, insights, ledger }
        createProduct / updateProduct / deleteProducts   (writes + validation)
        summarizeProducts(rows)  → figures for the four stat cards
        ↓
src/hooks/useProducts.js    { status, data, error, busy, reload, create,
                              update, remove }
        ↓
ProductsPage → ProductForm / ProductDetail / buildProductColumns
```

- **Reusable pieces** — `src/components/products/` holds the product form
  (`ProductForm`, all nine spec fields plus variant and location), the image
  field (`ProductImageField`: file picker capped at 1.5 MB, or a direct URL),
  the detail sheet (`ProductDetail`: stock figures, sell-through, pricing,
  recent ledger) and `buildProductColumns({ onView, onEdit, onDelete })`, which
  any page can use to list SKUs. The form is presentational — the page owns
  values, errors and submission.
- **Sorting & page size** — declared on the shared table layer, not per page.
  A column sets `sortable`, and `sortValue(row)` when the visible cell is
  formatted (`$34.50`) or derived (margin, status rank). `RecordTable` sorts the
  *filtered* set, `defaultDir: 'desc'` puts big numbers first, and blanks always
  land last. The footer `Select` changes page size; both reset to page 1.
  `DataTable` renders the headers and the control, and stays usable without
  either (dashboard, reports).
- **Validation** — `validateProduct` returns a `{ field: message }` map (name,
  SKU pattern, unique SKU, category, location, prices, whole quantities,
  threshold, image URL) and the writes throw it as `ProductValidationError`, so
  the page highlights the fields and warns "Nothing was saved yet" instead of
  half-applying a record.
- **States** — the table is replaced by `SkeletonStatCard`/`SkeletonTable`
  (`aria-busy`) while loading, a retryable `EmptyState` covers a failed fetch and
  an empty catalog, dialogs lock and spin (`busy`) for the 650 ms write, and
  every outcome reports through `useToast` (`success`/`warning`/`danger`).
- **Confirmation** — deletes route through `ConfirmDialog`, which names the SKU
  and takes `busy` + `deferClose` so the dialog waits for the write instead of
  closing on click; it reads the row from the handler argument (or `rowsRef` for
  bulk) rather than a captured array. Bulk selection deletes in one pass.
- **Stock status is computed** — `out` / `low` / `in` derive from quantity
  against the product's own `reorderPoint` (`stockThreshold` = 15 as the
  default), never from a stored label, so editing a threshold reclassifies the
  row and the stat cards immediately.

## Categories

`src/pages/CategoriesPage.jsx` manages the category master for the signed-in
business: create, edit, archive/restore, delete, search across name/code/
description/sub-categories, the products that belong to each category, and a live
product count on every card.

**Data flow**

```
src/data/mockData.js        6 seed categories + currentUser.business
        ↓
src/services/sessionService.js   getCurrentBusiness / requireBusiness /
                                 belongsToCurrentBusiness        ← auth seam
src/services/categoriesService.js
        fetchCategories() → { rows, business, scopedOut, facets, integrity }
        createCategory / updateCategory / setCategoryStatus / deleteCategory
        planDeletion(id) → what a delete would actually touch
        summarizeCategories(rows) → figures for the four stat cards
        ↓
src/hooks/useCategories.js  { status, data, error, busy, reload, create,
                              update, setStatus, remove }
        ↓
CategoriesPage → CategoryCard / CategoryForm / CategoryProductsDialog /
                 CategoryDeleteDialog
```

- **Owned by the business** — the service keeps one master and every entry point
  goes through `ownedRows()`/`findOwned()`, so a category from another business
  cannot be listed, planned, edited, archived or deleted (each throws). One seed
  row is deliberately filed under a foreign `businessId` to prove the filter
  rather than assert it, and the page states openly how many rows are hidden.
- **Counts are derived** — `products`/`stockValue` columns from mock data are
  dropped on load. Each card's products, units, stock value, retail value and
  low/out figures are summed from the live catalog through `productsService`, and
  `useCategories` re-reads the rows after every write, so renaming or reassigning
  updates several cards at once and can never disagree with the Products table.
- **Deletion is a decision, not a click** — `planDeletion()` runs before the
  dialog opens and reports how many SKUs, units and how much value sit in the
  category. `CategoryDeleteDialog` then leaves confirm disabled until the user
  picks a strategy: move the products into one of *their own active* categories,
  or delete them too — which additionally requires typing the category name.
  `deleteCategory(id)` re-checks the live catalog even when called directly, and
  throws `CategoryInUseError` rather than orphan a SKU. An empty category needs no
  strategy.
- **Renaming keeps the catalog consistent** — `updateCategory` re-files every
  product filed under the old name (`moved` tells the page how many), and
  `registerCategorySource` publishes the live names so the product form picker and
  the Products category filter drop a name the moment it is renamed or deleted.
  `validateProduct` refuses a category this business does not have.
- **Reusable pieces** — `src/components/categories/` holds the tile, the form
  (presentational like `ProductForm`: the page owns values, errors and submit),
  the read-only product listing that totals a category and hands off to
  `/products?q=…`, and the delete dialog.
- **States** — tile-shaped skeletons while loading, a retryable `EmptyState` for a
  failed fetch, distinct empty states for “no categories yet” and “nothing matches
  this search”, `busy` locking every dialog through the 600 ms write, and a toast
  for each outcome — including the strategy that was chosen. The toolbar mirrors
  the term to `?q=`, so a filtered grid is linkable like every `RecordTable`.

## Stock Movements

`src/pages/StockMovementsPage.jsx` is the audit trail behind every on-hand figure in
the app: one append-only ledger of receipts, issues, adjustments, damage write-offs,
returns and transfers, with the stat cards, type tabs, search, product/user/location
filters, a date window and a detail sheet for a single entry.

**Data flow**

```
src/data/mockData.js        15 seed movements + the product rows they act on
        ↓
src/services/productsService.js   owns both sides of the invariant
        postStockMovement(input)  → the ONLY path that changes a quantity: validates,
                                    applies the balance, appends the row in one call
        getLedger() / findMovement(id) / hasMovementRef(ref)
        createProduct / updateProduct / deleteProducts / deleteProductsByCategory
                                    → stamp opening balances and write-offs instead of
                                      editing a number quietly
        ↓
src/services/movementsService.js  the page-facing API over that ledger
        fetchMovements() → { rows, products, facets, productById, users, locations,
                             me, myRole, business }
        recordMovement(input) → { movement, product }   (validate, then post)
        reverseMovement(id)   → the opposite entry, linked by `reverses`
        validateMovement / summarizeMovements / withinRange / locationLabels
        ↓
src/utils/movements.js      the shared vocabulary: MOVEMENT_TYPES, projectStockChange,
                            reversalOf, movementDelta, locationOf (pure, no imports)
        ↓
src/hooks/useMovements.js   { status, data, error, busy, reload, record, reverse }
        ↓
StockMovementsPage → MovementForm / MovementDetail / buildMovementColumns
```

- **Six types, one definition** — `MOVEMENT_TYPES` in `src/utils/movements.js` is where a
  type is described once: its label, what one unit does to the balance (`in`/`return`
  +1, `out`/`damage` −1, `adjust`/`transfer` 0), whether the counter chooses the
  direction (a cycle count can go either way), whether units change location instead of
  condition, and the reference prefix the ledger stamps (`RC`, `ISS`, `ADJ`, `DMG`,
  `RET`, `TR`). The form cards, the tabs, the badges and the columns all read from it, so
  a seventh type is one entry rather than six edits. `src/services/movementsService.js`
  re-exports it, and the dependency runs one way — movementsService reads
  productsService, never the other way round.
- **Every entry carries the eight fields** — product (name and SKU), movement type,
  quantity, previous quantity, new quantity, reason, the date and time the service
  stamped, and the user responsible; the detail sheet adds who recorded it and the
  business the row is filed under. `previousQuantity` is read from the catalog *inside*
  the write, so it cannot disagree with the balance it changed. In the table the pair
  renders as `228 → 225` beside the signed delta, and the timestamp is stamped rather
  than typed — the form has no free-text date field.
- **No silent quantity change** — `updateProduct` refuses a different quantity and
  re-applies the stored figure even when a caller posts one, and the edit form renders
  the field read-only with a link to `/stock-movements?record=<SKU>` that opens the
  movement form with that product already picked. A new SKU still takes an initial
  quantity, but it is booked as an opening-balance movement, and deleting a stocked SKU
  writes its units off in the ledger — the same on a category delete with the *delete the
  products too* strategy, where the toast quotes the units and the reference.
- **The ledger refuses what the shop cannot do** — issuing more than is on hand,
  adjusting to a negative, transferring from a location the SKU is not at, reusing a
  reference or naming a product outside the business are rejected in `validateMovement`
  before anything is written, and come back as `MovementValidationError` with a message
  per field (`Only 42 on hand — 900 units would take PRB-9001 below zero`). The form
  previews `38 → 45` while typing and warns inline, so a refusal never arrives as a
  surprise; nothing is half-posted.
- **Corrections are reversals** — there is deliberately no `updateMovement` or
  `deleteMovement`. Reversing `ISS-0001` posts the opposite entry (same quantity, its
  `reverses` field naming the original) and leaves the first row exactly as it was
  posted; the confirmation states which type will be created rather than which one is
  being undone. Entries the catalog itself stamped — opening balances and write-offs —
  cannot be reversed by hand, and both the button and the detail say the way to correct
  one is the Products page.
- **Filters compose, and the window is honest** — the type tabs count the rows inside the
  current date window, the toolbar selects and the search box narrow what is left, and
  `?q=` stays mirrored in the URL so a filtered ledger is linkable like every
  `RecordTable`. The quick chips (Today, 7/30/90 days) set the same window the from/to
  inputs edit and light up only while it matches, and the subtitle prints the range in
  effect instead of implying one.
- **Multi-location ready** — a transfer picks a source and a destination from the
  warehouses `movementsService.getLocationOptions()` reads, leaves the total untouched
  and moves the SKU's home location, while `locationLabels()` returns both ends so the
  filter, the row and the detail can show them. The catalog still keeps one home
  location per SKU, the list itself is demo data rather than a register anyone manages —
  Settings says so in its own disclosure — and the ledger's footnote repeats it rather
  than pretending otherwise.
- **Derived figures, live everywhere** — the four cards (Ledger Entries, Units Received,
  Units Issued, Net Movement) are counted from the rows in the table, and the footnote
  reports how many entries the catalog stamped itself. `dashboardService` counts movements
  in its range from `getLedger()` and `GlobalSearch` searches the same rows, so a posted
  movement moves the dashboard KPI and the header search without a reload.
- **States** — stat-card and table skeletons (`aria-busy`) while the ledger loads, a
  retryable `EmptyState` for a failed read, a distinct empty-ledger state that offers the
  first movement, `busy` locking the form through the 650 ms write, and a toast for every
  outcome that quotes the reference and the new balance.

## Sales

`src/pages/SalesPage.jsx` is the counter: the invoice register with its four money cards,
payment-status tabs, search, product/customer/channel/method/balance filters, the shared
date window and the receipt a sale produces. Recording a sale is the one action in the app
that touches three stores at once — the invoice, the on-hand figure and the stock ledger —
so the module is built around that write rather than around a form.

**Data flow**

```
src/data/mockData.js        seed invoices, restated into the row shape `snapshot()` writes
        ↓
src/services/productsService.js   still the only thing that changes a quantity
        postStockMovements(inputs) → every line planned, then applied
        registerSaleSource(getter) → the read seam back to the register
        deriveInsights / dashboard snapshot → count the sale lines they were handed
        ↓
src/services/salesService.js      the page-facing API over the register
        fetchSales() → { rows, products, facets, ranges, me, business, nextInvoice }
        createSale(input) → { sale, movements, products, nextInvoice }
        recordPayment(input) → { sale }          refundSale(id, input) → { sale, movements, … }
        validateSale / previewSale / summarizeSales / buildReceipt / describeSale
        getSales() / getSale() / getSalesForProduct(sku) / salesWithin(window)
        ↓
src/utils/sales.js          the money vocabulary: PAYMENT_METHODS, PAYMENT_STATUSES,
                            SALE_CHANNELS, breakdown, statusOf, retained, changeDue,
                            demandBySku (pure, no imports)
        ↓
src/hooks/useSales.js       { status, data, error, busy, reload, create, pay, refund }
        ↓
SalesPage → SaleForm / SaleReceipt / PaymentForm / RefundForm / buildSaleColumns
```

- **The invoice and the stock are one operation** — `createSale` validates, then calls
  `postStockMovements` with one issue plan per line, and only appends the invoice once every
  unit has actually left the shelf. The invoice keeps the references it consumed
  (`movementRefs`) and the per-line balance pair (`stock`), so the receipt can print the
  exact ledger entries that backed it; a movement reason reads
  `Sold on SO-2313 · Alpine Outfitters (3 units)`. Nothing is half-filed: if the ledger
  refuses, the register is untouched and the form still holds the order. This is the shape a
  `record_sale(...)` Postgres function takes over in the persistence step — one RPC call
  where `postStockMovements` plans against a `SELECT … FOR UPDATE` balance.
- **Overselling is refused twice, and early** — `SaleForm` runs the same `previewSale` the
  write runs, so the line shows `3 requested — only 2 of MRP-0991 on hand` and the block
  under the lines lists every shortfall while typing; `validateSale` then refuses it again
  server-side (`2 units of MRP-0991 on this order — only 1 on hand`) because the shelf can
  change between opening the form and saving it. A refusal is one error per line, and the
  good lines are never filed on their own.
- **Four numbers, not one** — `tendered` is what the counter was handed, `amountPaid` what
  stays against the invoice, `change` what went straight back and `returned` what was later
  given up. Only the second counts as collected, so the books can never show more money in
  than was sold. Cash overpays and returns change; a card or transfer overpayment stays as
  credit, which `changeDue()` and `retained()` encode once for both the form preview and the
  write.
- **Payment status is derived, never typed** — there is no status field on the form. The
  tabs, the badge and the register all read `statusOf({ total, amountPaid, refunded })`, so
  `Paid` cannot be claimed on an invoice that has not been paid, and booking the balance
  settles it on its own.
- **A refund is an action, not an edit** — `refundSale` refuses to run without a reason for
  the audit trail, posts one `return` movement per line that is still in the catalog, books
  the money as given back (`returned`) or written off (`writtenOff`), and rewrites the row
  *in place* — a refund is a fact about the past, not a new order. The original issues stay
  in the ledger exactly as posted, and the receipt prints both sides. Where a SKU has been
  deleted since, the row says the units could not go back rather than inventing a balance.
- **The receipt is an object** — `buildReceipt(row, { business })` returns the document and
  `SaleReceipt` renders it without computing a figure, so the printed copy, a CSV export and
  the screen agree. Gaps are printed as gaps (`Method not recorded`, an unaudited seed line,
  the `unreconciled` difference between a total and its lines) instead of being filled with
  the current user or today's date. `src/index.css` carries a print-only block that hides the
  shell and releases the dialog's scroll box, so `Print` gives paper rather than a dark
  screenshot, and every receipt states *Recorded for the books — no payment was processed by
  this system.*
- **Filters compose, and the window is shared** — the tabs count the rows inside the current
  window, the five toolbar selects and the search box narrow what is left, and `?q=` mirrors
  the term so a filtered register is linkable. `?sell=<SKU>` opens the order form with that
  product already on line one, exactly as `?record=<SKU>` does on the ledger, and the
  receipt's movement references jump to `/stock-movements?q=ISS-…`. The date chips are now
  `src/components/common/DateRangeFilter.jsx`, used by Sales and Stock Movements alike.
- **Live everywhere** — the four cards (Revenue, Sales Orders, Collected, Outstanding) come
  from `summarizeSales` over the rows in the table, with no invented comparison: captions
  quote the margin, the unit count, the settled invoices and the largest order. A saved sale
  patch-updates the register, the catalog quantities and the facets in `useSales` without a
  refetch, and the same row moves the dashboard revenue, the product sell-through and
  `GlobalSearch`, which reads `getSales()`.
- **States** — skeleton cards and table while the register reads (500 ms), `busy` locking the
  form through the 650 ms write, a retryable `EmptyState` for a failed read, a distinct
  empty-register state that offers the first sale, inline field errors on a refusal, and a
  toast for every outcome that quotes the invoice and what happened to the stock.

## Purchases

`src/pages/PurchasesPage.jsx` is the buying register: the orders with their four spend
cards, goods-status tabs, search, supplier/product/payment/delivery/value filters, the
shared date window and the order sheet a purchase produces. Its organising rule is the
mirror image of Sales — **an order is a document, a delivery is a fact**. Drafting,
placing, paying or cancelling changes no on-hand figure; the one action that does,
`receivePurchase`, books the units through `productsService` like every other stock change
in the app and writes the movement records the order can be audited against.

**Data flow**

```
src/data/mockData.js        50 seed orders + the supplier master, normalised into the
        ↓                     row shape `snapshot()` writes
src/services/productsService.js   getCatalog() for cost and stock read-back
        postStockMovements(plans) → the only thing that puts units on the shelf
        ↓
src/services/purchasesService.js  the page-facing API over the register
        fetchPurchases() → { rows, products, suppliers, facets, ranges, me, business, nextPo }
        createPurchase / updatePurchase / placePurchase → the order row
        receivePurchase(id, input) → { purchase, grn, units, movements, products,
                                       outstanding, complete, status, statusLabel }
        recordPayment(id, input)   cancelPurchase(id, { reason }) → { purchase, landed, owed, expected }
        validatePurchase / validateReceipt / validatePayment / previewPurchase
        receiptPlan / outstandingAllocation / purchaseForm / buildPurchaseDocument
        summarizePurchases(rows) / describeOrder / isOverdue / daysLate
        getPurchases / getPurchase / purchasesForSku / purchasesForSupplier / purchasesWithin
        getSuppliers / supplierBySku / registerSupplierSource(getter)
        ↓
src/utils/purchases.js      the buying vocabulary: PURCHASE_STATUSES, PURCHASE_MONEY_STATES,
                            poTotals, goodsStatusOf, outstandingUnits, receiptProgress,
                            shortfallByLine, canReceive, isPlaced (pure, no service imports)
        ↓
src/hooks/usePurchases.js   { status, data, error, busy, reload, create, edit, place,
                              receive, pay, cancel }
        ↓
PurchasesPage → PurchaseForm / ReceiveForm / PaySupplierForm / CancelOrderForm /
                PurchaseOrder (the order sheet) / buildPurchaseColumns
```

- **Two clocks on one row** — the goods (`Draft → Ordered → Partially received → Received`,
  `Cancelled`) and the money (`Unpaid / Partially paid / Paid`, plus `Not on file`), and
  neither one is a field on a form. `goodsStatusOf()` derives the goods state from the
  receipt events and `moneyState()` the money state from total against amount paid, so
  `Received` cannot be claimed while units are still expected and `Paid` cannot be claimed
  on a bill that has not been settled. A seed row's own claim is kept as `claimedStatus`,
  and `statusRestated` marks the two orders where the arithmetic overruled it.
- **A second click cannot re-book the crate** — protection is structural rather than a
  flag. Each delivery appends a receipt event holding its own per-line quantities, a line's
  received total is the sum of those events, and `outstandingUnits(lines, carriedReceived)`
  is the only headroom a receipt may fill: `validateReceipt` refuses a line above its cap
  (`MRP-1042 has 8 ordered and 8 already booked — at most 0 more can come in on this line`)
  and a complete order is refused whole (`PO-119 is fully received — all 18 units are
  already booked into stock, so nothing was moved`). Nothing in the module has a *received*
  input, and the Receive action disappears with the headroom, so a repeated status update
  appends no receipt, posts no movement and leaves the shelf where it was.
- **Receiving is one unit of work** — `receivePurchase` validates, plans one inbound
  movement per line, calls `postStockMovements()`, and only then files the receipt with its
  goods-receipt note and the references it consumed. The reason carries the trail back to
  the document: `Received 8 × MRP-1042 on PO-119 from Coastline Footwear Co (GRN-119-1)`,
  and the order sheet links each entry to `/stock-movements?q=RC-…`. A GRN is unique per
  order (`… is already booked on this order`) and deliberately not the ledger's own ref,
  which has to stay unique across the business. A delivery can be dated back, but not
  before the order it delivers and not into the future.
- **The write is all of the delivery or none of it** — every line is measured against
  running balances before the ledger is opened, so an order with one product that has since
  left the catalog books nothing at all: no receipt, no movements, and the sibling line's
  on-hand figure untouched. That shape is the future `receive_purchase(...)` RPC — receipts,
  receipt lines, movements, the status bump and the quantity bump in one transaction with a
  `SELECT … FOR UPDATE` per product, so two clerks receiving the same crate cannot both book
  it. The ordering here is already that shape, so the swap is a body change.
- **An order closes to re-lining at its first receipt** — those landed units are tied to the
  lines that booked them, so `validatePurchase` refuses an edit once anything has arrived
  (`PO-119 already has 8 units received — the lines cannot be re-cut once goods have
  landed`), and refuses a cancelled order outright. Money is protected the same way: a
  deposit is a real event, so an edit that would reinterpret it against a new total is
  refused rather than quietly re-flowed. PO numbers come from the register (`PO-119`), and a
  supplier's own invoice reference already filed on another order is refused — the double
  entry that is otherwise easiest to make.
- **Payments are entries, not a checkbox** — `recordPayment` appends amount, method, who and
  when, then re-derives the state; no gateway is called, and the document says so. Zero, an
  unknown method and more than the balance are refused (`Only $96.00 is still owed on
  PO-119`), a settled order stops offering the action, and an order whose money history
  predates this module stays `Not on file` until its whole total is documented — a gap is
  unknown, not unpaid.
- **Cancelling states its consequence** — a reason is required for the audit trail, an order
  that is already fully received cannot be cancelled (*send the goods back with a stock
  return instead*), and the result reports what the stop did and did not do: `landed` units
  stay on the shelf and in the ledger (reversing stock that is physically in the building
  would make the on-hand figure a lie), `expected` stops being expected, and `owed` — the
  bill for what did land — stands. That slice is `summarizePurchases.owedCancelled`, and the
  *Owed To Suppliers* card quotes it: goods are measured over live orders only, money over
  every order a bill was recorded against, and the two populations are shown so they can
  still be reconciled.
- **A draft is a promise not yet made** — it is excluded from committed spend, from every
  goods rollup (`isPlaced`) and from the supplier picker's *awaiting* figures, so the picker
  and the table cannot disagree; it cannot be received or part-paid (`A draft owes nothing —
  place the order first`). Placing stamps the order date and who sent it, and an order the
  demo history never dated stays outside a date window, which the empty state says.
- **The seed's gaps are printed, not smoothed** — orders arrive with `carriedReceived` units
  that have no receipt events behind them (counted on the order, never spread over lines that
  may never have received them), `audited: false` arrivals with no ledger row, `untraceable`
  quantities, totals that disagree with their lines (`unreconciled`) and an undated order.
  `summarizePurchases` returns them as figures, the footer under the table names each one and
  the order sheet states them on the document instead of inventing a balance to hide them.
- **Suppliers arrive through a seam** — the master is read through `registerSupplierSource(getter)`
  rather than importing the module that owns it: `suppliersService.publish()` hands its
  live rows over at load. On top of it `getSuppliers()`
  returns each supplier with the orders it holds, the units and value still awaiting and the
  last date it landed something, and `supplierBySku()` answers *who supplies this SKU* — which
  is how the dashboard's low-stock card opens the order form with that product on line one and
  its usual supplier and catalog cost already filled in (`/purchases?buy=MRP-1042`).
- **Live everywhere** — the dashboard's *Total Purchases* card, the landed/expected unit row
  under it, the *Purchases* group in `GlobalSearch` and the low-stock read-back all come from
  `getPurchases()`, so an order raised a moment ago is searchable and moves the figures; the
  three windowed unit numbers are computed over one population and tie (`units = landed +
  expected`). `buildPurchaseDocument(row, { business, supplier })` returns the sheet, so the
  screen, the `Print` block and an export quote one document.
- **States** — skeleton cards and table behind the 500 ms read, `busy` locking every dialog
  through the 650 ms write, a retryable error state, distinct empty states for an empty
  register and an empty window, inline per-line errors (`PurchaseValidationError.fields`, with
  the ledger's `quantity` renamed to the form's `qty` so one box is underlined), and a toast
  per outcome that quotes the order number and what happened to the stock.

## Suppliers

`src/pages/SuppliersPage.jsx` is the supplier master for the signed-in business:
add a supplier, edit one, rename one, stop one, delete one where the register
allows, search every stored field, and open a record that answers the two
questions a buyer actually asks — what do they supply, and what has happened with
them so far.

**Data flow**

```
src/data/mockData.js        6 seed suppliers (name, businessName, contact, email,
                            phone, location → address, categories, notes)
        ↓
src/services/sessionService.js   getCurrentBusiness / requireBusiness /
                                 belongsToCurrentBusiness              ← auth seam
src/services/suppliersService.js
        fetchSuppliers() → { rows, business, me, scopedOut, facets,
                             categoryOptions, integrity }
        getSuppliers / getSupplier / getSupplierByName / getOrderableSuppliers
        createSupplier / updateSupplier / setSupplierStatus / deleteSupplier
        planDeletion(id) → what a delete would actually touch
        suppliedProducts(id) · purchaseHistory(id)
        summarizeSuppliers(rows) → figures for the four stat cards
        publish() → registerSupplierSource(getter)              ← seam to Purchases
        ↓
src/hooks/useSuppliers.js  { status, data, error, busy, reload, create,
                             update, setStatus, remove }
        ↓
SuppliersPage → SupplierCard / SupplierForm / SupplierDetail /
                DeleteSupplierDialog / supplierColumns / supplierMeta
```

- **A row stores what the buyer records** — `normalize()` drops mockData's
  `openOrders`, `totalSpend`, `onTimeRate` and `rating` the way Categories drops
  its demo counts, and keeps name, business name, contact, email, phone, address,
  categories, notes, quoted lead time, lifecycle status and `businessId`.
  `measure()` then attaches roughly forty figures read off the live register on
  every call: orders, open orders, units and value awaiting, overdue orders and
  days late, spend, paid, owed, SKUs supplied, fulfilment, last date ordered and
  last date landed. The directory and the Purchases page are the same arithmetic,
  so they cannot drift.
- **Performance is sparse on purpose** — `onTimeRate` is a number only where the
  register holds both a promised date and a dated arrival; the demo history has the
  first and not the second, so a record reads *No delivery measured yet* and the
  page footnotes how many orders landed without a date (`landedUndated`) instead of
  scoring them. A quoted `leadTimeDays` and a measured `leadDaysAvg` are shown
  beside each other with the gap stated (`leadTimeGap`), never averaged into one
  confident figure.
- **Owned by the business** — every read and write goes through `ownedRows()` /
  `findOwned()`, so a row from another tenant cannot be listed, opened, edited,
  stopped or deleted. One seed supplier (`Highland Toolware`,
  `biz_northwind_demo`) is filed under a foreign business deliberately to prove the
  filter, the page prints how many rows are hidden, and a `?supplier=` link to one
  of them warns *not in your directory* rather than opening a blank card.
- **Two views, one master** — a `RecordTable` (search, category/country/standing
  filters, sort, page sizes, `?q=` in the URL) and a card directory that shares the
  same `?q=`, so switching views keeps the term you were working on. Lifecycle tabs
  *All suppliers / Active / Pending verification / Inactive* carry measured counts.
  Search reaches name, business name, contact, email, phone, address, notes and
  categories — a term matching a contact person or a city narrows the same way a
  name does.
- **The record answers with data** — *Products supplied* lists each SKU the
  register has ordered from them with orders, units ordered against units
  received, money spent, the last cost they charged against the catalog cost
  (`costDrift`) and whether the SKU is still in the catalog, each row handing off to
  `/products?q=…`. *Purchase history* lists every order that names them with PO,
  money, goods, a `deliveryOutcome` badge and a link to `/purchases?q=…`. Six
  measured figures sit above both, and the contact block is real `mailto:`/`tel:`
  routes — a row with neither is flagged as one no order could be sent to.
- **A rename travels back to the register** — orders cite a supplier as text, so
  `updateSupplier` re-files them through `retitleSupplier`. The form counts the
  stake while you are still typing (*10 purchase orders name Vireo Electronics Ltd
  — saving re-titles every one of them…*), the save reports how many moved, and the
  stock ledger is left alone: movements record what happened on a date and must not
  be relabelled because a name changed.
- **Delete is planned before it is offered** — `planDeletion(id)` runs first and
  reports orders, open orders, units awaiting, money owed, spend and SKUs. A
  supplier no order names needs no strategy: the confirm is enabled at once. One
  with history cannot be deleted blind — `STRATEGY_BLOCK` throws
  `SupplierInUseError`, the dialog then requires a reassignment target picked from
  *orderable* rows (an inactive one refuses to take over another's orders) and
  offers *Deactivate instead* as the safer answer. `deleteSupplier` re-checks the
  live register even when called directly, and no order is ever deleted to make a
  delete fit.
- **The register asks the directory** — `publish()` hands the live rows to
  `registerSupplierSource`, so the PO picker's options, the dashboard's usual-supplier
  read-back and `GlobalSearch` all follow this master: a supplier added here is
  orderable on the same screen, one removed here can never be named by a new order,
  and `createPurchase` refuses a stopped one (*Harbor & Pine Goods is inactive on
  the supplier master — reactivate them or choose another*). Cross-links run both
  ways: the purchase table's supplier cell opens `/suppliers?supplier=…`, a record's
  *Raise a PO* opens `/purchases?supplier=…`, and the order form refuses to pre-fill
  a name the directory no longer holds.
- **Disagreements are printed, not smoothed** — the *Cross-checks against the
  register* card lists names the register cites with no row here (each linking to
  those orders, with an *Add X to the directory* prefill), labels pointing at a
  category this business no longer keeps, inboxes shared by two rows and suppliers
  with no route to them. The four header cards come from `summarizeSuppliers` over
  the rows on screen, and no card compares itself to an invented previous period.
- **States** — skeleton tiles and table behind the 450 ms read, `busy` locking
  every dialog through the 600 ms write, a retryable error state, distinct empty
  states for an empty directory and an empty search, per-field inline errors
  (`SupplierValidationError.fields` — a name already on file, an email that is not
  one, a phone that cannot be dialled, a record with neither route), and a toast per
  outcome that quotes what actually moved.

## Reports & Analytics

`src/pages/ReportsPage.jsx` is the analytics surface over the registers the other modules
already own: seven tabs (Overview, Sales, Purchases, Inventory, Products, Movements,
Profitability), four money cards, ten tiles, six rate dials, trend/rank/treemap/donut charts
and the tables behind them — all counted from **one** snapshot of the live sales, purchase,
catalog and movement records, then exported to CSV and printed as its own document.

**Data flow**

```
the registers, read through the services that own them  (no re-query, no second store)
  productsService.getCatalog() / getLedger() · salesService.getSales()
  purchasesService.getPurchases() / getSuppliers() · categoriesService.getCategories()
        ↓
src/services/reportsService.js        the whole report, counted once
        getReports({ window, granularity, sku, category, supplier, type }, now)
          → { business, generatedAt, period, window, prior, granularity, buckets, filters,
              facets, coverage, summary, gauges, tiles, sales, purchases, inventory,
              products, movements, movementsPrior, profitability, lead, empty, limits }
        fetchReports(query) → the same shape behind a Promise (620 ms, like every read)
        buildReportCsv(report) → the snapshot as labelled sections + rows
        ↓
src/utils/reports.js   REPORT_PERIODS, GRANULARITIES, resolvePeriod, comparisonWindow,
                       pickGranularity, buildBuckets, bucketize, treemap,
                       sumBy/mean/ratio/pctDelta, csvCell, reportFileName  (pure)
        ↓
src/hooks/useReports.js  { status, data, error, reload }   (read-only: no busy, no mutators)
        ↓
ReportsPage → src/components/reports/*  (presentational) + ReportDocument (paper)
```

- **One read, many views** — the page holds a single `query` (window, granularity, four
  facets) and hands it to `useReports`. Every tab, tile, dial, chart, CSV row and printed page
  is drawn from that one snapshot, so a figure cannot disagree with the tab beside it. The
  page owns side effects only — the download, `window.print()`, the document title — and
  counts nothing.
- **Nothing is invented** — an unmeasurable figure stays `null` and prints *Not measured*
  (lead time has no dated arrival in the register, so its gauge reads nothing and quotes the
  supplier's promise beside it); `pctDelta`/`ratio` return `null` on an empty denominator
  instead of 0; `summary.inventory` carries no comparison at all because the register keeps no
  dated valuation history, and says so in `reason`. Loading and error states render no
  numbers whatsoever — a failed read is never a dashboard of zeros.
- **The tenant and its currency come from the session** — `sessionService.getBusinessProfile()`
  answers the currency and where it came from, so `USD` is printed as *system default*
  rather than implied, on screen, in `limits` and on paper ("Money in USD (system default)");
  once somebody chooses one on the Settings page the same line reads *business* and every
  figure follows. Rows are split with `splitOwned()` before anything is summed, and the count
  of foreign rows left out is shown in the identity card instead of vanishing.
- **Periods, and buckets that tie** — chips for Today, Last 7 days, Last 30 days, This month,
  Last month, This year plus a custom range (`DateRangeFilter`, shared with Sales and the
  ledger), and a Daily / Weekly / Monthly / Auto grouping. Whatever the grouping, summing the
  series reproduces the headline: over This year 347 daily, 50 weekly and 12 monthly buckets
  each total `$138,445.35`, 2,694 units and 138 orders; purchases total `$83,982` and the
  ledger 15 entries the same way. Last 30 days lands on `$20,987.34` over 21 orders, which is
  the same arithmetic, not a different one.
- **Filters state their own scope** — Product, Category, Supplier and Transaction type, each
  fed by the facets of the records in the window (48 SKUs, 6 categories, 6 suppliers, 6
  movement types), and each written into the charts, the tables, the CSV and the paper. A
  filter that reaches only part of the report says so in *What this report cannot answer*:
  the supplier filter narrows the purchase reports only, and the type filter the movement
  ledger only, because a sale carries no supplier.
- **Profit is arithmetic, not a mood** — Gross Profit = Sales Revenue − Cost of Goods Sold,
  where COGS is priced line by line from what each sale actually left the building at
  (`$138,445.35` − `$47,585.55` = `$90,859.80`, a 65.6% margin). Purchase expenditure
  (`$83,982`) is printed beside it, labelled as what was ordered, and never added to or
  substituted for COGS; inventory valuation (`$112,748.20` at cost against `$323,499.02`
  retail) is a balance, not an expense. Where a sold line has no cost on file the tab states
  how far the figure is short by revenue rather than treating an unknown cost as free, and
  unaudited seed invoices are counted in the open.
- **The movement tab reuses the ledger's own vocabulary** — badges, quantity, balance shift
  and type metadata come from `@/components/movements`, so a report row and a Stock Movements
  row are the same rendering; the six tiles keep units *handled* apart from signed stock
  effect, which is why a transfer moves stock without changing the second figure.
- **CSV is a real file** — `buildReportCsv` writes the masthead (business, period, comparison
  window, filters in effect, records counted) then eight sections: SUMMARY, SALES PERFORMANCE,
  PURCHASE ANALYTICS, INVENTORY ANALYTICS, PRODUCT PERFORMANCE, STOCK MOVEMENTS, PROFITABILITY,
  DATA LIMITS. `utils/reports.js` owns `csvCell` (quoting, thousands left out of numbers) and
  `reportFileName` (`warevo-reports-ada-retail-group-2026-12-13.csv`); the page adds a
  byte-order mark so a spreadsheet reads UTF-8, and the export reflects the filters — a
  category-filtered file is shorter than the whole-register one.
- **Paper gets its own document** — `ReportDocument` renders the whole snapshot as a plain
  black-on-white report (13 tables, no charts that would print as dark blocks) inside
  `[data-print-report]`, which `src/index.css` hides on screen and alone shows when printing:
  the `:has()` rule removes the app from the layout rather than painting over it, `thead`
  repeats across pages and rows avoid splitting. `Print Report` sets the document title to
  business + range first, because browsers print it, then restores it.
- **Charts reuse the dashboard's theme** — `chartTheme.jsx` supplies the axis, grid, tooltip
  and series colours, and the Reports charts (`ReportCharts`, `RankCharts`, `GaugeCluster`,
  `CategoryDonut`, the treemap) sit in the same cards, tokens and breakpoints as the rest of
  the app, so the two analytics surfaces read as one. Tables scroll horizontally on narrow
  screens; tiles collapse 5 → 2 → 1.
- **States** — `ReportSkeleton` mirrors the real layout (cards, dials, charts) behind the
  620 ms read; a failed read offers *Try again* and *Reset the period* and shows no figures;
  an empty window is distinguished from an empty register — the banner says the figures are
  empty because nothing is dated in this range, not because nothing happened.

## Notifications

`src/pages/NotificationsPage.jsx` is the alert feed a manager works through: a Notification
centre of live conditions grouped by day, a History register of everything that was ever
raised, and a header bell carrying the unread count. Six things are worth interrupting for —
Low Stock, Out of Stock, New Purchase, New Sale, Stock Adjustment and Important Inventory
Activity — and unlike every other module, this one **stores rows**: what the feed keeps is not
the rule but the fact that somebody was told and whether they acknowledged it.

**Data flow**

```
the registers announce a write            (they never import this module)
  productsService.onStockMovement · salesService.onSaleEvent · purchasesService.onPurchaseEvent
        ↓  notificationsService subscribes at module load
src/services/notificationsService.js
  recordStockMovement / recordSale / recordPurchase → put(event) → the live table
  fetchNotifications() → { rows, history, stats, facets, routing, source, live, persistedIn,
                           limits, fetchedAt }
  markRead(id) · markUnread(id) · markAllRead() · getUnreadCount()
  subscribeToNotifications(handler) → the feed, plus the realtime channel while anyone listens
        ↓
src/utils/notifications.js   NOTIFICATION_TYPES, describe(), classifyStockEvent(),
                            dedupeKeyFor(), resolveNoteFor(), planStockSweep(),
                            sortInbox/sortHistory, groupByDay(), summarizeNotifications()
        ↓
src/hooks/useNotifications.js  { status, data, error, rows, history, stats, facets, routing,
                                 limits, source, live, persistedIn, unreadCount, busy, reload,
                                 markRead, markUnread, markAllRead }
        ↓
src/context/InboxContext.jsx  (useInbox) — the bell and the page read one feed, one read
        ↓
NotificationsPage → src/components/notifications/*  (presentational)
```

- **Nothing polls, the registers speak** — the three write paths hand over a plain event after
  the record stands, and `utils/emitter.js` logs and skips a throwing subscriber: an alert that
  fails to raise is a missed notification, never a rolled-back sale. Notifications import the
  services, never the reverse, so the graph stays acyclic and no register grows a back-reference.
- **Low stock comes from the product's own threshold** — `productsService` marks a SKU `low`
  when on-hand sits at or below the reorder point configured on it (10 when none is set) and
  `out` at zero, and `stockAlertFor()` turns that status into the alert. A movement that crosses
  the line yields the **condition** rather than its own ledger line, because an empty shelf
  matters more than the invoice that emptied it. On the demo register the first read lands 65
  alerts — 8 low stock, 3 out of stock, 16 purchases, 24 sales, 8 adjustments, 6 activity — of
  which 11 need attention.
- **One open episode per SKU, one announcement per document** — the dedupe key is
  `type:SKU` for the two state types and `type:REF` for the four event types, so twenty
  movements against one jacket stay one alert that gets *refreshed* in place (its body and
  figures update, its `createdAt` does not — a restock that waited an hour is not six minutes
  old) and re-saving an invoice cannot stack a second receipt alert. The migration mirrors both
  rules as partial unique indexes, so a write from anywhere else hits the database's own copy of
  them.
- **Resolved means resolved, and says why** — `resolveNoteFor()` reads three outcomes apart:
  *Recovered* (back above the reorder point), *Escalated* (the low-stock alert emptied out, which
  raises its own out-of-stock alert instead) and *Partial* (above zero, still under the point).
  A shelf that went from 12 to 0 never prints *Recovered*.
- **Stored rows, reconciled status** — `read_at` is the one fact no register can recompute, so it
  lives here; the rule does not. Every read runs `planStockSweep()` against the live catalog and
  backfills 45 days of movements, invoices and orders, so an alert cannot outlive the condition
  it describes and a write that happened while the bell was closed still arrives.
- **The count and the bell** — the header badge and the dropdown's accessible label both report
  the unread figure (`Notifications, 11 unread` / `Nothing unread`), the dropdown lists the
  newest alerts, and marking one read moves both without a reload. Marking everything read empties
  the bell but keeps the open conditions listed in the centre: **read is not resolved**, and a
  shelf that is still low stays on screen until it is restocked.
- **Realtime where it helps** — with Supabase configured, one refcounted `postgres_changes`
  channel on the table, filtered to `business_id=eq.<current business>`, applies remote inserts,
  updates and deletes into the same live table, and a channel that fails to open says so in the
  console instead of silently showing a stale inbox. In demo mode an in-module emitter is the
  transport, so a sale recorded this second reaches the bell immediately. Reconciling origins
  (`backfill`, `sweep`) update rows silently — a read that quietly re-labels a stale alert must
  not make the hook reload itself in a loop.
- **Two adapters, the same rows** — the `notifications` table when Supabase is configured
  (`supabase/migrations/20261213000000_notifications.sql`: the table, its four indexes and two
  partial unique dedupe indexes, RLS scoped to `current_business_id()`, and the realtime
  publication), and a browser-local register
  (`warevo:notifications:v1:<businessId>`, 69 rows on the probe) in demo
  mode. Both are append-only from the client: the page offers mark read, mark unread and open,
  and no delete path exists anywhere — the migration grants `select, insert, update` and ships no
  delete policy, so RLS refuses it. `persistedIn` and every `limits` line are printed on the page,
  so it is never ambiguous which store is answering.
- **History is a register, not a copy of the inbox** — the History tab runs through `RecordTable`
  with the shared columns (`notificationColumns.jsx`), type/severity/status/read filters, search
  across title, body, SKU, reference, product and user, and 12 rows a page — 65 alerts deep
  rather than the 11 the centre is holding.
- **States** — `NotificationSkeleton` mirrors the real layout behind the read; a refresh that
  fails while rows are already on screen keeps them and says so in a warning strip rather than
  blanking the inbox; an empty centre distinguishes *nothing needs you* from *this filter matches
  nothing*, and offers to clear the filter. The feed exports nothing — no CSV, no print — because
  an alert is read, not filed.
- **Routing is the Settings page's, and this feed obeys it** — every write and every read
  asks `getNotificationPreferences()` (the same seam that answers the currency) whether a type
  still arrives. A type switched off stops being written and hides the rows already stored for
  it, and switching it back brings those rows with them: a preference closes a channel, it does
  not destroy the record that the condition happened. The withheld figure is printed rather than
  implied — the fourth tile counts the feed it renders (`41 · 24 stored alerts kept off this feed
  by alert routing`), the disclosure line names the type and the count, and the type chips show 0
  beside a muted type. Nothing here is a draft: a switch that nothing reads would be a worse
  claim than an empty inbox.

## Settings

`src/pages/SettingsPage.jsx` is where the workspace is decided rather than displayed: what the
business is called, how its figures and timestamps are printed, what reaches the inbox, what mark
its documents carry, and who the signed-in person is inside it. Five cards, five writes, one row.

**Data flow**

```
sessionService.getBusinessProfile()  ←  registerWorkspaceSettings(getSettings)
        ↑  the seam every money and date formatter already reads
src/services/settingsService.js
  fetchSettings() · getNotificationPreferences() · deliversType(type) · onSettingsChange(handler)
  saveProfile(patch) · saveAccount(patch) · savePreferences(next) · uploadLogo(file)
  removeLogo() · clearRegionalOverrides() · requestPasswordReset() · recentSettingsChanges()
        ↓
src/utils/settings.js   CURRENCIES, LOCALES, TIME_ZONES, DATE_FORMATS, validateProfile(),
                        validateAccount(), logoProblem()/LOGO_MAX_BYTES/LOGO_TYPES,
                        isInAppEnabled(), mutedPreferenceLabels(), timeZoneFacts(),
                        movedAccountFields(), FIELD_LABELS, settingsLimits()
        ↓
src/hooks/useSettings.js  { status, data, error, busy, reload, profile, regional, logo, account,
                            preferences, muted, changes, savedAt, canManage, limits, persistedIn,
                            source, syncFailure, saveProfile, saveAccount, saveAlertRouting,
                            resetRegional, uploadLogo, removeLogo, resetPassword }
        ↓
SettingsPage → src/components/settings/*  (presentational)
```

- **One row, one answer** — a currency, a locale and a zone are written once and read through
  `getBusinessProfile()` by everything that prints a figure or a timestamp. No formatter takes a
  currency argument and no page keeps a copy, so choosing `KES · en-KE · Africa/Nairobi` moves
  every number in the app on its next read (`$1,234.50` → `Ksh 1,234.50`, `Dec 13, 2026` →
  `13 Dec 2026`) — and an explicit code or `formatDate` option still wins over the workspace
  choice, because a report that names its own currency is not contradicting anyone.
- **“Not set” is a stored answer, not an empty box** — each select opens on *Not set — system
  default*, and choosing it clears the column. The profile then reports
  `currencySource: 'system default'`, which is printed as a limit line on Reports and in the
  inbox rather than being quietly assumed: a figure in a currency nobody chose has to say so.
- **The preview measures the choice** — the regional card shows what money, a whole-figure
  document, a compact total, a date and the zone clock would read *before* anything is saved, and
  every one of those strings comes out of `Intl` through `utils/settings.js`. “Drop the overrides”
  puts the row back to the system defaults and says which fields moved.
- **A logo is checked before it is read** — `logoProblem()` runs on the `File` in the card and
  again in the service, so an unsuitable file never becomes a base64 string that fails
  inexplicably: *A logo has to be PNG, JPEG, WebP or SVG.* and *196 kB is over the 160 kB limit
  for an image embedded in the profile row.*, with nothing written. The image is kept on the
  business row (a Storage bucket comes with the file step), reaches the seam only after
  `isLogoSrc()`, and is printed by `buildReceipt()` in the sales receipt header beside the
  business name — absent rather than placeholder when none is set.
- **The routing switches route** — `notificationsService` asks the stored table on every write
  and every read, so switching *New Sale* off stops new sale alerts arriving and hides the 24
  rows already stored for it; switching it back returns them. The card shows how many stored
  alerts each switch is holding, and the notification centre says the same figure out loud rather
  than going quiet.
- **The account card is the person, not the business** — display name, address, job title and
  phone. Any member may write it without `settings.manage`, because it is their own record: with
  Supabase configured it goes to `auth.updateUser` and an address change may wait on a
  confirmation click, which the card says before the save rather than after. The roster matches
  membership on that address, so moving it can switch which row answers for the session — and the
  page says so.
- **Every write is logged with the value it replaced** — one line per field that actually moved
  (`Ada Kariuki changed Website from adaretail.co.ke to qa-check.adaretail.co.ke`), capped at 40,
  signed by the **membership row** the write was gated on rather than the display name typed in
  the account card. An account edit is logged per box (*Account job title*, *Account phone*), so
  a change that a name-and-email blob would have hidden still reaches the trail. A save that
  moved nothing says *Nothing differed from what was already stored* instead of writing a
  confident “saved”.
- **Refused in three places** — the controls stay visible and print the guard's own sentence, the
  service throws `PermissionError` (or `SettingsValidationError` with a per-field map the form
  renders under its boxes), and once a project is connected the `businesses` policies and
  `guard_business_identity()` refuse the row. A Staff member changing the currency is refused
  identically by all three; the demo `limits` panel states which layer is currently answering.
- **States** — skeletons behind the 400 ms read, a `syncFailure` strip when a save reached the
  browser but not PostgreSQL, and a disclosure list that names what this screen does not do:
  warehouses and locations (nothing in this build stores a location to write to), billing
  (`Plan on file` is read, never edited here) and Storage.

## Team & Roles

`src/pages/TeamPage.jsx` holds the roster that decides what every other screen will accept from
this session: who belongs to the workspace, which of the four roles their row carries, what was
added to or taken from that role personally, and what happens when access stops.

**Data flow**

```
src/services/sessionService.js  (the address and business a membership row is matched against)
        ↓
src/services/teamService.js
  fetchTeam() → { members, invites, actor, capabilities, stats, activity, business, scopedOut,
                  limits, canInvite, canManageTeam, canRemove, persistedIn, source, fetchedAt }
  inviteMember(draft) · resendInvite(id) · revokeInvite(id) · assignRole(id, role)
  setPermissions(id, { grants, restrictions }) · setMemberStatus(id, status) · removeMember(id)
  getActor() · getCapabilities() · canNow() · onTeamChange(handler) · teamActivity()
        ↓
src/utils/team.js   ROLES, ROLE_BUNDLES, PERMISSION_GROUPS (9 groups, 17 capabilities),
                    can(), effectivePermissions(), isOffer()/OFFER_STATUSES, holdsAccess(),
                    canAssignRole/canTouchMember/canEditPermissions/canRemoveMember,
                    roleChoices(), ownersOn(), describeRoleChange(), resendWindow(),
                    invitationState(), summarizeTeam(), teamLimits(), missingCapability()
        ↓
src/hooks/useTeam.js → TeamPage → src/components/team/*  (presentational)
        ↓
supabase/migrations/20261213120000_team_and_settings.sql
  businesses + business_members, role_permissions()/member_permissions()/can(),
  policies, guard_membership_change(), guard_business_identity()
```

- **Four roles, seventeen capabilities** — Owner (17), Administrator (17), Manager (13) and
  Staff (6) over nine groups: Workspace, Catalogue, Stock, Sales, Purchasing, Suppliers, Reports,
  Alerts, Administration. `ROLE_BUNDLES` in `utils/team.js` is the table; `role_permissions()` in
  the migration is PostgreSQL's copy of it, and a disagreement makes the trigger the stricter one
  — the UI can only ever be wrong, never wider.
- **A row is either a seat or an offer** — `isOffer()` reads the status (`invited`, `expired`,
  `revoked`). An offer is not a member: it is not counted on the roster tiles, not listed in the
  roster tab, holds no capabilities, and cannot have a role, a permission set, a status or a
  removal applied to it — `canTouchMember()` refuses it and `guard_membership_change()` refuses
  the row, including the tempting `active` write that would mint a member without a sign-in.
  Closed offers stay listed under *Offers that closed without an answer*, holding nothing.
- **One Owner per workspace, and only the Owner appoints an Administrator** — an invitation may
  never add a second Owner (hand it over from the roster instead), an Administrator may change
  Manager and Staff rows but not another Administrator, and `roleChoices()` explains each locked
  option in the register's own words. The migration enforces both rules, so two simultaneous
  invites cannot race past them.
- **The actor comes from the roster, never from the session object** — `getActor()` matches the
  signed-in address to an **active** membership row. A suspended account, an unanswered
  invitation and an address the roster does not hold all resolve to *no capabilities at all*, and
  the refusal names which of those it is: `No membership row on this session answers for you, so
  nothing can be checked` is a different fix from `Ask an Owner or an Administrator`.
- **What a row carries is not what is in force** — a role grants capabilities and personal
  overrides add to or withhold from them (`+1 granted · −3 withheld`), and both survive a
  promotion or a demotion because they belong to the row. `effectivePermissions()` returns
  `carries` (what the matrix edits) and `list` (what the person can do right now, empty unless
  the status is `active`) — which is exactly what `member_permissions()` answers in SQL. The
  permission matrix seeds from `carries`, so opening a suspended member's dialog and saving it
  cannot silently strip their bundle, and the roster says *0 of 17 · access stopped* rather than
  showing a zero that reads as *nobody here has permissions*.
- **Nobody edits themselves out of the room by accident** — suspending, removing or re-roleing
  your own row is refused (*This is your own account*, *You cannot remove your own account from
  the workspace*), the Owner row needs an Owner to touch it and cannot be removed at all while it
  is the last one (*Remove the Owner role from somebody else before removing this account*), and a
  removal deletes the membership and the personal overrides only: every invoice, receipt and
  movement that person recorded stays in the ledger under their name.
- **Invitations are maths, not mood** — an offer expires 7 days after it went out
  (`INVITE_TTL_DAYS`), expiry is read off the clock rather than stored so an expired invite cannot
  be kept alive by a stale flag, and resending is refused while the window stands (*An invitation
  went out today. It is still valid.*) or after it closed without an answer. Cancelling marks the
  row revoked and releases the address, so the same person can be invited again — and nothing is
  emailed in this build, which the dialog says rather than implying.
- **Three layers, one rulebook** — every action stays visible whatever the actor holds and is
  refused by the guard (`utils/team.js`), by the service (`PermissionError`) and, once a project
  is connected, by the policies plus `guard_membership_change()` on
  `business_members` and the unique index that keeps one address per workspace. Hiding the button
  would be the frontend-only check this module exists to avoid: it is the one layer a request
  built by hand walks past, and `RLS` is the layer that cannot be talked out of anything.
- **States** — stat tiles, a roster `RecordTable` with role/status filters and search, an
  invitations panel, a *Roles & rules* explainer that teaches the four bundles, and an activity
  feed with one line per write that went through. Rows from another workspace are counted
  (`scopedOut`) and never listed. The empty register says *Nobody has been added yet* rather than
  showing a zero that looks like a broken read.

## Current State

The **application shell is complete** — collapsible desktop sidebar, mobile
navigation drawer, active-route indicator, global search with grouped results
and keyboard shortcuts (`/`, `Ctrl/⌘+K`), notification and user menus, logout
confirmation — and the **UI layer is complete for all twelve modules**: Dashboard,
Products, Categories, Stock Movements, Sales, Purchases, Suppliers, Reports,
Settings, Team, Help & Support and Notifications, sharing one design system (dark
navy/teal palette, compact sidebar, dense tables, teal analytics, Framer Motion).
Responsiveness runs from one breakpoint set (`sm`/`md`/`lg`/`xl`): drawer + icon
search below `md`, fixed rail from `lg`.

Pages run on the service layer, not on `src/data/mockData.js`: create, edit, delete,
filter, export and invite flows are wired end to end and confirm with toasts. The
dashboard and the Products, Categories, Stock Movements, Sales, Purchases, Suppliers,
Reports, Settings, Team and Notifications pages read and write through services instead
of importing records — Products owns the live catalog and the movement
ledger, Sales owns the invoice register, Purchases owns the order-and-receipt
register and both reach the ledger through `postStockMovements`, Categories owns
the master that labels them, Suppliers owns the master they name through
`registerSupplierSource`, Reports counts all of them through `reportsService` and
keeps no figure of its own, Notifications is told about all of them through the
emitter seams and keeps its own acknowledged rows, Settings owns the workspace row
that decides the currency, the zone, the logo and the alerts every other page then
honours, Team owns the roster that decides what any write is permitted to do, and
`sessionService` resolves the signed-in person by matching their address to an active
membership row rather than trusting a claim the request makes about itself — so they
are the template for the rest.
`mockData.js` is the seed those services start from now, not a table a page reads;
Help & Support, the header's `GlobalSearch`, the Dashboard greeting and
`components/common/Avatar` are what is left of the direct-import style.
`src/lib/supabase.js` is queried by `notificationsService`, `settingsService`,
`teamService`, `productsService`, `categoriesService`, `suppliersService` and
`purchasesService` — the catalog, the stock ledger, the category master, the supplier
directory and the purchase register are PostgreSQL tables now, scoped by the row-level
policies in `20261219000000_core_inventory.sql` and filled with the demo rows by
`20261219180000_seed_demo_catalog.sql` and
`20261219210000_seed_demo_purchases.sql`. On-hand is never written from the browser:
every balance moves through `post_stock_movement()`, so a figure and the entry that
explains it land together or not at all, and a category rename is filed by the
foreign key (`ON UPDATE CASCADE`) rather than by a second UPDATE. A supplier rename
re-files their orders the same way, which is the same trick `purchases_supplier_per_business`
performs, and `receive_purchase(...)` books a delivery inside one row lock so two clerks
cannot both file the same crate. Products reads the category master through the loader
`categoriesService` hands it (`registerCategoryPrimer`) and Purchases reads the supplier
master through the loader `suppliersService` hands it (`registerSupplierPrimer`), which
keeps both dependencies one-way while still letting a page offer a row that was added
under its own module.
`sessionService` takes only the auth identity off the same client (and `settingsService`
writes an account change through `auth.updateUser`).
The purchase register is read from `purchases` and `purchase_items` — orders, lines,
receipt events and payments, derived status and no stored one — and every act on it goes
through a door the workspace owns: `raise_purchase(...)`, `place_purchase(...)`,
`update_purchase(...)`, `receive_purchase(...)`, `record_purchase_payment(...)` and
`cancel_purchase(...)`, filed in `20261219200000_purchase_write_doors.sql` and
`20261219220000_purchase_write_doors_two.sql`. Not one of them writes a status or a
quantity: the lifecycle is three timestamps plus the line balances, the money is
recomputed from the lines rather than typed in, and a placed order's lines are history —
the edit dialog shows them read-only because the table refuses an edit that re-cuts them,
and the demo register now refuses the same edit for the same reason. Every other service
still answers from demo records and the browser's own storage until its step lands — Sales
is the register left, along with the sales-side figures the Dashboard and Reports pages
measure from it. Where Supabase is not configured the same
call paths run in demo mode and the page says which store is answering, so no screen
hides behind a connection it does not have.
