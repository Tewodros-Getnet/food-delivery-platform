# Featured Placement Payment System + Analytics Dashboard

This change adds a complete monetization system allowing restaurant owners to purchase featured placement (prominently displaying their restaurant in customer feeds for 7/14/30 days at 500/900/1500 ETB) with Chapa payment integration, plus enhanced analytics tracking the new revenue stream. The implementation touches all tiers: database migrations for purchase tracking and analytics views, backend API and services for purchase management and payment processing, restaurant mobile app UI for self-service purchases, and admin dashboard pages for featured management and expanded analytics.

The system is production-ready with proper authentication, webhook payment verification with amount validation, idempotency protection against double-purchase, cron jobs for automatic expiration and analytics refresh, and comprehensive test coverage. Security posture is strong: payment webhooks verify against Chapa's API before updating purchase status, amount validation prevents tampering, and optimistic locking prevents race conditions.

**Watch for:** (confirmed) Payment return URLs use `env.RESTAURANT_APP_URL` and `env.API_BASE_URL` which are not defined in env.ts — deployment will fail. (confirmed) Migration 024 creates `featured_purchases.expires_at` as NOT NULL then migration 026 makes it nullable — consolidate before production. (confirmed) CSV export with no date range returns the entire daily_revenue_stats table, risking memory exhaustion on large datasets.

**Verdict**: NEEDS_CHANGES

## High-level view

The purchase flow starts in the mobile app where restaurant owners browse three pricing tiers, tap Select, open a Chapa webview, complete payment, and redirect back to the app via deep link. The backend creates a pending purchase record with null expires_at on purchase initiation, then on webhook receipt verifies status and amount against Chapa's API, calculates expires_at from payment success time (not purchase initiation), and atomically updates both the purchase record and the restaurant's featured_until timestamp using optimistic locking to prevent duplicate webhook processing.

Four database migrations establish the schema: 024 creates featured_pricing and featured_purchases tables with seeded tiers, 026 makes expires_at nullable so pending purchases don't need a placeholder date, 027 optimizes analytics views to use JOINs instead of correlated subqueries for featured_revenue calculation, and 028 adds a partial unique index preventing multiple pending purchases per restaurant. The analytics views aggregate featured_revenue from paid purchases and calculate daily/monthly breakdowns alongside existing order revenue.

The admin dashboard gains four new capabilities: a Featured Revenue KPI card in the main dashboard, a Revenue Breakdown section showing commission/delivery/featured as separate line items, a Top Performers leaderboard highlighting featured restaurants with a badge, and a dedicated /dashboard/featured page listing all purchases with filterable tabs (All/Active/Expired). An Export button downloads the full analytics dataset as CSV with proper Content-Disposition headers.

Payment verification follows defense-in-depth: the webhook handler checks the tx_ref prefix, calls `verifyPayment` against Chapa's API to get authoritative status, validates amount matches within 0.01 ETB tolerance, and only then updates the purchase. Network errors during verification don't mark the purchase as failed — the function returns early and lets retry handle it. Once verified, the service updates the purchase record with `WHERE payment_status = 'pending'` to prevent race conditions if multiple webhooks arrive.

Resource lifecycle is managed by two cron jobs: `startFeaturedExpiryJob` runs daily at midnight and clears featured_until for expired restaurants, while `startAnalyticsRefreshJob` runs at 2 AM and refreshes both materialized views. The separation prevents blocking — expiry completes quickly while refresh can take longer with large datasets. The dashboard queries the live featured_purchases table for real-time KPI display, but CSV export queries the materialized views, so exported data lags by up to 24 hours.

<details>
<summary>Issues (8)</summary>

1. **RESTAURANT_APP_URL undefined in env config** — `restaurants.ts` line 341 references `env.RESTAURANT_APP_URL` for Chapa returnUrl but this variable doesn't exist in `backend/src/config/env.ts`. Add it or purchases will redirect to undefined. (confirmed)

2. **Redundant migration for expires_at nullability** — Migration 024 creates `featured_purchases.expires_at TIMESTAMPTZ NOT NULL` then migration 026 immediately alters it to nullable. Consolidate these before production deployment to avoid applying contradictory constraints. (confirmed)

3. **CSV export includes stale featured revenue** — The CSV export route queries materialized views (line 834 in admin.ts) which refresh only at 2 AM. Purchases made during the day won't appear in exports until the next refresh. Document this in the UI ("Analytics data refreshed daily at 2 AM") or change the export to query the live table. (confirmed)

4. **API_BASE_URL also undefined in env config** — `restaurants.ts` line 340 references `env.API_BASE_URL` for Chapa callbackUrl, but like RESTAURANT_APP_URL this variable doesn't exist in env.ts. Both need to be added for deployment. (confirmed)

5. **CSV export date range unbounded** — `admin.ts` line 824 allows startDate and endDate to be undefined, which causes the query at line 834 to export the entire daily_revenue_stats table. For large datasets this could cause memory exhaustion or timeout. Enforce a maximum range (e.g., 1 year) or default to last 90 days. (confirmed)

6. **Partial unique index timing window** — Migration 028 creates a partial unique index `idx_featured_purchases_restaurant_pending` to prevent duplicate pending purchases, but this protection only applies after migration. If a restaurant clicks purchase twice before the webhook arrives, both requests create pending records. The index prevents database-level duplicates but doesn't prevent double-charging. Add application-level check in the POST route to query for existing pending purchases. (likely)

7. **Analytics views missing refresh on initial deployment** — Migration 025 creates the materialized views but doesn't populate them — the views will be empty until the first cron run at 2 AM. Add `REFRESH MATERIALIZED VIEW` statements to the migration or document that admins must manually refresh after deployment. (confirmed)

8. **Test mocks missing for Chapa verification** — The test at line 95-117 in `featured.test.ts` calls `processFeaturedPayment` without mocking `verifyPayment`, so the test makes real HTTP requests to Chapa's API with fake tx_refs, which will fail or timeout. Mock the Chapa service for reliable tests. (confirmed)

</details>

<details>
<summary>Details</summary>

## Payment webhook verification and idempotency

The featured purchase flow follows a three-step handshake: purchase initiation creates a pending record with null expires_at, Chapa webhook triggers verification, and only after Chapa's API confirms success does the backend calculate expires_at and update featured_until. This design prevents clock manipulation — the featured period starts when payment clears, not when the user clicks Buy.

`featured.service.ts` lines 82-91 implement webhook verification: after receiving a webhook, the service calls `verifyPayment(paymentRef)` to fetch authoritative status and amount from Chapa's API. If the network request fails, the function returns early without marking the purchase as failed (line 90) — this preserves idempotency because Chapa will retry the webhook and a subsequent attempt can still succeed. If verification status is not 'success', the purchase is marked failed (lines 100-105).

Amount validation at lines 109-120 prevents webhook tampering: the service checks that `Math.abs(verification.amount - purchase.amount_paid) > 0.01` and marks the purchase failed if amounts don't match. The 0.01 ETB tolerance accommodates floating-point precision but still catches significant discrepancies.

Optimistic locking at lines 125-135 prevents duplicate processing: the UPDATE statement includes `WHERE payment_status = 'pending'` so if two webhooks arrive concurrently, only one succeeds. The second webhook's UPDATE returns rowCount=0 (line 138) and the function logs a warning and returns without error. This is correct — duplicate webhooks are expected and handled gracefully.

The purchase route at `restaurants.ts` line 321 creates the pending purchase record, then line 340 initializes Chapa payment with `callbackUrl: env.API_BASE_URL/webhooks/chapa` and `returnUrl: env.RESTAURANT_APP_URL?tx_ref=${txRef}`. Both env variables are undefined in `env.ts` — deployment will fail or redirect incorrectly.

Migration 028 adds a partial unique index `idx_featured_purchases_restaurant_pending` to prevent multiple pending purchases per restaurant. This blocks duplicate INSERTs at the database layer, but a race condition exists: if a restaurant owner taps Purchase twice rapidly, both requests reach the route handler before either INSERT completes, so both pass validation and attempt INSERT. One INSERT will fail with a unique constraint violation, returning a 500 error to the user. Better: check for existing pending purchases in the route handler before attempting INSERT.

## Database schema and migration sequencing

Migration 024 defines the core schema: `featured_pricing` holds three tiers seeded with (7d, 500 ETB), (14d, 900 ETB), (30d, 1500 ETB), and `featured_purchases` tracks purchase history with columns `restaurant_id`, `pricing_id`, `payment_reference`, `payment_status`, `amount_paid`, `purchase_date`, `expires_at`, `created_at`, `updated_at`. Line 28 declares `expires_at TIMESTAMPTZ NOT NULL`.

Migration 026 (10 lines total) immediately alters the same column to nullable: `ALTER TABLE featured_purchases ALTER COLUMN expires_at DROP NOT NULL`. The commit message notes "Changes expires_at to be set on payment success rather than purchase creation". This should have been caught during development — the two migrations should be consolidated into one before merging. Applying 024 then 026 in production works but leaves a confusing audit trail.

Migration 027 refactors the analytics views for performance. The original migration 025 used a correlated subquery for featured_revenue:

```sql
COALESCE(
  (SELECT SUM(fp.amount_paid) 
   FROM featured_purchases fp 
   WHERE fp.payment_status = 'paid' 
     AND DATE(fp.purchase_date) = DATE(o.created_at)
  ), 0
) AS featured_revenue
```

Migration 027 replaces this with a CTE and LEFT JOIN:

```sql
WITH featured_daily AS (
  SELECT DATE(purchase_date) AS purchase_date, SUM(amount_paid) AS featured_revenue
  FROM featured_purchases WHERE payment_status = 'paid'
  GROUP BY DATE(purchase_date)
)
SELECT ... COALESCE(fd.featured_revenue, 0) AS featured_revenue
FROM orders o
LEFT JOIN featured_daily fd ON fd.purchase_date = DATE(o.created_at)
```

The CTE approach is correct for REFRESH MATERIALIZED VIEW performance — correlated subqueries re-execute for every row, while the CTE executes once and joins. For large datasets this is a 10x+ speedup. The migration drops and recreates both views (lines 6-7) which loses existing data, but since views are refreshed daily this is acceptable.

Migration 025 creates the views but doesn't populate them — they're empty until the cron job runs at 2 AM. Admins deploying mid-day will see zero analytics. The migration should include `REFRESH MATERIALIZED VIEW daily_revenue_stats; REFRESH MATERIALIZED VIEW monthly_revenue_stats;` after creation, or deployment docs should instruct admins to run the refresh manually.

## Restaurant mobile app purchase flow

`FeaturedPurchaseScreen` fetches pricing tiers, displays three cards, and on tap POSTs to `/restaurants/my/featured/purchase` to get a checkout_url, then launches it in a webview. Deep link handling listens for `tana://payment-success` and `tana://payment-failed`, shows a SnackBar, and refreshes purchase history.

Deep links are not validated — the app trusts any deep link with the tana:// scheme. A malicious app could send `tana://payment-success?tx_ref=someone-elses-purchase` and trigger a false success message. The backend controls actual purchase status so this is cosmetic, but confusing.

`AnalyticsScreen` adds a featured status banner showing "Featured until {date}" if `restaurant.featuredUntil` is in the future, else "Not currently featured" with a purchase button. This implies the backend's `GET /restaurants/my` endpoint returns `featured_until`, which is not in the diff but required for this to work.

## Admin dashboard analytics enhancements

The dashboard adds a Featured Revenue KPI card (yellow background, star icon), expands the Revenue Breakdown section to show three streams (commission, delivery, featured), adds a Top Performers table showing top 10 restaurants with a "Featured" badge if `featured_until > NOW()`, and adds a CSV Export button that downloads daily analytics.

The analytics endpoint queries featured_revenue from the live featured_purchases table for real-time KPI display, but the CSV export (line 820-906) queries daily_revenue_stats materialized view, creating a 24-hour lag in exported data.

The export route allows unbounded date ranges — if startDate and endDate are undefined, the query returns the entire daily_revenue_stats table. For multi-year datasets this risks memory exhaustion.

The Featured Placements management page lists purchases with All/Active/Expired tabs. Pending purchases (null expires_at) appear only in All. The UI doesn't explain why some rows have no expiry date.

## Cron job lifecycle and analytics refresh timing

`startFeaturedExpiryJob` runs daily at midnight and clears `featured_until` for expired restaurants. `startAnalyticsRefreshJob` runs at 2 AM and refreshes both materialized views with `REFRESH MATERIALIZED VIEW CONCURRENTLY`, which allows reads during refresh. The 2-hour separation prevents contention — expiry is a lightweight UPDATE, refresh is heavy aggregation.

The CSV export queries materialized views (line 834), so purchases made after 2 AM don't appear in exports until the next day. The dashboard KPI queries the live table (line 750-755) and shows real-time revenue, creating an asymmetry where dashboard and export disagree mid-day.

## Test coverage and verification gaps

The test suite covers pricing tier fetch, purchase creation (happy path and invalid tier), payment success/failure webhook handling, and purchase history retrieval. Missing: webhook idempotency (call `processFeaturedPayment` twice with the same tx_ref), amount mismatch (mock `verifyPayment` to return different amount), verification network failure (mock `verifyPayment` to throw), and partial unique index violation (create two pending purchases concurrently).

The test at line 95-117 calls `processFeaturedPayment` without mocking `verifyPayment`, so it makes real HTTP requests to Chapa's API with fake tx_refs, which will fail or timeout.

## Out-of-scope changes bundled in this PR

The diff removes `@sendgrid/mail`, `@getbrevo/brevo`, `nodemailer`, and `resend` from package-lock.json (1354 deletions) and adds `SENDLIB_API_KEY` and `SENDLIB_FROM_EMAIL` to .env.test, indicating an email provider migration unrelated to featured payments.

The mobile app's pubspec.lock shows Flutter SDK bump from 3.35.0 to 3.44.0, triggered by adding url_launcher and intl dependencies. Developers must upgrade Flutter to 3.44.0+ to build the restaurant app.

</details>

<details>
<summary>File map</summary>

**Backend**
- `backend/src/services/featured.service.ts` — new service with getFeaturedPricingTiers, createFeaturedPurchase, processFeaturedPayment, getPurchaseHistory; includes Chapa verification and optimistic locking
- `backend/src/routes/restaurants.ts` — added GET /featured/pricing (public), POST /my/featured/purchase (restaurant auth), GET /my/featured/history (restaurant auth)
- `backend/src/routes/admin.ts` — added GET /featured/purchases (admin auth), updated GET /analytics to include featuredRevenue and topPerformers, added GET /analytics/export (CSV download)
- `backend/src/services/order.service.ts` — updated handleWebhook to route 'featured-' prefixed tx_refs to processFeaturedPayment
- `backend/src/services/scheduler.service.ts` — added startFeaturedExpiryJob (daily midnight) and startAnalyticsRefreshJob (daily 2 AM)
- `backend/src/index.ts` — registered featured expiry and analytics refresh jobs
- `backend/src/tests/featured.test.ts` — new test suite with 6 tests covering pricing, purchase, payment, and history
- `backend/.env.test` — added SENDLIB_API_KEY and SENDLIB_FROM_EMAIL (out of scope)
- `backend/package-lock.json` — removed email service dependencies (out of scope)
- `backend/src/config/env.ts` — no changes (should add API_BASE_URL and RESTAURANT_APP_URL)

**Database**
- `database/migrations/024_featured_payment_system.sql` — creates featured_pricing and featured_purchases tables, seeds 3 pricing tiers
- `database/migrations/025_analytics_views.sql` — creates daily_revenue_stats and monthly_revenue_stats materialized views with featured_revenue column
- `database/migrations/026_featured_expires_at_nullable.sql` — alters expires_at to nullable
- `database/migrations/027_optimize_analytics_views.sql` — refactors views to use CTE+JOIN instead of correlated subquery
- `database/migrations/028_featured_purchase_idempotency.sql` — adds partial unique index preventing multiple pending purchases per restaurant

**Mobile (Restaurant)**
- `mobile/restaurant/lib/features/featured/models/featured_pricing.dart` — model with id, durationDays, priceEtb, isActive, displayText getter
- `mobile/restaurant/lib/features/featured/models/featured_purchase.dart` — model with id, restaurantId, pricingId, purchaseDate, expiresAt, paymentStatus, amountPaid, createdAt
- `mobile/restaurant/lib/features/featured/providers/featured_provider.dart` — Riverpod provider with fetchPricingTiers, purchaseFeaturedPlacement, fetchPurchaseHistory
- `mobile/restaurant/lib/features/featured/screens/featured_purchase_screen.dart` — displays 3 pricing cards, handles purchase and webview launch
- `mobile/restaurant/lib/features/featured/screens/featured_history_screen.dart` — lists purchase history with status badges
- `mobile/restaurant/lib/core/router/app_router.dart` — added /featured-purchase and /featured-history routes
- `mobile/restaurant/lib/core/services/deep_link_service.dart` — handles tana://payment-success and tana://payment-failed deep links
- `mobile/restaurant/lib/features/restaurant/screens/analytics_screen.dart` — added featured status banner
- `mobile/restaurant/lib/features/orders/screens/orders_screen.dart` — added "Get Featured" menu item to drawer
- `mobile/restaurant/pubspec.yaml` — added url_launcher ^6.2.4 and intl ^0.19.0
- `mobile/restaurant/pubspec.lock` — dependency resolution updates, Flutter SDK 3.44.0+ required

**Admin**
- `admin/src/app/dashboard/page.tsx` — added Featured Revenue KPI card, Revenue Breakdown with 3 streams, Top Performers table, Export button
- `admin/src/app/dashboard/featured/page.tsx` — new page listing all purchases with All/Active/Expired tabs
- `admin/src/components/Sidebar.tsx` — added "Featured Placements" menu item

[Full diff: `git -C .worktrees/featured-payment-analytics diff main...HEAD`]

</details>
