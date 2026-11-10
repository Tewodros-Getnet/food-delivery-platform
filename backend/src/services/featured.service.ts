import { query } from '../config/database';
import { logger } from '../utils/logger';

export interface FeaturedPricingTier {
  id: string;
  duration_days: number;
  price_etb: number;
  is_active: boolean;
  created_at: Date;
}

export interface FeaturedPurchase {
  id: string;
  restaurant_id: string;
  pricing_id: string;
  purchase_date: Date;
  expires_at: Date;
  payment_reference: string;
  payment_status: 'pending' | 'paid' | 'failed';
  amount_paid: number;
  created_at: Date;
  updated_at: Date;
}

export async function getFeaturedPricingTiers(): Promise<FeaturedPricingTier[]> {
  const result = await query<FeaturedPricingTier>(
    'SELECT * FROM featured_pricing WHERE is_active = true ORDER BY duration_days ASC'
  );
  return result.rows;
}

export async function createFeaturedPurchase(
  restaurantId: string,
  pricingId: string,
  paymentRef: string,
  amount: number
): Promise<FeaturedPurchase> {
  // Validate pricing tier exists
  const pricingResult = await query<FeaturedPricingTier>(
    'SELECT * FROM featured_pricing WHERE id = $1 AND is_active = true',
    [pricingId]
  );

  if (!pricingResult.rows[0]) {
    const err = new Error('Invalid pricing tier') as Error & { statusCode: number };
    err.statusCode = 422;
    throw err;
  }

  // Create purchase record without expires_at — will be set when payment succeeds
  const result = await query<FeaturedPurchase>(
    `INSERT INTO featured_purchases 
      (restaurant_id, pricing_id, payment_reference, payment_status, amount_paid)
     VALUES ($1, $2, $3, 'pending', $4)
     RETURNING *`,
    [restaurantId, pricingId, paymentRef, amount]
  );

  return result.rows[0];
}

export async function processFeaturedPayment(
  paymentRef: string,
  status: 'success' | 'failed'
): Promise<void> {
  const purchaseResult = await query<FeaturedPurchase & { duration_days: number }>(
    `SELECT fp.*, fpr.duration_days
     FROM featured_purchases fp
     JOIN featured_pricing fpr ON fpr.id = fp.pricing_id
     WHERE fp.payment_reference = $1`,
    [paymentRef]
  );

  if (!purchaseResult.rows[0]) {
    logger.warn('Featured purchase not found for payment reference', { paymentRef });
    return;
  }

  const purchase = purchaseResult.rows[0];

  if (status === 'success') {
    // Fix 1: Verify payment amount with Chapa before processing
    try {
      const { verifyPayment } = await import('./chapa.service');
      const verification = await verifyPayment(paymentRef);
      
      if (verification.status !== 'success') {
        logger.warn('Chapa verification status not success', { paymentRef, chapaStatus: verification.status });
        await query(
          `UPDATE featured_purchases 
           SET payment_status = 'failed', updated_at = NOW()
           WHERE payment_reference = $1 AND payment_status = 'pending'`,
          [paymentRef]
        );
        return;
      }

      if (Math.abs(verification.amount - purchase.amount_paid) > 0.01) {
        logger.error('Payment amount mismatch', {
          paymentRef,
          expected: purchase.amount_paid,
          received: verification.amount,
        });
        await query(
          `UPDATE featured_purchases 
           SET payment_status = 'failed', updated_at = NOW()
           WHERE payment_reference = $1 AND payment_status = 'pending'`,
          [paymentRef]
        );
        return;
      }
    } catch (err) {
      logger.error('Chapa verification failed', { paymentRef, error: err });
      // Don't update to failed on network errors — let retry handle it
      return;
    }

    // Calculate expires_at from NOW (payment success time) + duration_days
    const expiresAt = new Date(Date.now() + purchase.duration_days * 24 * 60 * 60 * 1000);

    // Fix 4: Update with optimistic locking to prevent race condition
    const updateResult = await query(
      `UPDATE featured_purchases 
       SET payment_status = 'paid', expires_at = $1, updated_at = NOW()
       WHERE payment_reference = $2 AND payment_status = 'pending'
       RETURNING id`,
      [expiresAt, paymentRef]
    );

    // If rowCount is 0, another webhook already processed this payment
    if (updateResult.rowCount === 0) {
      logger.warn('Featured purchase already processed', { paymentRef });
      return;
    }

    // Update restaurant featured_until to the calculated expires_at
    await query(
      `UPDATE restaurants 
       SET featured_until = $1, updated_at = NOW()
       WHERE id = $2`,
      [expiresAt, purchase.restaurant_id]
    );

    logger.info('Featured purchase payment successful', {
      restaurantId: purchase.restaurant_id,
      paymentRef,
      expiresAt,
    });
  } else {
    // Update purchase status to failed with optimistic locking
    await query(
      `UPDATE featured_purchases 
       SET payment_status = 'failed', updated_at = NOW()
       WHERE payment_reference = $1 AND payment_status = 'pending'`,
      [paymentRef]
    );

    logger.info('Featured purchase payment failed', {
      restaurantId: purchase.restaurant_id,
      paymentRef,
    });
  }
}

export async function getPurchaseHistory(restaurantId: string): Promise<FeaturedPurchase[]> {
  const result = await query<FeaturedPurchase>(
    `SELECT fp.*, fpr.duration_days, fpr.price_etb
     FROM featured_purchases fp
     JOIN featured_pricing fpr ON fpr.id = fp.pricing_id
     WHERE fp.restaurant_id = $1
     ORDER BY fp.created_at DESC`,
    [restaurantId]
  );
  return result.rows;
}
