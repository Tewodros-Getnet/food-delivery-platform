-- Migration 025: Analytics Materialized Views
-- Creates materialized views for daily and monthly revenue statistics
-- with featured revenue tracking, plus a refresh function.

-- Daily revenue stats materialized view
CREATE MATERIALIZED VIEW IF NOT EXISTS daily_revenue_stats AS
SELECT
  DATE(o.created_at) AS stat_date,
  COUNT(o.id) AS total_orders,
  COALESCE(SUM(o.total), 0) AS gmv,
  COALESCE(SUM(o.platform_revenue), 0) AS platform_revenue,
  COALESCE(SUM(o.commission_amount), 0) AS commission_revenue,
  COALESCE(SUM(o.platform_revenue - o.commission_amount), 0) AS delivery_revenue,
  COALESCE(
    (SELECT SUM(fp.amount_paid) 
     FROM featured_purchases fp 
     WHERE fp.payment_status = 'paid' 
       AND DATE(fp.purchase_date) = DATE(o.created_at)
    ), 0
  ) AS featured_revenue,
  (SELECT COUNT(DISTINCT r.id) 
   FROM restaurants r 
   WHERE r.status = 'approved' 
     AND r.created_at <= DATE(o.created_at) + INTERVAL '1 day'
  ) AS active_restaurants,
  COUNT(DISTINCT o.customer_id) AS active_customers
FROM orders o
WHERE o.status NOT IN ('pending_payment', 'payment_failed', 'cancelled')
GROUP BY DATE(o.created_at);

-- Index on stat_date for efficient date range queries
CREATE INDEX IF NOT EXISTS idx_daily_revenue_stats_date 
  ON daily_revenue_stats (stat_date);

-- UNIQUE index required for CONCURRENT refresh
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_revenue_stats_date_unique
  ON daily_revenue_stats (stat_date);

-- Monthly revenue stats materialized view
CREATE MATERIALIZED VIEW IF NOT EXISTS monthly_revenue_stats AS
SELECT
  DATE_TRUNC('month', o.created_at) AS stat_month,
  COUNT(o.id) AS total_orders,
  COALESCE(SUM(o.total), 0) AS gmv,
  COALESCE(SUM(o.platform_revenue), 0) AS platform_revenue,
  COALESCE(SUM(o.commission_amount), 0) AS commission_revenue,
  COALESCE(SUM(o.platform_revenue - o.commission_amount), 0) AS delivery_revenue,
  COALESCE(
    (SELECT SUM(fp.amount_paid) 
     FROM featured_purchases fp 
     WHERE fp.payment_status = 'paid' 
       AND DATE_TRUNC('month', fp.purchase_date) = DATE_TRUNC('month', o.created_at)
    ), 0
  ) AS featured_revenue,
  (SELECT COUNT(DISTINCT r.id) 
   FROM restaurants r 
   WHERE r.status = 'approved' 
     AND r.created_at <= DATE_TRUNC('month', o.created_at) + INTERVAL '1 month'
  ) AS active_restaurants,
  COUNT(DISTINCT o.customer_id) AS active_customers
FROM orders o
WHERE o.status NOT IN ('pending_payment', 'payment_failed', 'cancelled')
GROUP BY DATE_TRUNC('month', o.created_at);

-- Index on stat_month for efficient month range queries
CREATE INDEX IF NOT EXISTS idx_monthly_revenue_stats_month 
  ON monthly_revenue_stats (stat_month);

-- UNIQUE index required for CONCURRENT refresh
CREATE UNIQUE INDEX IF NOT EXISTS idx_monthly_revenue_stats_month_unique
  ON monthly_revenue_stats (stat_month);

-- Function to refresh both materialized views
CREATE OR REPLACE FUNCTION refresh_revenue_stats() RETURNS void AS $$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY daily_revenue_stats;
  REFRESH MATERIALIZED VIEW CONCURRENTLY monthly_revenue_stats;
END;
$$ LANGUAGE plpgsql;

-- Populate views on initial deployment
REFRESH MATERIALIZED VIEW daily_revenue_stats;
REFRESH MATERIALIZED VIEW monthly_revenue_stats;
