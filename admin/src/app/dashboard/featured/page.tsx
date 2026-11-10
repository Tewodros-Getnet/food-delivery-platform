'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface FeaturedPurchase {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  owner_email: string;
  pricing_duration: number;
  amount_paid: string;
  purchase_date: string;
  expires_at: string | null;
  payment_status: 'pending' | 'paid' | 'failed';
  payment_reference: string;
}

type TabType = 'all' | 'active' | 'expired';

export default function FeaturedPlacementsPage() {
  const [purchases, setPurchases] = useState<FeaturedPurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabType>('all');

  useEffect(() => {
    loadPurchases();
  }, []);

  const loadPurchases = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/featured/purchases');
      setPurchases(res.data.data);
    } catch (err) {
      console.error('Failed to load featured purchases', err);
    } finally {
      setLoading(false);
    }
  };

  const filteredPurchases = purchases.filter((p) => {
    if (!p.expires_at) {
      // Pending purchases with null expires_at show in 'all' only
      return activeTab === 'all';
    }
    const now = new Date();
    const expiresAt = new Date(p.expires_at);
    if (activeTab === 'active') return expiresAt > now && p.payment_status === 'paid';
    if (activeTab === 'expired') return expiresAt < now || p.payment_status === 'failed';
    return true;
  });

  const getStatusBadge = (status: string) => {
    const colors = {
      paid: 'bg-green-50 text-green-700',
      pending: 'bg-yellow-50 text-yellow-700',
      failed: 'bg-red-50 text-red-700',
    };
    return (
      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${colors[status as keyof typeof colors] || 'bg-gray-50 text-gray-700'}`}>
        {status}
      </span>
    );
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatExpires = (iso: string | null, status: string) => {
    if (status === 'pending') return <span className="text-gray-500">—</span>;
    if (status === 'failed') return <span className="text-red-600">Payment failed</span>;
    if (!iso) return <span className="text-gray-500">—</span>;
    const expiresAt = new Date(iso);
    const isPast = expiresAt < new Date();
    return (
      <span className={isPast ? 'text-red-600' : 'text-gray-700'}>
        {formatDate(iso)}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Featured Placements</h1>
        <p className="text-gray-500 text-sm mt-0.5">Manage restaurant featured placement purchases</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200">
        {[
          { key: 'all', label: 'All', count: purchases.length },
          { key: 'active', label: 'Active', count: purchases.filter(p => p.expires_at && new Date(p.expires_at) > new Date() && p.payment_status === 'paid').length },
          { key: 'expired', label: 'Expired', count: purchases.filter(p => (p.expires_at && new Date(p.expires_at) < new Date()) || p.payment_status === 'failed').length },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as TabType)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'border-orange-500 text-orange-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            {tab.label} <span className="ml-1.5 text-xs">({tab.count})</span>
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-500" />
          </div>
        ) : filteredPurchases.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-gray-400">
            <svg className="w-12 h-12 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
            <p className="text-sm">No featured placements found</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Restaurant', 'Duration', 'Amount', 'Purchase Date', 'Expires', 'Status'].map((h) => (
                  <th key={h} className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredPurchases.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4">
                    <div>
                      <p className="font-medium text-gray-900">{p.restaurant_name}</p>
                      <p className="text-xs text-gray-500">{p.owner_email}</p>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-gray-700">{p.pricing_duration} days</td>
                  <td className="px-6 py-4 font-semibold text-gray-900">
                    ETB {parseFloat(p.amount_paid).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-6 py-4 text-gray-700">{formatDate(p.purchase_date)}</td>
                  <td className="px-6 py-4">
                    {formatExpires(p.expires_at, p.payment_status)}
                  </td>
                  <td className="px-6 py-4">{getStatusBadge(p.payment_status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
