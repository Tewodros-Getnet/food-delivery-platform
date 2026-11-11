import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/constants/api_constants.dart';
import '../models/featured_pricing.dart';
import '../models/featured_purchase.dart';

final featuredProvider = Provider<FeaturedService>((ref) {
  return FeaturedService(ref.read(dioClientProvider));
});

class FeaturedService {
  final DioClient _dioClient;

  FeaturedService(this._dioClient);

  Future<List<FeaturedPricing>> fetchPricingTiers() async {
    try {
      final res = await _dioClient.dio.get('/restaurants/featured/pricing');
      final data = res.data['data'] as List<dynamic>;
      return data.map((json) => FeaturedPricing.fromJson(json as Map<String, dynamic>)).toList();
    } catch (e) {
      throw _parseError(e);
    }
  }

  Future<String> purchaseFeaturedPlacement(String pricingId) async {
    try {
      final res = await _dioClient.dio.post(
        '/restaurants/my/featured/purchase',
        data: {'pricing_id': pricingId},
      );
      final data = res.data['data'] as Map<String, dynamic>;
      return data['checkout_url'] as String;
    } catch (e) {
      throw _parseError(e);
    }
  }

  Future<List<FeaturedPurchase>> fetchPurchaseHistory() async {
    try {
      final res = await _dioClient.dio.get('/restaurants/my/featured/history');
      final data = res.data['data'] as List<dynamic>;
      return data.map((json) => FeaturedPurchase.fromJson(json as Map<String, dynamic>)).toList();
    } catch (e) {
      throw _parseError(e);
    }
  }

  /// Verify that a payment reference belongs to this restaurant
  /// Returns the purchase if valid, throws if invalid/not found
  Future<FeaturedPurchase> verifyPaymentReference(String txRef) async {
    try {
      final res = await _dioClient.dio.get('/restaurants/my/featured/verify/$txRef');
      final data = res.data['data'] as Map<String, dynamic>;
      return FeaturedPurchase.fromJson(data);
    } catch (e) {
      throw _parseError(e);
    }
  }

  String _parseError(Object e) {
    if (e is DioException) {
      final data = e.response?.data;
      if (data is Map<String, dynamic>) {
        final msg = data['message'] ?? data['error'];
        if (msg is String && msg.isNotEmpty) return msg;
      }
      switch (e.type) {
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
          return 'Connection timed out. Please check your internet.';
        case DioExceptionType.connectionError:
          return 'Could not reach the server. Check your connection.';
        default:
          return 'Something went wrong. Please try again.';
      }
    }
    return e.toString().replaceFirst('Exception: ', '');
  }
}
