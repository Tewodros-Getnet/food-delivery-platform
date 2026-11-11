import { query } from '../config/database';
import { 
  getFeaturedPricingTiers, 
  createFeaturedPurchase, 
  processFeaturedPayment,
  getPurchaseHistory 
} from '../services/featured.service';

// Mock Chapa service to avoid real API calls
jest.mock('../services/chapa.service', () => ({
  verifyPayment: jest.fn(),
}));

import { verifyPayment } from '../services/chapa.service';
const mockVerifyPayment = verifyPayment as jest.Mock;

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

  beforeEach(() => {
    // Reset mocks before each test
    mockVerifyPayment.mockReset();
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
    it('should create a pending purchase record with null expires_at', async () => {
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
      // expires_at is NULL until payment succeeds
      expect(purchase.expires_at).toBeNull();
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
    it('should set expires_at and update featured_until on successful webhook', async () => {
      const tiers = await getFeaturedPricingTiers();
      const paymentRef = 'featured-test-ref-success';
      
      // Create pending purchase (expires_at will be NULL)
      await createFeaturedPurchase(testRestaurantId, tiers[0].id, paymentRef, 500.00);

      // Mock Chapa verification to return success with matching amount
      mockVerifyPayment.mockResolvedValue({
        status: 'success',
        amount: 500.00,
      });

      // Process successful payment (expires_at calculated from NOW + duration_days)
      await processFeaturedPayment(paymentRef, 'success');

      // Check purchase status updated and expires_at now set
      const purchaseResult = await query(
        'SELECT payment_status, expires_at FROM featured_purchases WHERE payment_reference = $1',
        [paymentRef]
      );
      expect(purchaseResult.rows[0].payment_status).toBe('paid');
      expect(purchaseResult.rows[0].expires_at).not.toBeNull();
      expect(new Date(purchaseResult.rows[0].expires_at)).toBeInstanceOf(Date);

      // Check restaurant featured_until updated
      const restaurantResult = await query(
        'SELECT featured_until FROM restaurants WHERE id = $1',
        [testRestaurantId]
      );
      expect(restaurantResult.rows[0].featured_until).not.toBeNull();
      expect(new Date(restaurantResult.rows[0].featured_until)).toBeInstanceOf(Date);
      
      // Verify featured_until matches purchase expires_at
      expect(restaurantResult.rows[0].featured_until).toEqual(purchaseResult.rows[0].expires_at);
    });

    it('should not update featured_until on failed webhook', async () => {
      const tiers = await getFeaturedPricingTiers();
      const paymentRef = 'featured-test-ref-failed';
      
      // Reset featured_until to null
      await query('UPDATE restaurants SET featured_until = NULL WHERE id = $1', [testRestaurantId]);

      // Create pending purchase
      await createFeaturedPurchase(testRestaurantId, tiers[1].id, paymentRef, 900.00);

      // Mock Chapa verification to return failed status
      mockVerifyPayment.mockResolvedValue({
        status: 'failed',
        amount: 900.00,
      });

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

  describe('Admin analytics with featured revenue', () => {
    it('should include featured revenue in analytics query', async () => {
      const now = new Date();
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const end = now.toISOString();

      // Query featured revenue as admin analytics does
      const result = await query(
        `SELECT COALESCE(SUM(amount_paid), 0) as featured_total
         FROM featured_purchases
         WHERE payment_status = 'paid'
           AND purchase_date BETWEEN $1 AND $2`,
        [start, end]
      );

      expect(result.rows[0]).toHaveProperty('featured_total');
      expect(parseFloat(result.rows[0].featured_total as string)).toBeGreaterThanOrEqual(0);
    });

    it('should return top performers with featured status', async () => {
      const now = new Date();
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const end = now.toISOString();

      // Query top performers as admin analytics does
      const result = await query(
        `SELECT r.id, r.name, COUNT(o.id) as order_count,
                COALESCE(SUM(o.total), 0) as revenue,
                (r.featured_until > NOW()) as is_featured
         FROM restaurants r
         LEFT JOIN orders o ON o.restaurant_id = r.id
           AND o.created_at BETWEEN $1 AND $2
           AND o.status NOT IN ('pending_payment', 'payment_failed', 'cancelled')
         GROUP BY r.id, r.name, r.featured_until
         ORDER BY order_count DESC
         LIMIT 10`,
        [start, end]
      );

      expect(Array.isArray(result.rows)).toBe(true);
      result.rows.forEach(row => {
        expect(row).toHaveProperty('id');
        expect(row).toHaveProperty('name');
        expect(row).toHaveProperty('order_count');
        expect(row).toHaveProperty('revenue');
        expect(row).toHaveProperty('is_featured');
        expect(typeof row.is_featured).toBe('boolean');
      });
    });
  });

  describe('Admin featured purchases list', () => {
    it('should return all featured purchases with restaurant details', async () => {
      const result = await query(
        `SELECT fp.id, fp.restaurant_id, fp.purchase_date, fp.expires_at,
                fp.payment_status, fp.amount_paid, fp.payment_reference,
                r.name as restaurant_name,
                u.email as owner_email,
                fpr.duration_days as pricing_duration
         FROM featured_purchases fp
         JOIN restaurants r ON r.id = fp.restaurant_id
         JOIN users u ON u.id = r.owner_id
         JOIN featured_pricing fpr ON fpr.id = fp.pricing_id
         WHERE fp.restaurant_id = $1
         ORDER BY fp.purchase_date DESC`,
        [testRestaurantId]
      );

      expect(Array.isArray(result.rows)).toBe(true);
      result.rows.forEach(row => {
        expect(row).toHaveProperty('restaurant_name');
        expect(row).toHaveProperty('owner_email');
        expect(row).toHaveProperty('pricing_duration');
        expect(row).toHaveProperty('payment_status');
      });
    });
  });

  describe('CSV export data format', () => {
    it('should query daily_revenue_stats with correct columns', async () => {
      const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const end = new Date().toISOString().split('T')[0];

      // This query must succeed after migration 025
      const result = await query(
        `SELECT stat_date, total_orders, gmv, platform_revenue, commission_revenue,
                delivery_revenue, featured_revenue, active_restaurants, active_customers
         FROM daily_revenue_stats
         WHERE stat_date BETWEEN $1 AND $2
         ORDER BY stat_date ASC`,
        [start, end]
      );

      expect(Array.isArray(result.rows)).toBe(true);
      result.rows.forEach(row => {
        expect(row).toHaveProperty('stat_date');
        expect(row).toHaveProperty('total_orders');
        expect(row).toHaveProperty('gmv');
        expect(row).toHaveProperty('platform_revenue');
        expect(row).toHaveProperty('commission_revenue');
        expect(row).toHaveProperty('delivery_revenue');
        expect(row).toHaveProperty('featured_revenue');
        expect(row).toHaveProperty('active_restaurants');
        expect(row).toHaveProperty('active_customers');
      });
    });
  });
});
