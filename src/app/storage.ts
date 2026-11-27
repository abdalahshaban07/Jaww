export function load<T>(key: string, fallback: T): T {
  try { const r = localStorage.getItem(key); return r === null ? fallback : (JSON.parse(r) as T); } catch { return fallback; }
}
export function save(key: string, v: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
}
