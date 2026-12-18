// ---------------------------------------------------------------------------
// Service layer — the ONLY place that talks to Supabase.
//
// One module per domain, e.g.:
//   dashboardService.js   productsService.js    suppliersService.js
//   movementsService.js   ordersService.js      reportsService.js
//
// dashboardService.js is in place already: it derives every dashboard figure
// from the demo records and is the call the Supabase aggregates replace.
// productsService.js owns the live product catalog — reads, creates, updates,
// deletes and the validation the future table constraints will enforce, so the
// dashboard reads its records through getCatalog() instead of importing mock data.
// It also owns the stock ledger: postStockMovement() is the only code path that
// changes an on-hand figure, and it appends the audit row in the same call.
// movementsService.js is the page-facing API over that ledger — validate, record,
// reverse, filter facets and per-type totals — and reads productsService one way,
// never the other. Both are where a Supabase query replaces the in-memory rows.
//
// Pages and hooks call these functions instead of using the Supabase client
// directly, so query logic stays centralised, testable and swappable.
// Implemented in the Supabase data-access step.
// ---------------------------------------------------------------------------
