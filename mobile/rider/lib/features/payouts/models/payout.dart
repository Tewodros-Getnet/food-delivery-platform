class Payout {
  final String id;
  final String userId;
  final String userRole;
  final double amount;
  final DateTime periodStart;
  final DateTime periodEnd;
  final String status;
  final String? paymentMethod;
  final String? transactionReference;
  final String? notes;
  final DateTime createdAt;
  final DateTime? completedAt;

  Payout({
    required this.id,
    required this.userId,
    required this.userRole,
    required this.amount,
    required this.periodStart,
    required this.periodEnd,
    required this.status,
    this.paymentMethod,
    this.transactionReference,
    this.notes,
    required this.createdAt,
    this.completedAt,
  });

  factory Payout.fromJson(Map<String, dynamic> json) {
    return Payout(
      id: json['id'] as String,
      userId: json['user_id'] as String,
      userRole: json['user_role'] as String,
      amount: (json['amount'] is int)
          ? (json['amount'] as int).toDouble()
          : (json['amount'] as num).toDouble(),
      periodStart: DateTime.parse(json['period_start'] as String),
      periodEnd: DateTime.parse(json['period_end'] as String),
      status: json['status'] as String,
      paymentMethod: json['payment_method'] as String?,
      transactionReference: json['transaction_reference'] as String?,
      notes: json['notes'] as String?,
      createdAt: DateTime.parse(json['created_at'] as String),
      completedAt: json['completed_at'] != null
          ? DateTime.parse(json['completed_at'] as String)
          : null,
    );
  }
}

class PayoutPending {
  final double pendingAmount;
  final DateTime nextPayoutDate;

  PayoutPending({
    required this.pendingAmount,
    required this.nextPayoutDate,
  });

  factory PayoutPending.fromJson(Map<String, dynamic> json) {
    return PayoutPending(
      pendingAmount: (json['pending_amount'] is int)
          ? (json['pending_amount'] as int).toDouble()
          : (json['pending_amount'] as num).toDouble(),
      nextPayoutDate: DateTime.parse(json['next_payout_date'] as String),
    );
  }
}
