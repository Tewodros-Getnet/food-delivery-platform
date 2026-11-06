export type PayoutStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type UserRole = 'restaurant' | 'rider';

export interface Payout {
  id: string;
  user_id: string;
  user_role: UserRole;
  amount: number;
  period_start: Date;
  period_end: Date;
  status: PayoutStatus;
  payment_method?: string;
  transaction_reference?: string;
  notes?: string;
  created_at: Date;
  completed_at?: Date;
}

export interface PayoutGenerationResult {
  restaurants: Payout[];
  riders: Payout[];
}

export interface PayoutSummary {
  user_id: string;
  user_role: UserRole;
  amount: number;
  order_count: number;
}
