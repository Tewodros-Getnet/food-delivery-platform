import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class DeepLinkService {
  static final DeepLinkService _instance = DeepLinkService._internal();
  factory DeepLinkService() => _instance;
  DeepLinkService._internal();

  final _appLinks = AppLinks();
  StreamSubscription<Uri>? _linkSubscription;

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
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(
                  txRef != null 
                    ? 'Payment successful! Your restaurant is now featured.'
                    : 'Payment successful!',
                ),
                backgroundColor: Colors.green,
                duration: const Duration(seconds: 4),
              ),
            );
            // Navigate to featured history to see the purchase
            GoRouter.of(context).go('/featured-history');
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

  /// Dispose resources
  void dispose() {
    _linkSubscription?.cancel();
  }
}