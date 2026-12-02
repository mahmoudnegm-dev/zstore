export async function api(path, opts = {}) {
  const r = await fetch('/api/public' + path, { method: opts.method || 'GET', headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j;
}
export const money = (n, cur = 'ج.م') => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' ' + cur;
