window.ApiClient = (function () {
  const SESSION_KEY = 'flux_wms_pos_session';
  const inFlight = new Set();

  function getSession() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } }
  function setSession(data) { localStorage.setItem(SESSION_KEY, JSON.stringify(data)); }
  function clearSession() { localStorage.removeItem(SESSION_KEY); }
  function newRequestId() { return 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8); }

  async function call(action, payload = {}, opts = {}) {
    const lockKey = opts.lockKey || action;
    if (opts.preventDouble !== false && inFlight.has(lockKey)) throw new Error('Permintaan sedang diproses, mohon tunggu.');
    const cfg = window.APP_CONFIG || {};
    const sess = getSession();
    const requestId = opts.requestId || newRequestId();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.REQUEST_TIMEOUT_MS || 25000);

    inFlight.add(lockKey);
    try {
      const res = await fetch(cfg.API_BASE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: action,
          token: sess ? sess.token : '',
          location_id: opts.locationId || (sess ? sess.active_location_id : ''),
          request_id: requestId,
          payload: payload
        }),
        signal: controller.signal
      });
      const json = await res.json();
      if (!json.ok) {
        if (json.code === 'UNAUTHORIZED') {
          clearSession();
          if (typeof window.onAuthExpired === 'function') window.onAuthExpired(json.message);
        }
        const err = new Error(json.message || 'Terjadi kesalahan server');
        err.code = json.code;
        err.requestId = requestId;
        throw err;
      }
      return json;
    } catch (err) {
      if (err.name === 'AbortError') {
        const tErr = new Error('Koneksi timeout. Cek riwayat sebelum mengulang.');
        tErr.code = 'TIMEOUT';
        throw tErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      inFlight.delete(lockKey);
    }
  }

  return { call, getSession, setSession, clearSession, newRequestId };
})();
