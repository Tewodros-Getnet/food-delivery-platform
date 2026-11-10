-- Migration 026: Make featured_purchases.expires_at nullable
-- Changes expires_at to be set on payment success rather than purchase creation,
-- so pending purchases have NULL expires_at until payment is confirmed.

ALTER TABLE featured_purchases
  ALTER COLUMN expires_at DROP NOT NULL;

COMMENT ON COLUMN featured_purchases.expires_at IS 
  'Set when payment succeeds. Clock starts from payment time, not purchase initiation.';

