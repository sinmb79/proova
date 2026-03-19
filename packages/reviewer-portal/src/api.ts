import type { ReviewItem, ReviewFormData } from './types';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1';

/**
 * API client for reviewer portal.
 *
 * Authentication: Uses a per-session review token passed via x-api-key header.
 * The token is set at login time and stored in sessionStorage.
 * In Phase 2, this will be replaced with JWT-based auth.
 */
function getApiKey(): string {
  return sessionStorage.getItem('proova_review_token') ?? '';
}

export function setApiKey(token: string): void {
  sessionStorage.setItem('proova_review_token', token);
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const key = getApiKey();
  if (!key) {
    throw new Error('Not authenticated. Please enter your review token.');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      ...options?.headers,
    },
  });
  if (!res.ok) throw new Error(`API error: ${res.status} ${res.statusText}`);
  return res.json();
}

/** L3 대기 중인 리뷰 목록 */
export function fetchReviewQueue(): Promise<ReviewItem[]> {
  return apiFetch('/admin/reviews/pending');
}

/** 리뷰 상세 조회 */
export function fetchReviewDetail(id: string): Promise<ReviewItem> {
  return apiFetch(`/admin/reviews/${id}`);
}

/** 리뷰 제출 */
export function submitReview(requestId: string, data: ReviewFormData): Promise<{ ok: boolean }> {
  return apiFetch(`/admin/reviews/${requestId}/submit`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
