/** Client of the dev-server review API (`../reviewApi.ts`). Both calls reject when the API is not there (static build). */
export type ReviewKind = 'tiles' | 'missions';

export async function fetchReviews<T>(kind: ReviewKind): Promise<Record<string, T>> {
  const r = await fetch(`/api/reviews/${kind}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`GET ${kind}: ${r.status}`);
  const j = (await r.json()) as { reviews?: Record<string, T> };
  return j.reviews ?? {};
}

/** Writes the review into the repo; resolves to the repo-relative path. */
export async function postReview(kind: ReviewKind, id: string, review: unknown): Promise<string> {
  const r = await fetch(`/api/reviews/${kind}/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(review),
  });
  const j = (await r.json().catch(() => ({}))) as { path?: string; error?: string };
  if (!r.ok || !j.path) throw new Error(j.error ?? `POST ${kind}/${id}: ${r.status}`);
  return j.path;
}

/** Deletes one saved review file (no error when there is none); resolves to how many files were removed. */
export async function deleteReview(kind: ReviewKind, id: string): Promise<number> {
  const r = await fetch(`/api/reviews/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'X-Annotator': 'reset' } });
  const j = (await r.json().catch(() => ({}))) as { deleted?: number; error?: string };
  if (!r.ok) throw new Error(j.error ?? `DELETE ${kind}/${id}: ${r.status}`);
  return j.deleted ?? 0;
}

/** Deletes EVERY saved review file of the mode; resolves to how many files were removed. */
export async function deleteAllReviews(kind: ReviewKind): Promise<number> {
  const r = await fetch(`/api/reviews/${kind}`, { method: 'DELETE', headers: { 'X-Annotator': 'reset' } });
  const j = (await r.json().catch(() => ({}))) as { deleted?: number; error?: string };
  if (!r.ok) throw new Error(j.error ?? `DELETE ${kind}: ${r.status}`);
  return j.deleted ?? 0;
}

/** Keys that must not trigger anything while the user types or holds a button focused. */
export const isTyping = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
