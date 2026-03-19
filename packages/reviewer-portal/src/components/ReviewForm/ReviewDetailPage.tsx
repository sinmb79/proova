import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import type { ReviewItem, Verdict } from '../../types';
import { fetchReviewDetail, submitReview } from '../../api';
import VerdictPanel from '../VerdictPanel/VerdictPanel';

export default function ReviewDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [item, setItem] = useState<ReviewItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchReviewDetail(id)
      .then(setItem)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (verdict: Verdict, reasoning: string, confidence: number) => {
    if (!item) return;
    setSubmitting(true);
    try {
      await submitReview(item.requestId, { verdict, reasoning, confidence });
      navigate('/reviews');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="text-center py-12 text-gray-500">Loading...</div>;
  if (error) return <div className="text-center py-12 text-red-500">{error}</div>;
  if (!item) return <div className="text-center py-12 text-gray-400">Not found</div>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left: Submission Details */}
      <div className="lg:col-span-2 space-y-6">
        <div className="bg-white rounded-lg border p-6">
          <h2 className="text-lg font-bold mb-4">Submission Details</h2>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-gray-500">Mission ID</dt>
              <dd className="font-mono">{item.missionId}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Submission ID</dt>
              <dd className="font-mono">{item.submissionId}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Category</dt>
              <dd className="font-medium">{item.category}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Current Layer</dt>
              <dd>L{item.currentLayer}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Report Hash</dt>
              <dd className="font-mono text-xs break-all">{item.reportHash}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Created</dt>
              <dd>{new Date(item.createdAt).toLocaleString()}</dd>
            </div>
          </dl>
        </div>

        {/* L1 Result */}
        {item.l1Result && (
          <div className="bg-white rounded-lg border p-6">
            <h3 className="font-bold mb-3">L1 Automated Verification Result</h3>
            <pre className="bg-gray-50 rounded p-4 text-xs overflow-auto max-h-64">
              {JSON.stringify(item.l1Result, null, 2)}
            </pre>
          </div>
        )}

        {/* L2 Result */}
        {item.l2Result && (
          <div className="bg-white rounded-lg border p-6">
            <h3 className="font-bold mb-3">L2 Cross-Verification Result</h3>
            <pre className="bg-gray-50 rounded p-4 text-xs overflow-auto max-h-64">
              {JSON.stringify(item.l2Result, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Right: Verdict Panel */}
      <div>
        <VerdictPanel onSubmit={handleSubmit} submitting={submitting} />
      </div>
    </div>
  );
}
