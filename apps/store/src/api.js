// Fetch with a timeout and automatic retries for GETs (serverless cold starts can be slow).
export async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  const tries = method === 'GET' ? 3 : 1;
  let last;
  for (let t = 0; t < tries; t++) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch('/api/public' + path, { method, signal: ctl.signal, headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status >= 500 && t < tries - 1) { last = new Error(j.error || 'حدث خطأ'); continue; }
      if (!r.ok) throw new Error(j.error || 'حدث خطأ');
      return j;
    } catch (e) { last = e.name === 'AbortError' ? new Error('انتهت مهلة الاتصال') : e; if (e.message && !/fetch|Failed|timeout|مهلة|network/i.test(e.message) && e.name !== 'AbortError' && e.name !== 'TypeError') throw e; }
    finally { clearTimeout(timer); }
  }
  throw last;
}
export const money = (n, cur = 'EGP') => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' ' + cur;

