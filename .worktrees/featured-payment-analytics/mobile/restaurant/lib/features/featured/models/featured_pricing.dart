class FeaturedPricing {
  final String id;
  final int durationDays;
  final double priceEtb;
  final bool isActive;

  FeaturedPricing({
    required this.id,
    required this.durationDays,
    required this.priceEtb,
    required this.isActive,
  });

  String get displayText => '$durationDays Days - ${priceEtb.toStringAsFixed(0)} ETB';

  factory FeaturedPricing.fromJson(Map<String, dynamic> json) {
    return FeaturedPricing(
      id: json['id'] as String,
      durationDays: json['duration_days'] as int,
      priceEtb: (json['price_etb'] as num).toDouble(),
      isActive: json['is_active'] as bool? ?? true,
    );
  }
}
