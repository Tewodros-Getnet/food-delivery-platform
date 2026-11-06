'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Payout {
  id: string;
  user_id: string;
  user_role: 'restaurant' | 'rider';
  amount: number;
  period_start: string;
  period_end: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  payment_method?: string;
  transaction_reference?: string;
  notes?: string;
  created_at: string;
  completed_at?: string;
  display_name?: string;
  email?: string;
}

interface PayoutGenerationResult {
  message: string;
  restaurants: Payout[];
  riders: Payout[];
}

type Tab = 'pending' | 'completed' | 'all';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(d: string) {
  return new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function getLastWeek() {
  const end = new Date();
  end.setDate(end.getDate() - end.getDay()); // Last Sunday
  const start = new Date(end);
  start.setDate(start.getDate() - 6); // Previous Monday
  return {
    start: start.toISOString().split('T')[0],
    end: end.toISOString().split('T')[0]
  };
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function PayoutsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('pending');
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(true);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [selectedPayout, setSelectedPayout] = useState<Payout | null>(null);
  
  // Generate payout form
  const [periodStart, setPeriodStart] = useState(getLastWeek().start);
  const [periodEnd, setPeriodEnd] = useState(getLastWeek().end);
  const [generating, setGenerating] = useState(false);
  
  // Complete payout form
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [notes, setNotes] = useState('');
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    loadPayouts();
  }, [activeTab]);

  async function loadPayouts() {
    setLoading(true);
    try {
      let response;
      if (activeTab === 'pending') {
        response = await api.get('/payouts/admin/pending');
      } else {
        const params: any = {};
        if (activeTab === 'completed') params.status = 'completed';
        response = await api.get('/payouts/admin/history', { params });
        setPayouts(response.data.data.payouts || response.data.data);
        setLoading(false);
        return;
      }
      setPayouts(response.data.data);
    } catch (err: any) {
      console.error('Failed to load payouts:', err);
      alert(err.response?.data?.error || 'Failed to load payouts');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    try {
      const response = await api.post<{ data: PayoutGenerationResult }>('/payouts/admin/generate', {
        period_start: periodStart,
        period_end: periodEnd
      });
      alert(response.data.data.message);
      setShowGenerateModal(false);
      loadPayouts();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to generate payouts');
    } finally {
      setGenerating(false);
    }
  }

  async function handleComplete() {
    if (!selectedPayout) return;
    setCompleting(true);
    try {
      await api.put(`/payouts/admin/${selectedPayout.id}/complete`, {
        transaction_reference: transactionRef,
        payment_method: paymentMethod,
        notes
      });
      alert('Payout marked as completed');
      setShowCompleteModal(false);
      setTransactionRef('');
      setPaymentMethod('Bank Transfer');
      setNotes('');
      setSelectedPayout(null);
      loadPayouts();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to complete payout');
    } finally {
      setCompleting(false);
    }
  }

  function openCompleteModal(payout: Payout) {
    setSelectedPayout(payout);
    setShowCompleteModal(true);
  }

  const statusColors: Record<string, string> = {
    pending: 'bg-yellow-100 text-yellow-800',
    processing: 'bg-blue-100 text-blue-800',
    completed: 'bg-green-100 text-green-800',
    failed: 'bg-red-100 text-red-800'
  };

  const roleColors: Record<string, string> = {
    restaurant: 'bg-purple-100 text-purple-800',
    rider: 'bg-blue-100 text-blue-800'
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Payouts Management</h1>
        <button
          onClick={() => setShowGenerateModal(true)}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          + Generate Payouts
        </button>
      </div>

      {/* Tabs */}
      <div className="flex space-x-4 border-b border-gray-200 mb-6">
        {(['pending', 'completed', 'all'] as Tab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`pb-2 px-1 capitalize ${
              activeTab === tab
                ? 'border-b-2 border-blue-600 text-blue-600 font-medium'
                : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Payouts Table */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading payouts...</div>
      ) : payouts.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No payouts found</div>
      ) : (
        <div className="bg-white rounded-lg shadow overflow-hidden">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">User</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Role</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Period</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Transaction Ref</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {payouts.map((payout) => (
                <tr key={payout.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-gray-900">{payout.display_name || 'N/A'}</div>
                    <div className="text-sm text-gray-500">{payout.email}</div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${roleColors[payout.user_role]}`}>
                      {payout.user_role}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">
                    ETB {payout.amount.toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    {fmt(payout.period_start)} - {fmt(payout.period_end)}
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${statusColors[payout.status]}`}>
                      {payout.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    {payout.transaction_reference || '-'}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    {payout.status === 'pending' && (
                      <button
                        onClick={() => openCompleteModal(payout)}
                        className="text-blue-600 hover:text-blue-800 font-medium"
                      >
                        Mark Complete
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Generate Payouts Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Generate Payouts</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Period Start</label>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Period End</label>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button
                onClick={() => setShowGenerateModal(false)}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
                disabled={generating}
              >
                Cancel
              </button>
              <button
                onClick={handleGenerate}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                disabled={generating}
              >
                {generating ? 'Generating...' : 'Generate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complete Payout Modal */}
      {showCompleteModal && selectedPayout && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-xl font-bold mb-4">Complete Payout</h2>
            <div className="mb-4 p-3 bg-gray-50 rounded">
              <div className="text-sm text-gray-600">User: {selectedPayout.display_name}</div>
              <div className="text-lg font-bold text-gray-900">ETB {selectedPayout.amount.toFixed(2)}</div>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Transaction Reference</label>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="e.g., TXN-123456"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                >
                  <option>Bank Transfer</option>
                  <option>Mobile Money</option>
                  <option>Chapa</option>
                  <option>Cash</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Additional notes..."
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button
                onClick={() => {
                  setShowCompleteModal(false);
                  setTransactionRef('');
                  setPaymentMethod('Bank Transfer');
                  setNotes('');
                  setSelectedPayout(null);
                }}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg"
                disabled={completing}
              >
                Cancel
              </button>
              <button
                onClick={handleComplete}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                disabled={completing || !transactionRef}
              >
                {completing ? 'Processing...' : 'Mark Complete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
