let onUnauthorized = () => {};
export const setUnauthorizedHandler = f => { onUnauthorized = f; };
export async function api(path, { method = 'GET', body, raw } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  let r;
  try {
    r = await fetch('/api' + path, { method, signal: ctl.signal, headers: body && !raw ? { 'Content-Type': 'application/json' } : raw ? { 'Content-Type': 'application/octet-stream' } : {}, body: body ? (raw ? body : JSON.stringify(body)) : undefined, credentials: 'same-origin' });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'انتهت مهلة الاتصال بالخادم' : 'تعذّر الاتصال بالخادم');
  } finally { clearTimeout(timer); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith('/auth/login')) onUnauthorized();
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j;
}
export const money = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const dt = s => (s || '').slice(0, 16).replace('T', ' ');
export const today = () => new Date().toLocaleDateString('sv-SE');
export const monthStart = () => today().slice(0, 8) + '01';

