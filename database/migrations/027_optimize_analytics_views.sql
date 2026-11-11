-- Migration 027: Optimize Analytics Views
-- Refactors daily_revenue_stats to use JOIN instead of correlated subquery
-- for featured_revenue calculation to improve refresh performance

-- Drop existing views
DROP MATERIALIZED VIEW IF EXISTS monthly_revenue_stats;
DROP MATERIALIZED VIEW IF EXISTS daily_revenue_stats;

-- Recreate daily_revenue_stats with optimized featured_revenue calculation
CREATE MATERIALIZED VIEW daily_revenue_stats AS
WITH featured_daily AS (
  SELECT
    DATE(purchase_date) AS purchase_date,
    SUM(amount_paid) AS featured_revenue
  FROM featured_purchases
  WHERE payment_status = 'paid'
  GROUP BY DATE(purchase_date)
)
SELECT
  DATE(o.created_at) AS stat_date,
  COUNT(o.id) AS total_orders,
  COALESCE(SUM(o.total), 0) AS gmv,
  COALESCE(SUM(o.platform_revenue), 0) AS platform_revenue,
  COALESCE(SUM(o.commission_amount), 0) AS commission_revenue,
  COALESCE(SUM(o.platform_revenue - o.commission_amount), 0) AS delivery_revenue,
  COALESCE(fd.featured_revenue, 0) AS featured_revenue,
  (SELECT COUNT(DISTINCT r.id) 
   FROM restaurants r 
   WHERE r.status = 'approved' 
     AND r.created_at <= DATE(o.created_at) + INTERVAL '1 day'
  ) AS active_restaurants,
  COUNT(DISTINCT o.customer_id) AS active_customers
FROM orders o
LEFT JOIN featured_daily fd ON fd.purchase_date = DATE(o.created_at)
WHERE o.status NOT IN ('pending_payment', 'payment_failed', 'cancelled')
GROUP BY DATE(o.created_at), fd.featured_revenue;

-- Recreate indexes
CREATE INDEX IF NOT EXISTS idx_daily_revenue_stats_date 
  ON daily_revenue_stats (stat_date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_revenue_stats_date_unique
  ON daily_revenue_stats (stat_date);

-- Recreate monthly_revenue_stats with optimized featured_revenue calculation
CREATE MATERIALIZED VIEW monthly_revenue_stats AS
WITH featured_monthly AS (
  SELECT
    DATE_TRUNC('month', purchase_date) AS purchase_month,
    SUM(amount_paid) AS featured_revenue
  FROM featured_purchases
  WHERE payment_status = 'paid'
  GROUP BY DATE_TRUNC('month', purchase_date)
)
SELECT
  DATE_TRUNC('month', o.created_at) AS stat_month,
  COUNT(o.id) AS total_orders,
  COALESCE(SUM(o.total), 0) AS gmv,
  COALESCE(SUM(o.platform_revenue), 0) AS platform_revenue,
  COALESCE(SUM(o.commission_amount), 0) AS commission_revenue,
  COALESCE(SUM(o.platform_revenue - o.commission_amount), 0) AS delivery_revenue,
  COALESCE(fm.featured_revenue, 0) AS featured_revenue,
  (SELECT COUNT(DISTINCT r.id) 
   FROM restaurants r 
   WHERE r.status = 'approved' 
     AND r.created_at <= DATE_TRUNC('month', o.created_at) + INTERVAL '1 month'
  ) AS active_restaurants,
  COUNT(DISTINCT o.customer_id) AS active_customers
FROM orders o
LEFT JOIN featured_monthly fm ON fm.purchase_month = DATE_TRUNC('month', o.created_at)
WHERE o.status NOT IN ('pending_payment', 'payment_failed', 'cancelled')
GROUP BY DATE_TRUNC('month', o.created_at), fm.featured_revenue;

-- Recreate indexes
CREATE INDEX IF NOT EXISTS idx_monthly_revenue_stats_month 
  ON monthly_revenue_stats (stat_month);

CREATE UNIQUE INDEX IF NOT EXISTS idx_monthly_revenue_stats_month_unique
  ON monthly_revenue_stats (stat_month);

