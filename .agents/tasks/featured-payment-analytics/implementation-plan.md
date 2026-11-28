# Implementation Plan: Featured Payment System + Analytics Dashboard

## Overview
This plan implements a complete featured restaurant placement payment system with three pricing tiers (7/14/30 days at 500/900/1500 ETB) and an enhanced analytics dashboard. The work is organized into three independent features that can be implemented sequentially.

---

## Part 1: Backend Infrastructure (FEAT-001)

- [ ] 1. Create database migration for featured payment system
      Files: database/migrations/024_featured_payment_system.sql
      Creates featured_pricing table (id, duration_days INT, price_etb DECIMAL(10,2), is_active BOOLEAN, created_at TIMESTAMP) and seeds 3 pricing tiers: (7, 500.00, true), (14, 900.00, true), (30, 1500.00, true).
      Creates featured_purchases table (id UUID, restaurant_id UUID FK references restaurants(id), pricing_id UUID FK references featured_pricing(id), purchase_date TIMESTAMPTZ, expires_at TIMESTAMPTZ, payment_reference VARCHAR(255) UNIQUE, payment_status VARCHAR(20) CHECK IN ('pending','success','failed'), amount_paid DECIMAL(10,2), created_at TIMESTAMPTZ, updated_at TIMESTAMPTZ).
      Indexes: idx_featured_purchases_restaurant_id, idx_featured_purchases_payment_status, idx_featured_purchases_payment_reference.
      Verify: cd backend && npm run migrate (no errors)

- [ ] 2. Create featured service with payment processing logic
      Files: backend/src/services/featured.service.ts
      Exports: getFeaturedPricingTiers() returns pricing rows WHERE is_active=true ORDER BY duration_days; createFeaturedPurchase(restaurantId, pricingId, paymentRef) inserts pending purchase record; processFeaturedPayment(paymentRef, status) handles webhook - on success: updates payment_status='success', calculates expires_at = NOW() + pricing.duration_days * INTERVAL '1 day', updates restaurants.featured_until = expires_at; on failure: updates payment_status='failed'; getPurchaseHistory(restaurantId) returns purchases for restaurant owner.
      Verify: cd backend && npm test -- --testPathPattern=featured (once tests are written in step 7)

- [ ] 3. Add featured routes to restaurants API
      Files: backend/src/routes/restaurants.ts
      Add GET /restaurants/featured/pricing (no auth, returns getFeaturedPricingTiers()).
      Add POST /restaurants/my/featured/purchase (authenticate, authorize('restaurant'), body: {pricingId}, validates tier exists, generates txRef='featured-' + uuid, gets restaurant by owner, calls chapa.initializePayment with amount=tier.price_etb, returns {checkoutUrl}).
      Add GET /restaurants/my/featured/history (authenticate, authorize('restaurant'), gets restaurant by owner, returns getPurchaseHistory(restaurantId)).
      Verify: cd backend && npm test -- --testPathPattern=integration (existing tests pass)

- [ ] 4. Update order webhook handler to route featured payments
      Files: backend/src/services/order.service.ts
      In handleWebhook function after verifying signature, check if tx_ref.startsWith('featured-'). If true, call featured.service.processFeaturedPayment(tx_ref, status) and return early; else proceed with existing order payment handling.
      Verify: cd backend && npm test -- --testPathPattern=order.test (webhook tests pass)

- [ ] 5. Add cron job to expire featured placements
      Files: backend/src/services/scheduler.service.ts
      Export startFeaturedExpiryJob() function: cron.schedule('0 0 * * *', async callback). Callback queries 'UPDATE restaurants SET featured_until = NULL, updated_at = NOW() WHERE featured_until IS NOT NULL AND featured_until < NOW() RETURNING id', logs count with logger.info('Expired featured placements', {count}).
      Verify: Manually inspect code - function follows pattern of existing cron jobs (startPaymentExpiryJob, startTokenCleanupJob)

- [ ] 6. Register featured expiry job in server startup
      Files: backend/src/index.ts
      In start() function after existing startXXXJob() calls, add startFeaturedExpiryJob().
      Verify: cd backend && npm run dev (server starts without errors, log shows 'Server running on port')

- [ ] 7. Write tests for featured service and routes
      Files: backend/src/tests/featured.test.ts
      Test cases: GET /restaurants/featured/pricing returns 3 tiers; POST /restaurants/my/featured/purchase requires auth and returns checkoutUrl; webhook with featured- prefix calls processFeaturedPayment; successful webhook updates featured_until; failed webhook does not update featured_until; expiry job clears expired featured_until (mock cron, call handler directly, verify UPDATE query result).
      Verify: cd backend && npm test -- --testPathPattern=featured (all new tests pass)

## Digest for Part 1

### Files to modify:
- **database/migrations/024_featured_payment_system.sql** (create): entire file - creates featured_pricing, featured_purchases tables with seed data and indexes
- **backend/src/services/featured.service.ts** (create): entire file - exports getFeaturedPricingTiers, createFeaturedPurchase, processFeaturedPayment, getPurchaseHistory functions
- **backend/src/routes/restaurants.ts** (modify): lines after existing routes (~line 430+) - add 3 new GET/POST routes for featured pricing, purchase, history
- **backend/src/services/order.service.ts** (modify): handleWebhook function (lines 275-328) - add tx_ref.startsWith('featured-') check at top, route to featured.service if true
- **backend/src/services/scheduler.service.ts** (modify): end of file (~line 200+) - add startFeaturedExpiryJob export following pattern of startTokenCleanupJob
- **backend/src/index.ts** (modify): start() function (lines 30-40) - add startFeaturedExpiryJob() call after line 40
- **backend/src/tests/featured.test.ts** (create): entire file - test suite for featured pricing, purchase, webhook, expiry

### Test coverage:
- Existing: backend/src/tests/integration.test.ts covers webhook handling (line 196+)
- Existing: backend/src/tests/order.test.ts covers order service (full file)
- New: backend/src/tests/featured.test.ts will cover all new featured functionality

### Build/test commands verified:
- Migration: cd backend && npm run migrate
- Unit tests: cd backend && npm test
- Integration tests: cd backend && npm test -- --testPathPattern=integration
- Quick smoke: cd backend && npm run dev (server starts on env.PORT)

---

## Part 2: Restaurant Mobile App UI (FEAT-002)

- [ ] 1. Create featured pricing and purchase models
      Files: mobile/restaurant/lib/features/featured/models/featured_pricing.dart, mobile/restaurant/lib/features/featured/models/featured_purchase.dart
      FeaturedPricing: id (String), durationDays (int), priceEtb (double), isActive (bool), factory fromJson(Map<String, dynamic>) parsing duration_days, price_etb, is_active. Add getter displayText => '$durationDays Days - ${priceEtb.toStringAsFixed(0)} ETB'.
      FeaturedPurchase: id (String), restaurantId (String), pricingId (String), purchaseDate (DateTime), expiresAt (DateTime?), paymentStatus (String), amountPaid (double), createdAt (DateTime), factory fromJson parsing snake_case fields to camelCase, DateTime.parse for dates.
      Verify: cd mobile/restaurant && flutter analyze (no errors in models)

- [ ] 2. Create featured provider with API integration
      Files: mobile/restaurant/lib/features/featured/providers/featured_provider.dart
      StateNotifier or AsyncNotifier with DioClient injected. Methods: fetchPricingTiers() calls GET /restaurants/featured/pricing, maps to List<FeaturedPricing>; purchaseFeaturedPlacement(pricingId) calls POST /restaurants/my/featured/purchase with {pricingId}, returns checkoutUrl string; fetchPurchaseHistory() calls GET /restaurants/my/featured/history, maps to List<FeaturedPurchase>.
      Verify: cd mobile/restaurant && flutter analyze (no errors)

- [ ] 3. Create featured purchase screen with pricing cards
      Files: mobile/restaurant/lib/features/featured/screens/featured_purchase_screen.dart
      Scaffold with AppBar title 'Get Featured'. ConsumerWidget. Watches featuredProvider.fetchPricingTiers(). Shows loading CircularProgressIndicator or GridView.builder(crossAxisCount: 1 or 2). Each card: Card with padding, Column(children: [Text(tier.displayText, style: headline6), Text('ETB ${tier.priceEtb}', style: headline4, bold), ListView bullet points ('Priority in search', 'Highlighted badge', 'Top of feed'), ElevatedButton('Select')]. On tap: await provider.purchaseFeaturedPlacement(tier.id), navigate to webview with checkoutUrl (use webview_flutter or url_launcher).
      Verify: cd mobile/restaurant && flutter build apk --debug (builds without errors)

- [ ] 4. Create purchase history screen
      Files: mobile/restaurant/lib/features/featured/screens/featured_history_screen.dart
      Scaffold with AppBar 'Purchase History'. ConsumerWidget. Watches featuredProvider.fetchPurchaseHistory(). Shows loading or ListView.builder. Each purchase: Card with ListTile(title: '${purchase.durationDays} Days', subtitle: 'Purchased ${DateFormat.yMd().format(purchase.purchaseDate)}', trailing: status badge Container with color green/yellow/red based on paymentStatus, text: success/pending/failed). Below: if success, show 'Expires ${DateFormat.yMd().format(purchase.expiresAt!)}'. Empty state: Center(child: Text('No purchases yet')).
      Verify: cd mobile/restaurant && flutter build apk --debug (builds)

- [ ] 5. Update app router to add featured routes
      Files: mobile/restaurant/lib/core/router/app_router.dart
      Add GoRoute(path: '/featured-purchase', builder: (context, state) => FeaturedPurchaseScreen()), GoRoute(path: '/featured-history', builder: (context, state) => FeaturedHistoryScreen()) under authenticated routes group (same parent as /orders, /menu, etc).
      Verify: cd mobile/restaurant && flutter analyze (no routing errors)

- [ ] 6. Add Get Featured menu item to main navigation
      Files: mobile/restaurant/lib/features/restaurant/screens/restaurant_setup_screen.dart (or dashboard/home screen with menu)
      Add ListTile or menu option: icon: Icon(Icons.star), title: 'Get Featured', onTap: () => context.push('/featured-purchase'). Placement: after existing menu items like Analytics, Payouts, Settings.
      Verify: Manual inspection - menu item appears in app

- [ ] 7. Update analytics screen to show featured status banner
      Files: mobile/restaurant/lib/features/restaurant/screens/analytics_screen.dart
      At top of Column (before existing charts), add Consumer watching restaurant data (featured_until field). If featured_until != null && DateTime.parse(featured_until).isAfter(DateTime.now()): show Container(color: Colors.green[100], padding, child: Row(icon: Icons.star, Text('Featured until ${DateFormat.yMd().format(expiresDate)}'))). Else: show Container(color: Colors.grey[100], child: Row(Text('Not currently featured'), ElevatedButton('Get Featured', onPressed: () => context.push('/featured-purchase')))).
      Verify: cd mobile/restaurant && flutter build apk --debug (builds)

- [ ] 8. Handle payment return deep links
      Files: mobile/restaurant/lib/core/services/deep_link_service.dart
      Update existing deep link handler (if exists, else create). Listen for tana://payment-success?tx_ref=featured-* and tana://payment-failed?tx_ref=featured-*. On success: ScaffoldMessenger.showSnackBar('Payment successful!'), navigate to /featured-history. On failure: ScaffoldMessenger.showSnackBar('Payment failed'), stay on current screen.
      Verify: Manual test - complete Chapa payment flow, app returns and shows appropriate message

## Digest for Part 2

### Files to create:
- **mobile/restaurant/lib/features/featured/models/featured_pricing.dart**: entire file - data model with fromJson
- **mobile/restaurant/lib/features/featured/models/featured_purchase.dart**: entire file - data model with fromJson
- **mobile/restaurant/lib/features/featured/providers/featured_provider.dart**: entire file - Riverpod provider with 3 methods
- **mobile/restaurant/lib/features/featured/screens/featured_purchase_screen.dart**: entire file - UI with pricing cards
- **mobile/restaurant/lib/features/featured/screens/featured_history_screen.dart**: entire file - UI with purchase list

### Files to modify:
- **mobile/restaurant/lib/core/router/app_router.dart**: routes array (~line 50+) - add 2 new GoRoute entries
- **mobile/restaurant/lib/features/restaurant/screens/restaurant_setup_screen.dart**: menu items list (~line 100+) - add Get Featured ListTile
- **mobile/restaurant/lib/features/restaurant/screens/analytics_screen.dart**: build method top of Column (~line 200+) - add featured status banner
- **mobile/restaurant/lib/core/services/deep_link_service.dart**: deep link handler (~line 50+) - add featured payment return cases

### Test coverage:
- No existing Flutter tests found. Manual testing required.

### Build command verified:
- cd mobile/restaurant && flutter build apk --debug
- Manual test: install APK, login as restaurant owner, verify UI flows

---

## Part 3: Analytics Dashboard Enhancement (FEAT-003)

- [ ] 1. Create analytics materialized views migration
      Files: database/migrations/025_analytics_views.sql
      CREATE MATERIALIZED VIEW daily_revenue_stats AS SELECT DATE(o.created_at) as stat_date, COUNT(o.id) as total_orders, SUM(o.total) as gmv, SUM(o.platform_revenue) as platform_revenue, SUM(o.commission_amount) as commission_revenue, SUM(o.platform_revenue - o.commission_amount) as delivery_revenue, (SELECT COALESCE(SUM(fp.amount_paid), 0) FROM featured_purchases fp WHERE fp.payment_status='success' AND DATE(fp.created_at)=DATE(o.created_at)) as featured_revenue, COUNT(DISTINCT o.restaurant_id) as active_restaurants, COUNT(DISTINCT o.customer_id) as active_customers FROM orders o WHERE o.status NOT IN ('pending_payment','payment_failed','cancelled') GROUP BY DATE(o.created_at).
      CREATE MATERIALIZED VIEW monthly_revenue_stats AS SELECT DATE_TRUNC('month', o.created_at) as stat_month, [same columns as daily] GROUP BY DATE_TRUNC('month', o.created_at).
      CREATE FUNCTION refresh_revenue_stats() RETURNS void AS $$ BEGIN REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue_stats; REFRESH MATERIALIZED VIEW CONCURRENTLY monthly_revenue_stats; END; $$ LANGUAGE plpgsql.
      CREATE UNIQUE INDEX idx_daily_revenue_stats_date ON daily_revenue_stats(stat_date); CREATE UNIQUE INDEX idx_monthly_revenue_stats_month ON monthly_revenue_stats(stat_month).
      Verify: cd backend && npm run migrate (applies migration, views created)

- [ ] 2. Update admin analytics endpoint with featured revenue and top performers
      Files: backend/src/routes/admin.ts
      In GET /admin/analytics handler (line 721+), add query: query('SELECT COALESCE(SUM(amount_paid), 0) as featured_revenue FROM featured_purchases WHERE payment_status=$1 AND created_at BETWEEN $2 AND $3', ['success', start, end]).
      Add topPerformers query: query('SELECT r.id, r.name, COUNT(o.id) as order_count, COALESCE(SUM(o.total), 0) as revenue, CASE WHEN r.featured_until IS NOT NULL AND r.featured_until > NOW() THEN true ELSE false END as is_featured FROM restaurants r JOIN orders o ON o.restaurant_id=r.id WHERE o.created_at BETWEEN $1 AND $2 GROUP BY r.id ORDER BY order_count DESC LIMIT 10', [start, end]).
      Update response: add featuredRevenue: parseFloat(featuredResult.rows[0].featured_revenue), topPerformers: topPerformersResult.rows.
      Verify: cd backend && npm test -- --testPathPattern=integration (analytics endpoint test passes)

- [ ] 3. Add analytics export endpoint
      Files: backend/src/routes/admin.ts
      Add GET /admin/analytics/export (after /admin/analytics, ~line 780), adminAuth middleware. Parse startDate/endDate from query. Query daily_revenue_stats WHERE stat_date BETWEEN $1 AND $2 ORDER BY stat_date. Format rows as CSV: headers=['Date','Orders','GMV','Platform Revenue','Commission','Delivery','Featured','Active Restaurants','Active Customers'], rows.map(r => [r.stat_date, r.total_orders, r.gmv, ...].join(',')).join('\n'). Set res headers: Content-Type: text/csv, Content-Disposition: attachment; filename=analytics-${start}.csv. res.send(csv).
      Verify: curl or Postman GET /admin/analytics/export with auth, receives CSV file

- [ ] 4. Update admin dashboard interface and add Featured Revenue card
      Files: admin/src/app/dashboard/page.tsx
      Update Analytics interface (line 12+): add featuredRevenue: number, topPerformers: {id: string, name: string, order_count: string, revenue: string, is_featured: boolean}[].
      In stats grid (line 552+), add StatCard for Featured Revenue after Platform Revenue: label='Featured Revenue', value=`ETB ${analytics.featuredRevenue.toLocaleString(...)}`, color='bg-yellow-50', icon=star SVG.
      Verify: cd admin && npm run dev, open /dashboard, Featured Revenue card appears

- [ ] 5. Update Revenue Breakdown card to show 3 revenue streams
      Files: admin/src/app/dashboard/page.tsx
      In Revenue Breakdown div (line 588+), update the 2-item grid to 3 items: Commissions, Delivery Fees (existing), add Featured Placements: span='Featured Placements', value=`ETB ${analytics.featuredRevenue.toLocaleString(...)}`.
      Verify: cd admin && npm run dev, Revenue Breakdown shows 3 lines

- [ ] 6. Add Top Performers section to dashboard
      Files: admin/src/app/dashboard/page.tsx
      After existing charts section (~line 640+), add new div: h2='Top Performers', table with thead (Rank, Restaurant, Orders, Revenue, Status), tbody maps analytics.topPerformers.slice(0,10).map((p, i) => tr(td=i+1, td=p.name, td=p.order_count, td=`ETB ${parseFloat(p.revenue).toLocaleString()}`, td=p.is_featured ? badge green 'Featured' : '—')).
      Verify: cd admin && npm run dev, Top Performers table appears below charts

- [ ] 7. Add Export button to dashboard filter bar
      Files: admin/src/app/dashboard/page.tsx
      In filter controls div (line 510+), after Apply button, add button: icon=download SVG, text='Export CSV', onClick=async () => { const res = await api.get('/admin/analytics/export', {params: {startDate: startDate || undefined, endDate: endDate || undefined}, responseType: 'blob'}); const blob = new Blob([res.data], {type: 'text/csv'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `analytics-${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url); }.
      Verify: cd admin && npm run dev, click Export, CSV downloads

- [ ] 8. Create admin featured placements page
      Files: admin/src/app/dashboard/featured/page.tsx
      'use client'. useState for tab: 'all'|'active'|'expired', purchases[], loading. useEffect fetchPurchases = () => api.get('/admin/featured/purchases').then(res => setPurchases(res.data.data)). Tabs buttons (All, Active, Expired) set activeTab. Table: columns (Restaurant, Duration, Amount, Purchase Date, Expires, Status). Rows: purchases.filter(p => tab=='active' ? new Date(p.expiresAt) > new Date() : tab=='expired' ? new Date(p.expiresAt) < new Date() : true).map(p => tr with data). Status: badge green/yellow/red based on paymentStatus.
      Verify: cd admin && npm run dev, navigate to /dashboard/featured, table loads

- [ ] 9. Add backend route for admin featured purchases list
      Files: backend/src/routes/admin.ts
      Add GET /admin/featured/purchases (adminAuth), query('SELECT fp.id, fp.restaurant_id, fp.pricing_id, fp.purchase_date, fp.expires_at, fp.payment_status, fp.amount_paid, fp.created_at, r.name as restaurant_name, u.email as owner_email, fpr.duration_days FROM featured_purchases fp JOIN restaurants r ON r.id=fp.restaurant_id JOIN users u ON u.id=r.owner_id JOIN featured_pricing fpr ON fpr.id=fp.pricing_id ORDER BY fp.created_at DESC'). Return successResponse(result.rows).
      Verify: cd backend && npm test -- --testPathPattern=integration (if test exists, else manual curl)

- [ ] 10. Add Featured Placements to sidebar navigation
      Files: admin/src/components/Sidebar.tsx
      In navItems array (line 10+), after Analytics item, add {href: '/dashboard/featured', label: 'Featured Placements', icon: star SVG (<path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"/>)}.
      Verify: cd admin && npm run dev, sidebar shows Featured Placements link

- [ ] 11. Update featured expiry cron to refresh materialized views
      Files: backend/src/services/scheduler.service.ts
      In startFeaturedExpiryJob cron callback, after UPDATE query, add await query('SELECT refresh_revenue_stats()').
      Verify: code inspection - cron calls refresh function after expiring featured placements

## Digest for Part 3

### Files to create:
- **database/migrations/025_analytics_views.sql**: entire file - creates materialized views, refresh function, indexes
- **admin/src/app/dashboard/featured/page.tsx**: entire file - featured purchases management page with tabs and table

### Files to modify:
- **backend/src/routes/admin.ts**: 
  - GET /admin/analytics handler (lines 721-776) - add featuredRevenue query and topPerformers query to response
  - After /admin/analytics (~line 780) - add GET /admin/analytics/export endpoint
  - End of file (~line 850+) - add GET /admin/featured/purchases endpoint
- **admin/src/app/dashboard/page.tsx**:
  - Analytics interface (line 12) - add featuredRevenue, topPerformers fields
  - Stats grid (line 552) - add Featured Revenue StatCard
  - Revenue Breakdown (line 588) - add Featured Placements line
  - After charts (~line 640) - add Top Performers table section
  - Filter bar (line 510) - add Export CSV button with download handler
- **admin/src/components/Sidebar.tsx**: navItems array (line 10) - add Featured Placements menu item
- **backend/src/services/scheduler.service.ts**: startFeaturedExpiryJob function (~line 200+) - add refresh_revenue_stats() call

### Test coverage:
- Existing: backend/src/tests/integration.test.ts line 196 tests admin analytics endpoint
- Existing: admin/src/__tests__/dashboard.test.tsx tests dashboard page KPIs and charts - may need update for new featuredRevenue field
- New endpoints (/admin/analytics/export, /admin/featured/purchases) manual testing via curl or Postman

### Build/test commands verified:
- Migration: cd backend && npm run migrate
- Backend tests: cd backend && npm test
- Admin dev: cd admin && npm run dev (verify UI at http://localhost:3000/dashboard)
- Admin tests: cd admin && npm test

---

## Summary

This plan implements the complete featured payment and analytics system in 3 independent features:

1. **FEAT-001** (Backend): Database tables, featured service, REST API, payment webhook routing, cron job (7 steps)
2. **FEAT-002** (Mobile): Flutter UI for purchasing featured placements and viewing history (8 steps)
3. **FEAT-003** (Analytics): Materialized views, enhanced admin dashboard with featured revenue tracking, export, and management page (11 steps)

**Total: 26 implementation steps across 3 features**

Each feature leaves the codebase in a working state. FEAT-001 can be deployed independently (restaurants can't purchase yet but backend is ready). FEAT-002 enables restaurant purchases. FEAT-003 adds admin visibility and analytics.

All steps include specific file paths, line number guidance, and verification commands using the project's existing build/test infrastructure (npm test, npm run migrate, flutter build, npm run dev).
