import { query, withTransaction } from '../config/database';
import { Payout, PayoutStatus, UserRole, PayoutGenerationResult, PayoutSummary } from '../models/payout.model';

/**
 * Generate payouts for a given date range
 * Aggregates restaurant_payout and rider_payout from delivered orders
 */
export async function generatePayouts(
  periodStart: Date,
  periodEnd: Date
): Promise<PayoutGenerationResult> {
  return withTransaction(async (client) => {
    // Generate restaurant payouts
    const restaurantResult = await client.query<PayoutSummary>(
      `SELECT 
        restaurant_id as user_id,
        'restaurant' as user_role,
        SUM(restaurant_payout) as amount,
        COUNT(*) as order_count
      FROM orders
      WHERE created_at >= $1 AND created_at <= $2
        AND status = 'delivered'
        AND restaurant_payout IS NOT NULL
        AND restaurant_payout > 0
      GROUP BY restaurant_id
      HAVING SUM(restaurant_payout) > 0`,
      [periodStart, periodEnd]
    );

    // Generate rider payouts
    const riderResult = await client.query<PayoutSummary>(
      `SELECT 
        rider_id as user_id,
        'rider' as user_role,
        SUM(rider_payout) as amount,
        COUNT(*) as order_count
      FROM orders
      WHERE created_at >= $1 AND created_at <= $2
        AND status = 'delivered'
        AND rider_id IS NOT NULL
        AND rider_payout IS NOT NULL
        AND rider_payout > 0
      GROUP BY rider_id
      HAVING SUM(rider_payout) > 0`,
      [periodStart, periodEnd]
    );

    const restaurants: Payout[] = [];
    const riders: Payout[] = [];

    // Insert restaurant payouts
    for (const row of restaurantResult.rows) {
      const result = await client.query<Payout>(
        `INSERT INTO payouts 
          (user_id, user_role, amount, period_start, period_end, status, created_at)
        VALUES ($1, $2, $3, $4, $5, 'pending', NOW())
        RETURNING *`,
        [row.user_id, 'restaurant', row.amount, periodStart, periodEnd]
      );
      restaurants.push(result.rows[0]);
    }

    // Insert rider payouts
    for (const row of riderResult.rows) {
      const result = await client.query<Payout>(
        `INSERT INTO payouts 
          (user_id, user_role, amount, period_start, period_end, status, created_at)
        VALUES ($1, $2, $3, $4, $5, 'pending', NOW())
        RETURNING *`,
        [row.user_id, 'rider', row.amount, periodStart, periodEnd]
      );
      riders.push(result.rows[0]);
    }

    return { restaurants, riders };
  });
}

/**
 * Get all pending payouts (admin use)
 */
export async function getPendingPayouts(): Promise<Payout[]> {
  const result = await query<Payout>(
    `SELECT p.*, u.display_name, u.email
    FROM payouts p
    JOIN users u ON p.user_id = u.id
    WHERE p.status = 'pending'
    ORDER BY p.created_at DESC`
  );
  return result.rows;
}

/**
 * Get all payouts with optional filters
 */
export async function getAllPayouts(
  status?: PayoutStatus,
  userRole?: UserRole,
  limit: number = 100,
  offset: number = 0
): Promise<{ payouts: Payout[]; total: number }> {
  let whereClause = '';
  const params: any[] = [];
  let paramIndex = 1;

  if (status) {
    whereClause += ` WHERE p.status = $${paramIndex}`;
    params.push(status);
    paramIndex++;
  }

  if (userRole) {
    whereClause += status ? ` AND p.user_role = $${paramIndex}` : ` WHERE p.user_role = $${paramIndex}`;
    params.push(userRole);
    paramIndex++;
  }

  const countResult = await query<{ count: string }>(
    `SELECT COUNT(*) as count FROM payouts p ${whereClause}`,
    params
  );

  params.push(limit, offset);
  const result = await query<Payout>(
    `SELECT p.*, u.display_name, u.email
    FROM payouts p
    JOIN users u ON p.user_id = u.id
    ${whereClause}
    ORDER BY p.created_at DESC
    LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    params
  );

  return {
    payouts: result.rows,
    total: parseInt(countResult.rows[0].count)
  };
}

/**
 * Complete a payout (mark as paid)
 */
export async function completePayout(
  payoutId: string,
  transactionRef: string,
  paymentMethod: string,
  notes?: string
): Promise<Payout> {
  const result = await query<Payout>(
    `UPDATE payouts 
    SET status = 'completed',
        transaction_reference = $2,
        payment_method = $3,
        notes = $4,
        completed_at = NOW()
    WHERE id = $1 AND status = 'pending'
    RETURNING *`,
    [payoutId, transactionRef, paymentMethod, notes]
  );

  if (result.rowCount === 0) {
    const err = new Error('Payout not found or already completed') as Error & { statusCode: number };
    err.statusCode = 404;
    throw err;
  }

  return result.rows[0];
}

/**
 * Update payout status
 */
export async function updatePayoutStatus(
  payoutId: string,
  status: PayoutStatus
): Promise<Payout> {
  const result = await query<Payout>(
    `UPDATE payouts 
    SET status = $2
    WHERE id = $1
    RETURNING *`,
    [payoutId, status]
  );

  if (result.rowCount === 0) {
    const err = new Error('Payout not found') as Error & { statusCode: number };
    err.statusCode = 404;
    throw err;
  }

  return result.rows[0];
}

/**
 * Get payout history for a specific user
 */
export async function getUserPayouts(userId: string): Promise<Payout[]> {
  const result = await query<Payout>(
    `SELECT * FROM payouts 
    WHERE user_id = $1
    ORDER BY created_at DESC`,
    [userId]
  );
  return result.rows;
}

/**
 * Get pending amount for current period (since last completed payout)
 */
export async function getPendingAmount(
  userId: string,
  userRole: UserRole
): Promise<number> {
  const payoutField = userRole === 'restaurant' ? 'restaurant_payout' : 'rider_payout';
  const userField = userRole === 'restaurant' ? 'restaurant_id' : 'rider_id';

  const result = await query<{ pending_amount: number }>(
    `SELECT COALESCE(SUM(${payoutField}), 0) as pending_amount
    FROM orders
    WHERE ${userField} = $1
      AND status = 'delivered'
      AND ${payoutField} IS NOT NULL
      AND created_at > (
        SELECT COALESCE(MAX(period_end), '1970-01-01'::date)
        FROM payouts
        WHERE user_id = $1 AND status = 'completed'
      )`,
    [userId]
  );

  return parseFloat(result.rows[0]?.pending_amount?.toString() || '0');
}

/**
 * Get next estimated payout date (assumes weekly payouts on Mondays)
 */
export async function getNextPayoutDate(): Promise<Date> {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const daysUntilMonday = (8 - dayOfWeek) % 7 || 7; // Next Monday
  
  const nextPayout = new Date(now);
  nextPayout.setDate(now.getDate() + daysUntilMonday);
  nextPayout.setHours(0, 0, 0, 0);
  
  return nextPayout;
}

/**
 * Get payout by ID
 */
export async function getPayoutById(payoutId: string): Promise<Payout | null> {
  const result = await query<Payout>(
    `SELECT p.*, u.display_name, u.email
    FROM payouts p
    JOIN users u ON p.user_id = u.id
    WHERE p.id = $1`,
    [payoutId]
  );
  return result.rows[0] || null;
}
