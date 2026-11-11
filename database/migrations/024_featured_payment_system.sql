-- Migration 024: Featured Payment System
-- Adds pricing tiers and purchase tracking for featured restaurant placements.
-- Restaurants can purchase featured placement (7d/500, 14d/900, 30d/1500 ETB)
-- via Chapa payment integration. Successful purchase extends featured_until.

-- Pricing tiers table
CREATE TABLE IF NOT EXISTS featured_pricing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  duration_days INTEGER NOT NULL,
  price_etb NUMERIC(10, 2) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert 3 pricing tiers
INSERT INTO featured_pricing (duration_days, price_etb, is_active)
VALUES
  (7, 500.00, true),
  (14, 900.00, true),
  (30, 1500.00, true)
ON CONFLICT DO NOTHING;

-- Purchase history table
CREATE TABLE IF NOT EXISTS featured_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  pricing_id UUID NOT NULL REFERENCES featured_pricing(id) ON DELETE RESTRICT,
  purchase_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NULL,
  payment_reference TEXT NOT NULL UNIQUE,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'failed')),
  amount_paid NUMERIC(10, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON COLUMN featured_purchases.expires_at IS 
  'Set when payment succeeds. Clock starts from payment time, not purchase initiation.';

-- Indexes for efficient querying
CREATE INDEX IF NOT EXISTS idx_featured_purchases_restaurant_id
  ON featured_purchases (restaurant_id);

CREATE INDEX IF NOT EXISTS idx_featured_purchases_payment_status
  ON featured_purchases (payment_status);

CREATE INDEX IF NOT EXISTS idx_featured_purchases_payment_reference
  ON featured_purchases (payment_reference);
