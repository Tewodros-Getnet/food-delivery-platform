import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/featured/providers/featured_provider.dart';

class DeepLinkService {
  static final DeepLinkService _instance = DeepLinkService._internal();
  factory DeepLinkService() => _instance;
  DeepLinkService._internal();

  final _appLinks = AppLinks();
  StreamSubscription<Uri>? _linkSubscription;
  WidgetRef? _ref;

  /// Set Riverpod ref for accessing providers
  void setRef(WidgetRef ref) {
    _ref = ref;
  }

  /// Initialize deep link listening
  Future<void> initialize(BuildContext context) async {
    try {
      // Handle initial link when app is opened from terminated state
      final initialUri = await _appLinks.getInitialAppLink();
      if (initialUri != null && context.mounted) {
        _handleDeepLink(context, initialUri);
      }

      // Handle deep links when app is already running
      _linkSubscription = _appLinks.allUriLinkStream.listen(
        (Uri uri) {
          if (context.mounted) {
            _handleDeepLink(context, uri);
          }
        },
        onError: (err) {
          debugPrint('Deep link error: $err');
        },
      );
    } catch (e) {
      debugPrint('Failed to initialize deep links: $e');
    }
  }

  /// Handle incoming deep link
  void _handleDeepLink(BuildContext context, Uri uri) {
    debugPrint('Received deep link: $uri');
    
    try {
      // Expected format: fooddelivery://restaurant/reset-password?token=xyz
      // or tana://payment-success or tana://payment-failed
      if (uri.scheme == 'fooddelivery' && uri.host == 'restaurant') {
        final path = uri.path;
        final queryParams = uri.queryParameters;
        
        if (path == '/reset-password' && queryParams.containsKey('token')) {
          final token = queryParams['token'];
          if (token != null && token.isNotEmpty && context.mounted) {
            // Navigate to reset password screen
            GoRouter.of(context).go('/reset-password?token=$token');
          }
        }
      } else if (uri.scheme == 'tana') {
        // Handle Chapa payment redirects
        if (uri.host == 'payment-success') {
          if (context.mounted) {
            final txRef = uri.queryParameters['tx_ref'];
            if (txRef == null || txRef.isEmpty) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(
                  content: Text('Invalid payment reference. Please check your purchase history.'),
                  backgroundColor: Colors.orange,
                  duration: Duration(seconds: 4),
                ),
              );
              GoRouter.of(context).go('/featured-history');
              return;
            }

            // Verify payment reference with backend before showing success
            _verifyPaymentAndShowResult(context, txRef);
          }
        } else if (uri.host == 'payment-failed') {
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Payment failed. Please try again.'),
                backgroundColor: Colors.red,
                duration: Duration(seconds: 4),
              ),
            );
            // Navigate back to featured purchase screen
            GoRouter.of(context).go('/featured-purchase');
          }
        }
      }
    } catch (e) {
      debugPrint('Failed to handle deep link: $e');
    }
  }

  /// Verify payment reference with backend and show appropriate message
  Future<void> _verifyPaymentAndShowResult(BuildContext context, String txRef) async {
    if (_ref == null) {
      debugPrint('DeepLinkService: Riverpod ref not set, cannot verify payment');
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Could not verify payment. Please check your purchase history.'),
            backgroundColor: Colors.orange,
            duration: Duration(seconds: 4),
          ),
        );
        GoRouter.of(context).go('/featured-history');
      }
      return;
    }

    try {
      // Call verification endpoint via provider
      final featuredService = _ref!.read(featuredProvider);
      final purchase = await featuredService.verifyPaymentReference(txRef);
      
      if (context.mounted) {
        if (purchase.paymentStatus == 'paid') {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Payment successful! Your restaurant is now featured.'),
              backgroundColor: Colors.green,
              duration: Duration(seconds: 4),
            ),
          );
        } else if (purchase.paymentStatus == 'pending') {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Payment is being processed. Check back shortly.'),
              backgroundColor: Colors.orange,
              duration: Duration(seconds: 4),
            ),
          );
        } else {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Payment verification failed. Please contact support.'),
              backgroundColor: Colors.red,
              duration: Duration(seconds: 4),
            ),
          );
        }
        
        // Navigate to purchase history
        GoRouter.of(context).go('/featured-history');
      }
    } catch (e) {
      debugPrint('Payment verification failed: $e');
      
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(e.toString().contains('not found') 
              ? 'This payment does not belong to your restaurant.'
              : 'Could not verify payment. Please check your purchase history.'),
            backgroundColor: Colors.red,
            duration: const Duration(seconds: 4),
          ),
        );
        GoRouter.of(context).go('/featured-history');
      }
    }
  }

  /// Dispose resources
  void dispose() {
    _linkSubscription?.cancel();
  }
}