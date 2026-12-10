// Live-data error status (production hardening).
//
// The app used to fall back to demo/localStorage data silently whenever a
// Supabase read failed, so a broken live connection looked exactly like
// working demo data. This module holds ONE piece of shared state — the
// latest live-load failure (or null when live data is healthy) — and lets
// the Layout banner (and any page) subscribe to it. It never throws and
// never stores user data, only a short error message.
//
// Rules:
//   - reportLiveError() is called ONLY when Supabase IS configured and a
//     load that should have succeeded failed (see loadFromSupabase).
//   - Demo mode (Supabase not configured) never reports — demo data there
//     is the explicit, intended data source, not a fallback.
//   - A successful load clears the error.
type Listener = (err: string | null) => void;

let lastError: string | null = null;
const listeners = new Set<Listener>();

export function getLiveError(): string | null {
  return lastError;
}

export function reportLiveError(msg: string): void {
  if (lastError === msg) return;
  lastError = msg;
  listeners.forEach((fn) => fn(msg));
}

export function clearLiveError(): void {
  if (!lastError) return;
  lastError = null;
  listeners.forEach((fn) => fn(null));
}

export function onLiveError(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
