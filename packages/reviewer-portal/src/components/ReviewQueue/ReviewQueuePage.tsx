import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { ReviewItem, Category } from '../../types';
import { fetchReviewQueue } from '../../api';

const CATEGORY_COLORS: Record<Category, string> = {
  MATH: 'bg-blue-100 text-blue-800',
  RESEARCH: 'bg-green-100 text-green-800',
  COLD_CASE: 'bg-amber-100 text-amber-800',
};

export default function ReviewQueuePage() {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<Category | 'ALL'>('ALL');

  useEffect(() => {
    fetchReviewQueue()
      .then(setItems)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = filterCategory === 'ALL'
    ? items
    : items.filter((i) => i.category === filterCategory);

  if (loading) return <div className="text-center py-12 text-gray-500">Loading review queue...</div>;
  if (error) return <div className="text-center py-12 text-red-500">Error: {error}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Review Queue</h1>
        <div className="flex gap-2">
          {(['ALL', 'MATH', 'RESEARCH', 'COLD_CASE'] as const).map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`px-3 py-1 rounded-full text-sm font-medium transition ${
                filterCategory === cat
                  ? 'bg-proova-600 text-white'
                  : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
              }`}
            >
              {cat === 'ALL' ? 'All' : cat.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-400">No pending reviews</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <Link
              key={item.id}
              to={`/reviews/${item.id}`}
              className="block bg-white rounded-lg border border-gray-200 p-4 hover:border-proova-500 hover:shadow-sm transition"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${CATEGORY_COLORS[item.category]}`}>
                    {item.category}
                  </span>
                  <span className="font-mono text-sm text-gray-600">
                    Mission #{item.missionId.slice(0, 8)}
                  </span>
                </div>
                <div className="flex items-center gap-4 text-sm text-gray-500">
                  <span>Layer {item.currentLayer}</span>
                  <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                  <span className="text-proova-600 font-medium">Review →</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
