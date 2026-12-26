// Fetch with a timeout and automatic retries for GETs (serverless cold starts can be slow).
// opts.retries / opts.timeout override the defaults (search suggestions and other
// best-effort calls use retries:1 so the UI never hangs on them).
export async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  const tries = opts.retries || (method === 'GET' ? 3 : 1);
  const timeout = opts.timeout || 25000;
  let last;
  for (let t = 0; t < tries; t++) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch('/api/public' + path, { method, signal: ctl.signal, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (r.status >= 500 && t < tries - 1) { last = new Error(j.error || j.message || 'حدث خطأ'); continue; }
      if (!r.ok) { const e = new Error(j.error || j.message || 'حدث خطأ'); e.status = r.status; e.data = j; throw e; }
      return j;
    } catch (e) { last = e.name === 'AbortError' ? new Error('انتهت مهلة الاتصال') : e; if (e.message && !/fetch|Failed|timeout|مهلة|network/i.test(e.message) && e.name !== 'AbortError' && e.name !== 'TypeError') throw e; }
    finally { clearTimeout(timer); }
  }
  throw last;
}
export const money = (n, cur = 'EGP') => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' ' + cur;
