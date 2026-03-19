import { useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';
const API_KEY = sessionStorage.getItem('proova_admin_token') ?? '';

interface DashboardStats {
  total: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
  byVerdict: Record<string, number>;
  recentActivity: Array<{ date: string; count: number }>;
}

const VERDICT_COLORS: Record<string, string> = {
  VERIFIED: '#10b981',
  PROGRESS: '#3b82f6',
  INCONCLUSIVE: '#6b7280',
  REJECTED: '#ef4444',
};

const CATEGORY_COLORS: Record<string, string> = {
  MATH: '#3b82f6',
  RESEARCH: '#10b981',
  COLD_CASE: '#f59e0b',
};

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/admin/stats`, {
      headers: { 'x-api-key': API_KEY },
    })
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {
        // Fallback mock data for dev
        setStats({
          total: 147,
          byStatus: { COMPLETED: 98, L1_PROCESSING: 12, L2_PROCESSING: 8, L3_REVIEW: 5, PENDING: 20, FAILED: 4 },
          byCategory: { MATH: 72, RESEARCH: 45, COLD_CASE: 30 },
          byVerdict: { VERIFIED: 52, PROGRESS: 28, INCONCLUSIVE: 12, REJECTED: 6 },
          recentActivity: [
            { date: '03/12', count: 15 }, { date: '03/13', count: 22 },
            { date: '03/14', count: 18 }, { date: '03/15', count: 30 },
            { date: '03/16', count: 25 }, { date: '03/17', count: 20 },
            { date: '03/18', count: 17 },
          ],
        });
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-center py-12 text-gray-500">Loading...</div>;
  if (!stats) return null;

  const verdictData = Object.entries(stats.byVerdict).map(([name, value]) => ({ name, value }));
  const categoryData = Object.entries(stats.byCategory).map(([name, value]) => ({ name, value }));

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Dashboard</h1>

      {/* KPI Cards */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <StatCard label="Total Verifications" value={stats.total} />
        <StatCard label="Completed" value={stats.byStatus['COMPLETED'] ?? 0} color="text-emerald-600" />
        <StatCard label="In Progress" value={(stats.byStatus['L1_PROCESSING'] ?? 0) + (stats.byStatus['L2_PROCESSING'] ?? 0) + (stats.byStatus['L3_REVIEW'] ?? 0)} color="text-blue-600" />
        <StatCard label="Failed" value={stats.byStatus['FAILED'] ?? 0} color="text-red-600" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-2 gap-6 mb-8">
        {/* Activity Bar Chart */}
        <div className="bg-white rounded-lg border p-6">
          <h3 className="font-bold mb-4">Recent Activity (7 days)</h3>
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={stats.recentActivity}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Verdict Pie Chart */}
        <div className="bg-white rounded-lg border p-6">
          <h3 className="font-bold mb-4">Verdict Distribution</h3>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie data={verdictData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                {verdictData.map((entry) => (
                  <Cell key={entry.name} fill={VERDICT_COLORS[entry.name] ?? '#6b7280'} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category breakdown */}
      <div className="bg-white rounded-lg border p-6">
        <h3 className="font-bold mb-4">By Category</h3>
        <div className="flex gap-6">
          {categoryData.map((cat) => (
            <div key={cat.name} className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[cat.name] ?? '#999' }} />
              <span className="text-sm font-medium">{cat.name}</span>
              <span className="text-sm text-gray-500">{cat.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, color = 'text-gray-900' }: { label: string; value: number; color?: string }) {
  return (
    <div className="bg-white rounded-lg border p-4">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`text-3xl font-bold mt-1 ${color}`}>{value}</p>
    </div>
  );
}
