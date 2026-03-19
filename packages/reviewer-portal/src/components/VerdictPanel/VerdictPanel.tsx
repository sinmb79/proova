import { useState } from 'react';
import type { Verdict } from '../../types';

interface Props {
  onSubmit: (verdict: Verdict, reasoning: string, confidence: number) => void;
  submitting: boolean;
}

const VERDICT_OPTIONS: Array<{ value: Verdict; label: string; color: string; desc: string }> = [
  { value: 'VERIFIED', label: 'Verified', color: 'bg-emerald-500', desc: 'Mission fully solved' },
  { value: 'PROGRESS', label: 'Progress', color: 'bg-blue-500', desc: 'Meaningful progress made' },
  { value: 'INCONCLUSIVE', label: 'Inconclusive', color: 'bg-gray-500', desc: 'Cannot determine' },
  { value: 'REJECTED', label: 'Rejected', color: 'bg-red-500', desc: 'Invalid or fraudulent' },
];

export default function VerdictPanel({ onSubmit, submitting }: Props) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [reasoning, setReasoning] = useState('');
  const [confidence, setConfidence] = useState(5);

  const canSubmit = verdict !== null && reasoning.trim().length >= 20;

  return (
    <div className="bg-white rounded-lg border p-6 sticky top-4">
      <h3 className="font-bold text-lg mb-4">Your Verdict</h3>

      {/* Verdict Selection */}
      <div className="space-y-2 mb-6">
        {VERDICT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setVerdict(opt.value)}
            className={`w-full text-left px-4 py-3 rounded-lg border-2 transition ${
              verdict === opt.value
                ? 'border-proova-600 bg-proova-50'
                : 'border-gray-200 hover:border-gray-300'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className={`w-3 h-3 rounded-full ${opt.color}`} />
              <div>
                <div className="font-medium text-sm">{opt.label}</div>
                <div className="text-xs text-gray-500">{opt.desc}</div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Confidence Slider */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Confidence: {confidence}/10
        </label>
        <input
          type="range"
          min={1}
          max={10}
          value={confidence}
          onChange={(e) => setConfidence(parseInt(e.target.value))}
          className="w-full accent-proova-600"
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>Low</span>
          <span>High</span>
        </div>
      </div>

      {/* Reasoning */}
      <div className="mb-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Reasoning <span className="text-gray-400">(min 20 chars)</span>
        </label>
        <textarea
          value={reasoning}
          onChange={(e) => setReasoning(e.target.value)}
          rows={5}
          placeholder="Explain your verdict..."
          className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-proova-500 focus:border-proova-500 outline-none"
        />
      </div>

      {/* Submit */}
      <button
        onClick={() => verdict && onSubmit(verdict, reasoning, confidence)}
        disabled={!canSubmit || submitting}
        className={`w-full py-3 rounded-lg font-medium text-white transition ${
          canSubmit && !submitting
            ? 'bg-proova-600 hover:bg-proova-700'
            : 'bg-gray-300 cursor-not-allowed'
        }`}
      >
        {submitting ? 'Submitting...' : 'Submit Review'}
      </button>
    </div>
  );
}
