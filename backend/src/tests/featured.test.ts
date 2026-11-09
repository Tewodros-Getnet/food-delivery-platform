import { query } from '../config/database';
import { 
  getFeaturedPricingTiers, 
  createFeaturedPurchase, 
  processFeaturedPayment,
  getPurchaseHistory 
} from '../services/featured.service';

describe('Featured Payment System', () => {
  let testRestaurantId: string;
  let testPricingId: string;

  beforeAll(async () => {
    // Create a test restaurant
    const restaurantResult = await query(
      `INSERT INTO restaurants 
        (name, address, phone, latitude, longitude, owner_id, status, is_open)
       VALUES 
        ('Test Featured Restaurant', 'Test Address', '+251911111111', 9.03, 38.74, 
         (SELECT id FROM users WHERE role = 'admin' LIMIT 1), 'approved', true)
       RETURNING id`
    );
    testRestaurantId = restaurantResult.rows[0].id;
  });

  afterAll(async () => {
    // Cleanup
    await query('DELETE FROM featured_purchases WHERE restaurant_id = $1', [testRestaurantId]);
    await query('DELETE FROM restaurants WHERE id = $1', [testRestaurantId]);
  });

  describe('getFeaturedPricingTiers', () => {
    it('should return 3 active pricing tiers', async () => {
      const tiers = await getFeaturedPricingTiers();
      
      expect(tiers).toHaveLength(3);
      expect(tiers[0].duration_days).toBe(7);
      expect(parseFloat(tiers[0].price_etb as unknown as string)).toBe(500.00);
      expect(tiers[1].duration_days).toBe(14);
      expect(parseFloat(tiers[1].price_etb as unknown as string)).toBe(900.00);
      expect(tiers[2].duration_days).toBe(30);
      expect(parseFloat(tiers[2].price_etb as unknown as string)).toBe(1500.00);
      
      tiers.forEach(tier => {
        expect(tier.is_active).toBe(true);
      });
    });
  });

  describe('createFeaturedPurchase', () => {
    it('should create a pending purchase record', async () => {
      const tiers = await getFeaturedPricingTiers();
      testPricingId = tiers[0].id; // 7-day tier
      
      const paymentRef = 'featured-test-ref-1';
      const purchase = await createFeaturedPurchase(
        testRestaurantId, 
        testPricingId, 
        paymentRef, 
        500.00
      );

      expect(purchase.restaurant_id).toBe(testRestaurantId);
      expect(purchase.pricing_id).toBe(testPricingId);
      expect(purchase.payment_reference).toBe(paymentRef);
      expect(purchase.payment_status).toBe('pending');
      expect(parseFloat(purchase.amount_paid as unknown as string)).toBe(500.00);
      expect(purchase.expires_at).toBeInstanceOf(Date);
    });

    it('should reject invalid pricing tier', async () => {
      await expect(
        createFeaturedPurchase(
          testRestaurantId, 
          '00000000-0000-0000-0000-000000000000', 
          'featured-invalid', 
          500.00
        )
      ).rejects.toThrow('Invalid pricing tier');
    });
  });

  describe('processFeaturedPayment', () => {
    it('should update featured_until on successful webhook', async () => {
      const tiers = await getFeaturedPricingTiers();
      const paymentRef = 'featured-test-ref-success';
      
      // Create pending purchase
      await createFeaturedPurchase(testRestaurantId, tiers[0].id, paymentRef, 500.00);

      // Process successful payment
      await processFeaturedPayment(paymentRef, 'success');

      // Check purchase status updated
      const purchaseResult = await query(
        'SELECT payment_status FROM featured_purchases WHERE payment_reference = $1',
        [paymentRef]
      );
      expect(purchaseResult.rows[0].payment_status).toBe('paid');

      // Check restaurant featured_until updated
      const restaurantResult = await query(
        'SELECT featured_until FROM restaurants WHERE id = $1',
        [testRestaurantId]
      );
      expect(restaurantResult.rows[0].featured_until).not.toBeNull();
      expect(new Date(restaurantResult.rows[0].featured_until)).toBeInstanceOf(Date);
    });

    it('should not update featured_until on failed webhook', async () => {
      const tiers = await getFeaturedPricingTiers();
      const paymentRef = 'featured-test-ref-failed';
      
      // Reset featured_until to null
      await query('UPDATE restaurants SET featured_until = NULL WHERE id = $1', [testRestaurantId]);

      // Create pending purchase
      await createFeaturedPurchase(testRestaurantId, tiers[1].id, paymentRef, 900.00);

      // Process failed payment
      await processFeaturedPayment(paymentRef, 'failed');

      // Check purchase status updated to failed
      const purchaseResult = await query(
        'SELECT payment_status FROM featured_purchases WHERE payment_reference = $1',
        [paymentRef]
      );
      expect(purchaseResult.rows[0].payment_status).toBe('failed');

      // Check restaurant featured_until NOT updated
      const restaurantResult = await query(
        'SELECT featured_until FROM restaurants WHERE id = $1',
        [testRestaurantId]
      );
      expect(restaurantResult.rows[0].featured_until).toBeNull();
    });
  });

  describe('getPurchaseHistory', () => {
    it('should return purchase history for restaurant', async () => {
      const history = await getPurchaseHistory(testRestaurantId);
      
      expect(history.length).toBeGreaterThan(0);
      history.forEach(purchase => {
        expect(purchase.restaurant_id).toBe(testRestaurantId);
        expect(purchase).toHaveProperty('payment_status');
        expect(purchase).toHaveProperty('amount_paid');
        expect(purchase).toHaveProperty('expires_at');
      });
    });
  });

  describe('Featured expiry cron simulation', () => {
    it('should clear expired featured_until', async () => {
      // Set featured_until to past date
      await query(
        'UPDATE restaurants SET featured_until = NOW() - INTERVAL \'1 day\' WHERE id = $1',
        [testRestaurantId]
      );

      // Simulate cron job query
      const result = await query(
        `UPDATE restaurants
         SET featured_until = NULL, updated_at = NOW()
         WHERE featured_until < NOW() AND featured_until IS NOT NULL
         AND id = $1
         RETURNING id`,
        [testRestaurantId]
      );

      expect(result.rowCount).toBe(1);

      // Verify featured_until is now NULL
      const restaurantResult = await query(
        'SELECT featured_until FROM restaurants WHERE id = $1',
        [testRestaurantId]
      );
      expect(restaurantResult.rows[0].featured_until).toBeNull();
    });
  });
});
