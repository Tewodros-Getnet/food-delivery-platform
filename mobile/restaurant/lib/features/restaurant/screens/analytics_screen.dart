import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import 'package:go_router/go_router.dart';
import 'dart:math' as math;
import '../../../core/network/dio_client.dart';
import '../../../core/constants/api_constants.dart';
import '../../../core/widgets/retry_widget.dart';
import '../../payouts/screens/payout_history_screen.dart';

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

class RestaurantAnalyticsScreen extends ConsumerStatefulWidget {
  const RestaurantAnalyticsScreen({super.key});

  @override
  ConsumerState<RestaurantAnalyticsScreen> createState() =>
      _RestaurantAnalyticsScreenState();
}

class _RestaurantAnalyticsScreenState
    extends ConsumerState<RestaurantAnalyticsScreen> {
  Map<String, dynamic>? _data;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(dioClientProvider)
          .dio
          .get(ApiConstants.myRestaurantAnalytics);
      setState(() {
        _data = res.data['data'] as Map<String, dynamic>;
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _error = _parseError(e);
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Analytics'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _load,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? RetryWidget(error: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      // Featured Status Banner
                      _buildFeaturedStatusBanner(),
                      const SizedBox(height: 20),
                      // View Payouts Button
                      ElevatedButton.icon(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => const PayoutHistoryScreen(),
                            ),
                          );
                        },
                        icon: const Icon(Icons.account_balance_wallet),
                        label: const Text('View Payouts'),
                        style: ElevatedButton.styleFrom(
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                      ),
                      const SizedBox(height: 20),
                      _buildKpiRow(),
                      const SizedBox(height: 20),
                      _buildRevenueChart(),
                      const SizedBox(height: 20),
                      _buildRatingCard(),
                      const SizedBox(height: 20),
                      _buildTopItemsCard(),
                      const SizedBox(height: 20),
                      _buildOrdersByStatusCard(),
                      const SizedBox(height: 20),
                      _buildRecentOrdersCard(),
                    ],
                  ),
                ),
    );
  }

  // ── Featured Status Banner ────────────────────────────────────────────────
  Widget _buildFeaturedStatusBanner() {
    final featuredUntil = _data!['featuredUntil'] as String?;
    final cs = Theme.of(context).colorScheme;

    if (featuredUntil != null) {
      final expiresAt = DateTime.tryParse(featuredUntil);
      if (expiresAt != null && expiresAt.isAfter(DateTime.now())) {
        // Featured and active
        final daysLeft = expiresAt.difference(DateTime.now()).inDays;
        return Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [
                Colors.green.shade50,
                Colors.green.shade100,
              ],
            ),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: Colors.green.shade300),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.green,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(
                  Icons.star_rounded,
                  color: Colors.white,
                  size: 24,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Featured Restaurant ✨',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: Colors.green,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Active until ${_formatDate(expiresAt)} ($daysLeft ${daysLeft == 1 ? 'day' : 'days'} left)',
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.green.shade800,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      }
    }

    // Not featured or expired
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: cs.outlineVariant),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: cs.primary.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(
              Icons.star_outline,
              color: cs.primary,
              size: 24,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Not currently featured',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Boost visibility and attract more customers',
                  style: TextStyle(
                    fontSize: 12,
                    color: cs.onSurface.withValues(alpha: 0.6),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          ElevatedButton(
            onPressed: () {
              context.push('/featured-purchase');
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: cs.primary,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
              ),
            ),
            child: const Text(
              'Get Featured',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }

  String _formatDate(DateTime date) {
    final months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];
    return '${months[date.month - 1]} ${date.day}, ${date.year}';
  }

  // ── Revenue bar chart: Today / 7 Days / 30 Days ─────────────────────────
  Widget _buildRevenueChart() {
    final today = double.tryParse(_data!['today']['netEarnings'].toString()) ?? 0.0;
    final week  = double.tryParse(_data!['week']['netEarnings'].toString()) ?? 0.0;
    final month = double.tryParse(_data!['month']['netEarnings'].toString()) ?? 0.0;

    final cs = Theme.of(context).colorScheme;
    final bars = [
      _BarData(label: 'Today', value: today, color: cs.primary),
      _BarData(label: '7 Days', value: week, color: Colors.orange),
      _BarData(label: '30 Days', value: month, color: Colors.green.shade600),
    ];

    return _SectionCard(
      title: 'Net Earnings (ETB)',
      child: SizedBox(
        height: 180,
        child: _BarChart(bars: bars),
      ),
    );
  }

  // ── KPI row: Today / Week / Month ─────────────────────────────────────────
  Widget _buildKpiRow() {
    final today = _data!['today'] as Map<String, dynamic>;
    final week = _data!['week'] as Map<String, dynamic>;
    final month = _data!['month'] as Map<String, dynamic>;
    final commissionRate = _data!['commissionRate'] ?? 15;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Performance',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
                child: _KpiCard(
              label: 'Today',
              orders: int.tryParse(today['orders'].toString()) ?? 0,
              grossSales: double.tryParse(today['grossSales'].toString()) ?? 0.0,
              commission: double.tryParse(today['totalCommission'].toString()) ?? 0.0,
              netEarnings: double.tryParse(today['netEarnings'].toString()) ?? 0.0,
              commissionRate: commissionRate,
              color: Theme.of(context).colorScheme.primary,
            )),
            const SizedBox(width: 8),
            Expanded(
                child: _KpiCard(
              label: '7 Days',
              orders: int.tryParse(week['orders'].toString()) ?? 0,
              grossSales: double.tryParse(week['grossSales'].toString()) ?? 0.0,
              commission: double.tryParse(week['totalCommission'].toString()) ?? 0.0,
              netEarnings: double.tryParse(week['netEarnings'].toString()) ?? 0.0,
              commissionRate: commissionRate,
              color: Colors.orange,
            )),
            const SizedBox(width: 8),
            Expanded(
                child: _KpiCard(
              label: '30 Days',
              orders: int.tryParse(month['orders'].toString()) ?? 0,
              grossSales: double.tryParse(month['grossSales'].toString()) ?? 0.0,
              commission: double.tryParse(month['totalCommission'].toString()) ?? 0.0,
              netEarnings: double.tryParse(month['netEarnings'].toString()) ?? 0.0,
              commissionRate: commissionRate,
              color: Colors.green.shade600,
            )),
          ],
        ),
      ],
    );
  }

  // ── Rating + avg prep time ────────────────────────────────────────────────
  Widget _buildRatingCard() {
    final rating = double.tryParse(_data!['restaurantRating'].toString()) ?? 0.0;
    final avgPrep = _data!['avgPrepTimeMinutes'] != null
        ? double.tryParse(_data!['avgPrepTimeMinutes'].toString())
        : null;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
            color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Average Rating',
                    style: TextStyle(
                        color: Theme.of(context)
                            .colorScheme
                            .onSurface
                            .withValues(alpha: 0.55),
                        fontSize: 12)),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.star, color: Colors.amber, size: 20),
                    const SizedBox(width: 4),
                    Text(
                      rating.toStringAsFixed(1),
                      style: const TextStyle(
                          fontSize: 22, fontWeight: FontWeight.bold),
                    ),
                    Text(' / 5',
                        style: TextStyle(
                            color: Theme.of(context)
                                .colorScheme
                                .onSurface
                                .withValues(alpha: 0.35),
                            fontSize: 14)),
                  ],
                ),
              ],
            ),
          ),
          if (avgPrep != null)
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Avg Prep Time',
                      style: TextStyle(
                          color: Theme.of(context)
                              .colorScheme
                              .onSurface
                              .withValues(alpha: 0.55),
                          fontSize: 12)),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      const Icon(Icons.timer_outlined,
                          color: Colors.orange, size: 20),
                      const SizedBox(width: 4),
                      Text(
                        '${avgPrep.toStringAsFixed(0)} min',
                        style: const TextStyle(
                            fontSize: 22, fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  // ── Top menu items ────────────────────────────────────────────────────────
  Widget _buildTopItemsCard() {
    final items = (_data!['topItems'] as List<dynamic>?) ?? [];
    if (items.isEmpty) return const SizedBox.shrink();

    return _SectionCard(
      title: 'Top Items (30 days)',
      child: Column(
        children: items.asMap().entries.map((e) {
          final i = e.key;
          final item = e.value as Map<String, dynamic>;
          final name = item['item_name'] as String;
          final qty = int.tryParse(item['total_quantity'].toString()) ?? 0;
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              children: [
                Container(
                  width: 24,
                  height: 24,
                  decoration: BoxDecoration(
                    color: i == 0
                        ? Colors.amber
                        : i == 1
                            ? Colors.grey.shade400
                            : Colors.brown.shade300,
                    shape: BoxShape.circle,
                  ),
                  child: Center(
                    child: Text(
                      '${i + 1}',
                      style: const TextStyle(
                          color: Colors.white,
                          fontSize: 11,
                          fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                    child: Text(name, style: const TextStyle(fontSize: 13))),
                Text(
                  '$qty ${qty == 1 ? 'order' : 'orders'}',
                  style: TextStyle(
                      color: Theme.of(context)
                          .colorScheme
                          .onSurface
                          .withValues(alpha: 0.5),
                      fontSize: 12),
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  // ── Orders by status ──────────────────────────────────────────────────────
  Widget _buildOrdersByStatusCard() {
    final statuses = (_data!['ordersByStatus'] as List<dynamic>?) ?? [];
    if (statuses.isEmpty) return const SizedBox.shrink();

    final statusColors = <String, Color>{
      'delivered': Colors.green,
      'cancelled': Colors.red,
      'confirmed': Colors.blue,
      'ready_for_pickup': Colors.orange,
      'rider_assigned': Colors.purple,
      'picked_up': Colors.teal,
      'pending_acceptance': Colors.amber,
      'pending_payment': Colors.grey,
      'payment_failed': Colors.red,
    };

    return _SectionCard(
      title: 'Orders by Status (30 days)',
      child: Column(
        children: statuses.map((s) {
          final status = s['status'] as String;
          final count = int.tryParse(s['count'].toString()) ?? 0;
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: statusColors[status] ?? Colors.grey,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    status.replaceAll('_', ' '),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
                Text(
                  '$count',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  // ── Recent orders ─────────────────────────────────────────────────────────
  Widget _buildRecentOrdersCard() {
    final orders = (_data!['recentOrders'] as List<dynamic>?) ?? [];
    if (orders.isEmpty) return const SizedBox.shrink();

    return _SectionCard(
      title: 'Recent Orders',
      child: Column(
        children: orders.map((o) {
          final order = o as Map<String, dynamic>;
          final status = order['status'] as String;
          final total = double.tryParse(order['total'].toString()) ?? 0.0;
          final summary = order['items_summary'] as String? ?? '';
          final createdAt = DateTime.tryParse(order['created_at'] as String);

          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '#${(order['id'] as String).substring(0, 8)}',
                        style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 13,
                            fontFamily: 'monospace'),
                      ),
                      if (summary.isNotEmpty)
                        Text(
                          summary,
                          style: TextStyle(
                              color: Theme.of(context)
                                  .colorScheme
                                  .onSurface
                                  .withValues(alpha: 0.5),
                              fontSize: 11),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      'ETB ${total.toStringAsFixed(0)}',
                      style: const TextStyle(
                          fontWeight: FontWeight.bold, fontSize: 13),
                    ),
                    if (createdAt != null)
                      Text(
                        '${createdAt.toLocal().toString().substring(11, 16)}',
                        style: const TextStyle(
                            color: Colors.black38, fontSize: 11),
                      ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: status == 'delivered'
                            ? Colors.green.shade50
                            : status == 'cancelled'
                                ? Colors.red.shade50
                                : Colors.blue.shade50,
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        status.replaceAll('_', ' '),
                        style: TextStyle(
                          fontSize: 10,
                          color: status == 'delivered'
                              ? Colors.green.shade700
                              : status == 'cancelled'
                                  ? Colors.red.shade700
                                  : Colors.blue.shade700,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }
}

// ── Reusable widgets ──────────────────────────────────────────────────────────

class _KpiCard extends StatelessWidget {
  final String label;
  final int orders;
  final double grossSales;
  final double commission;
  final double netEarnings;
  final dynamic commissionRate;
  final Color color;

  const _KpiCard({
    required this.label,
    required this.orders,
    required this.grossSales,
    required this.commission,
    required this.netEarnings,
    required this.commissionRate,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: color.withAlpha(20),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withAlpha(60)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label,
              style: TextStyle(
                  color: color, fontSize: 11, fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Text(
            '$orders',
            style: TextStyle(
                fontSize: 22, fontWeight: FontWeight.bold, color: color),
          ),
          Text(
            'orders',
            style: TextStyle(color: color.withAlpha(180), fontSize: 11),
          ),
          const SizedBox(height: 8),
          Text(
            'Gross: ETB ${grossSales.toStringAsFixed(0)}',
            style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w500,
                color: color.withAlpha(200)),
          ),
          Text(
            'Commission ($commissionRate%): -ETB ${commission.toStringAsFixed(0)}',
            style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w500,
                color: Colors.red),
          ),
          const Divider(height: 8, thickness: 1),
          Text(
            'Net: ETB ${netEarnings.toStringAsFixed(0)}',
            style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: color),
          ),
        ],
      ),
    );
  }
}

class _SectionCard extends StatelessWidget {
  final String title;
  final Widget child;

  const _SectionCard({required this.title, required this.child});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
            color: Theme.of(context).colorScheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title,
              style:
                  const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
  }
}

// ── Bar chart ─────────────────────────────────────────────────────────────────

class _BarData {
  final String label;
  final double value;
  final Color color;
  const _BarData(
      {required this.label, required this.value, required this.color});
}

class _BarChart extends StatelessWidget {
  final List<_BarData> bars;
  const _BarChart({required this.bars});

  @override
  Widget build(BuildContext context) {
    final maxVal = bars.map((b) => b.value).fold(0.0, math.max);

    return Column(
      children: [
        Expanded(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: bars.map((bar) {
              final fraction = maxVal > 0 ? bar.value / maxVal : 0.0;
              return Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      // Value label on top of bar
                      Text(
                        bar.value >= 1000
                            ? '${(bar.value / 1000).toStringAsFixed(1)}k'
                            : bar.value.toStringAsFixed(0),
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                          color: bar.color,
                        ),
                      ),
                      const SizedBox(height: 4),
                      // Bar
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 600),
                        curve: Curves.easeOut,
                        height: fraction * 110,
                        decoration: BoxDecoration(
                          color: bar.color,
                          borderRadius: const BorderRadius.vertical(
                              top: Radius.circular(6)),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),
        ),
        // Baseline
        Builder(builder: (context) => Container(
            height: 1,
            color: Theme.of(context).colorScheme.outlineVariant)),
        const SizedBox(height: 8),
        // Labels
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
          children: bars
              .map((bar) => Expanded(
                    child: Text(
                      bar.label,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey[600],
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ))
              .toList(),
        ),
      ],
    );
  }
}
