-- Add commission rate to restaurants (default 15%)
ALTER TABLE restaurants 
ADD COLUMN IF NOT EXISTS commission_rate DECIMAL(5,2) DEFAULT 15.00;

-- Add revenue tracking to orders
ALTER TABLE orders 
ADD COLUMN IF NOT EXISTS commission_rate DECIMAL(5,2),
ADD COLUMN IF NOT EXISTS commission_amount DECIMAL(10,2),
ADD COLUMN IF NOT EXISTS restaurant_payout DECIMAL(10,2),
ADD COLUMN IF NOT EXISTS rider_payout DECIMAL(10,2),
ADD COLUMN IF NOT EXISTS platform_revenue DECIMAL(10,2);
