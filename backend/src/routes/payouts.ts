import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { successResponse, errorResponse } from '../utils/response';
import * as payoutService from '../services/payout.service';
import { PayoutStatus, UserRole } from '../models/payout.model';

const router = Router();

// ═══════════════════════════════════════════════════════════════════════════
// Admin Routes
// ═══════════════════════════════════════════════════════════════════════════

/**
 * POST /admin/payouts/generate
 * Generate payouts for a specific date range
 */
router.post('/admin/generate', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { period_start, period_end } = req.body as { period_start: string; period_end: string };

    if (!period_start || !period_end) {
      res.status(422).json(errorResponse('period_start and period_end are required'));
      return;
    }

    const startDate = new Date(period_start);
    const endDate = new Date(period_end);

    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
      res.status(422).json(errorResponse('Invalid date format'));
      return;
    }

    if (endDate < startDate) {
      res.status(422).json(errorResponse('period_end must be after period_start'));
      return;
    }

    const result = await payoutService.generatePayouts(startDate, endDate);
    
    res.json(successResponse({
      message: `Generated ${result.restaurants.length} restaurant payouts and ${result.riders.length} rider payouts`,
      restaurants: result.restaurants,
      riders: result.riders
    }));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/payouts/pending
 * Get all pending payouts
 */
router.get('/admin/pending', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payouts = await payoutService.getPendingPayouts();
    res.json(successResponse(payouts));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/payouts/history
 * Get all payouts with optional filters
 */
router.get('/admin/history', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, user_role, limit = '100', offset = '0' } = req.query;

    const result = await payoutService.getAllPayouts(
      status as PayoutStatus | undefined,
      user_role as UserRole | undefined,
      parseInt(limit as string),
      parseInt(offset as string)
    );

    res.json(successResponse(result));
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /admin/payouts/:id/complete
 * Mark a payout as completed
 */
router.put('/admin/:id/complete', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { transaction_reference, payment_method, notes } = req.body as {
      transaction_reference: string;
      payment_method: string;
      notes?: string;
    };

    if (!transaction_reference || !payment_method) {
      res.status(422).json(errorResponse('transaction_reference and payment_method are required'));
      return;
    }

    const payout = await payoutService.completePayout(id, transaction_reference, payment_method, notes);
    res.json(successResponse(payout));
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /admin/payouts/:id/status
 * Update payout status
 */
router.put('/admin/:id/status', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { status } = req.body as { status: PayoutStatus };

    if (!status || !['pending', 'processing', 'completed', 'failed'].includes(status)) {
      res.status(422).json(errorResponse('Invalid status'));
      return;
    }

    const payout = await payoutService.updatePayoutStatus(id, status);
    res.json(successResponse(payout));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /admin/payouts/:id
 * Get payout details by ID
 */
router.get('/admin/:id', authenticate, authorize('admin'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const payout = await payoutService.getPayoutById(id);
    
    if (!payout) {
      res.status(404).json(errorResponse('Payout not found'));
      return;
    }

    res.json(successResponse(payout));
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Restaurant Routes
// ═══════════════════════════════════════════════════════════════════════════

/**
 * GET /restaurants/my/payouts
 * Get payout history for the authenticated restaurant
 */
router.get('/restaurants/my', authenticate, authorize('restaurant'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payouts = await payoutService.getUserPayouts(req.userId!);
    res.json(successResponse(payouts));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /restaurants/my/payouts/pending
 * Get pending payout amount for current period
 */
router.get('/restaurants/my/pending', authenticate, authorize('restaurant'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pendingAmount = await payoutService.getPendingAmount(req.userId!, 'restaurant');
    const nextPayoutDate = await payoutService.getNextPayoutDate();

    res.json(successResponse({
      pending_amount: pendingAmount,
      next_payout_date: nextPayoutDate
    }));
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Rider Routes
// ═══════════════════════════════════════════════════════════════════════════

/**
 * GET /riders/my/payouts
 * Get payout history for the authenticated rider
 */
router.get('/riders/my', authenticate, authorize('rider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const payouts = await payoutService.getUserPayouts(req.userId!);
    res.json(successResponse(payouts));
  } catch (err) {
    next(err);
  }
});

/**
 * GET /riders/my/payouts/pending
 * Get pending payout amount for current period
 */
router.get('/riders/my/pending', authenticate, authorize('rider'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const pendingAmount = await payoutService.getPendingAmount(req.userId!, 'rider');
    const nextPayoutDate = await payoutService.getNextPayoutDate();

    res.json(successResponse({
      pending_amount: pendingAmount,
      next_payout_date: nextPayoutDate
    }));
  } catch (err) {
    next(err);
  }
});

export default router;
