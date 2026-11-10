class FeaturedPurchase {
  final String id;
  final String restaurantId;
  final String pricingId;
  final DateTime purchaseDate;
  final DateTime? expiresAt;
  final String paymentStatus;
  final double amountPaid;
  final DateTime createdAt;

  FeaturedPurchase({
    required this.id,
    required this.restaurantId,
    required this.pricingId,
    required this.purchaseDate,
    this.expiresAt,
    required this.paymentStatus,
    required this.amountPaid,
    required this.createdAt,
  });

  factory FeaturedPurchase.fromJson(Map<String, dynamic> json) {
    return FeaturedPurchase(
      id: json['id'] as String,
      restaurantId: json['restaurant_id'] as String,
      pricingId: json['pricing_id'] as String,
      purchaseDate: DateTime.parse(json['purchase_date'] as String),
      expiresAt: json['expires_at'] != null ? DateTime.parse(json['expires_at'] as String) : null,
      paymentStatus: json['payment_status'] as String,
      amountPaid: (json['amount_paid'] as num).toDouble(),
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
