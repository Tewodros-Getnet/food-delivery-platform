-- Migration 028: Add partial unique index to prevent multiple pending purchases
-- Prevents race condition where restaurant owner clicks purchase button multiple times

CREATE UNIQUE INDEX idx_featured_purchases_restaurant_pending 
ON featured_purchases (restaurant_id) 
WHERE payment_status = 'pending';

-- This allows only one pending purchase per restaurant at a time
-- Once the purchase is paid or failed, the constraint no longer applies
-- and the restaurant can create a new purchase
