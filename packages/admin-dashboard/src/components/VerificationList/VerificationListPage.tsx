import { useState, useEffect } from 'react';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';
const API_KEY = sessionStorage.getItem('proova_admin_token') ?? '';

interface VerificationRow {
  id: string;
  missionId: string;
  submissionId: string;
  category: string;
  status: string;
  verdict?: string;
  currentLayer: number;
  createdAt: string;
  completedAt?: string;
}

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-gray-100 text-gray-600',
  L1_PROCESSING: 'bg-yellow-100 text-yellow-700',
  L2_PROCESSING: 'bg-blue-100 text-blue-700',
  L3_REVIEW: 'bg-purple-100 text-purple-700',
  COMPLETED: 'bg-green-100 text-green-700',
  FAILED: 'bg-red-100 text-red-700',
};

export default function VerificationListPage() {
  const [rows, setRows] = useState<VerificationRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/admin/requests`, {
      headers: { 'x-api-key': API_KEY },
    })
      .then((r) => r.json())
      .then((data) => setRows(Array.isArray(data?.requests) ? data.requests : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-center py-12 text-gray-500">Loading...</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Verifications</h1>

      <div className="bg-white rounded-lg border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-left">
            <tr>
              <th className="px-4 py-3">Mission</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Layer</th>
              <th className="px-4 py-3">Verdict</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400">No verifications found</td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs">{row.missionId.slice(0, 12)}...</td>
                  <td className="px-4 py-3">{row.category}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_BADGE[row.status] ?? ''}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">L{row.currentLayer}</td>
                  <td className="px-4 py-3">{row.verdict ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-500">{new Date(row.createdAt).toLocaleDateString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
