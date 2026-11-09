'use strict';
/* Google Drive sync of radio/podcast library across devices.
   Data goes ONLY to the user's own Google Drive (hidden appDataFolder, scope drive.appdata).
   A different filename and localStorage prefix than אוהל משה, so the two apps never overwrite each other.
   Merge: per item, last write wins (by updatedAt); deletions are tombstones. */
(() => {
  const CID = '707791163738-ghqmkchunncuaal7mqgd3ro7uvo6f9qm.apps.googleusercontent.com';
  const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const FNAME = 'israeli-radio-sync.json';
  const LSK = { on: 'ir_sync_on', tok: 'ir_sync_tok', state: 'ir_sync_state', last: 'ir_sync_last', fid: 'ir_sync_fid' };
  const KEYS = {
    pods: 'israeli-radio-podcasts',
    pos: 'israeli-radio-podcast-pos',
    prefs: 'israeli-radio-podcast-prefs',
    favs: 'israeli-radio-favorites',
    hidden: 'israeli-radio-hidden',
    custom: 'israeli-radio-custom'
  };
  const WATCH = new Set(Object.values(KEYS));
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
  const jset = (k, v) => _set.call(localStorage, k, JSON.stringify(v));
  const _set = Storage.prototype.setItem;
  let status = 'idle', err = '', busy = false, applying = false, timer = null, tokenClient = null, gisP = null;

  const norm = u => {
    try { const x = new URL(u); x.hash = ''; let h = x.href; if (h.endsWith('/')) h = h.slice(0, -1); return h.toLowerCase(); } catch { return String(u || '').toLowerCase(); }
  };

  function localItems() {
    const L = {};
    (jget(KEYS.pods, []) || []).forEach(p => { if (p && p.url) L['pod:' + norm(p.url)] = p; });
    Object.entries(jget(KEYS.pos, {}) || {}).forEach(([u, v]) => { L['pos:' + norm(u)] = v; });
    const prefs = jget(KEYS.prefs, null); if (prefs) L['prefs'] = prefs;
    (jget(KEYS.favs, []) || []).forEach(id => { L['fav:' + id] = true; });
    (jget(KEYS.hidden, []) || []).forEach(id => { L['hid:' + id] = true; });
    (jget(KEYS.custom, []) || []).forEach((s, i) => {
      const id = s && (s.id || s.url || ('c' + i));
      if (s) L['custom:' + id] = s;
    });
    return L;
  }
  const hint = (k, v) => (k.startsWith('pos:') && v && (v.at || v.t || v.updatedAt)) || (k === 'prefs' && v && v.at) || (k.startsWith('pod:') && v && v.addedAt) || 0;

  function stamp() {
    const S = jget(LSK.state, {}), L = localItems(), now = Date.now();
    for (const [k, v] of Object.entries(L)) {
      const p = S[k];
      if (!p || p.v == null || JSON.stringify(p.v) !== JSON.stringify(v)) S[k] = { u: Math.max(now, (p && p.u + 1) || 0, hint(k, v)), v };
    }
    for (const [k, p] of Object.entries(S)) if (p.v != null && !(k in L)) S[k] = { u: now, v: null };
    return S;
  }
  function merge(A, B) { const M = { ...A }; for (const [k, b] of Object.entries(B || {})) if (!M[k] || b.u > M[k].u) M[k] = b; return M; }

  function apply(M) {
    const oldPods = jget(KEYS.pods, []) || [];
    const pods = [];
    const seen = new Set();
    // keep local order first, then append remote-only
    oldPods.forEach(p => {
      if (!p || !p.url) return;
      const k = 'pod:' + norm(p.url);
      const x = M[k];
      if (x && x.v == null) return; // tombstone
      const v = (x && x.v) || p;
      pods.push(v); seen.add(norm(v.url));
    });
    Object.entries(M).forEach(([k, x]) => {
      if (!k.startsWith('pod:') || !x.v || seen.has(norm(x.v.url))) return;
      pods.push(x.v); seen.add(norm(x.v.url));
    });
    const pos = {};
    const fav = [];
    const hid = [];
    const custom = [];
    let prefs = jget(KEYS.prefs, null);
    for (const [k, x] of Object.entries(M)) {
      if (k.startsWith('pos:') && x.v != null) pos[k.slice(4)] = x.v;
      else if (k === 'prefs' && x.v != null) prefs = x.v;
      else if (k.startsWith('fav:') && x.v != null) fav.push(k.slice(4));
      else if (k.startsWith('hid:') && x.v != null) hid.push(k.slice(4));
      else if (k.startsWith('custom:') && x.v != null) custom.push(x.v);
    }
    applying = true;
    try {
      jset(KEYS.pods, pods);
      jset(KEYS.pos, pos);
      if (prefs) jset(KEYS.prefs, prefs);
      else localStorage.removeItem(KEYS.prefs);
      jset(KEYS.favs, fav);
      jset(KEYS.hidden, hid);
      jset(KEYS.custom, custom);
    } finally { applying = false; }
    try { if (typeof window.irAfterSync === 'function') window.irAfterSync(); } catch (e) { console.warn('irAfterSync', e); }
  }

  const useRedirect = () => /Android|iPhone|iPad/i.test(navigator.userAgent) || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const iosStandalone = () => !!navigator.standalone || (/iPhone|iPad|iPod/i.test(navigator.userAgent) && matchMedia('(display-mode: standalone)').matches);
  const loadGis = () => gisP || (gisP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = ok; s.onerror = () => no(new Error('טעינת Google נכשלה')); document.head.appendChild(s); }));
  const tokValid = () => { const t = jget(LSK.tok, null); return t && t.at && t.exp > Date.now() + 60e3 ? t.at : null; };
  function startRedirect(promptVal) {
    const st = Math.random().toString(36).slice(2);
    _set.call(localStorage, 'ir_sync_oauth_state', st);
    _set.call(localStorage, 'ir_sync_return', location.hash || '');
    const p = { client_id: CID, redirect_uri: new URL('oauth.html', location.href.split('#')[0]).href, response_type: 'token', scope: SCOPE, state: st, include_granted_scopes: 'true' };
    if (promptVal) p.prompt = promptVal;
    location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(p);
    return new Promise(() => {});
  }
  function gisToken(promptVal) {
    return loadGis().then(() => new Promise((ok, no) => {
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CID, scope: SCOPE, prompt: promptVal || '',
        callback: r => { if (r.error) return no(new Error(r.error)); jset(LSK.tok, { at: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 }); ok(r.access_token); },
        error_callback: e => no(new Error(e.type || 'auth'))
      });
      tokenClient.requestAccessToken();
    }));
  }
  function token(interactive) {
    const at = tokValid(); if (at) return Promise.resolve(at);
    if (!interactive) {
      if (!useRedirect()) return gisToken('none');
      return Promise.reject(new Error('need-login'));
    }
    if (useRedirect()) return startRedirect(jget(LSK.on, false) ? '' : 'consent');
    return gisToken(jget(LSK.on, false) ? '' : 'consent');
  }
  function maybeSilentRedirect() {
    if (iosStandalone() || !useRedirect() || !jget(LSK.on, false) || tokValid()) return false;
    try { if (sessionStorage.getItem('ir_sync_silent_tried')) return false; } catch {}
    if (localStorage.getItem('ir_sync_silent_ok') === 'false') return false;
    try { sessionStorage.setItem('ir_sync_silent_tried', '1'); } catch {}
    startRedirect('none');
    return true;
  }
  async function api(url, opt = {}, at) {
    const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + at, ...(opt.headers || {}) } });
    if (r.status === 401) { localStorage.removeItem(LSK.tok); throw new Error('need-login'); }
    if (!r.ok) throw new Error('Drive ' + r.status);
    return r;
  }
  async function fileId(at) {
    let id = localStorage.getItem(LSK.fid); if (id) return id;
    const r = await (await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${FNAME}'`)}&fields=files(id)`, {}, at)).json();
    id = r.files && r.files[0] && r.files[0].id; if (id) _set.call(localStorage, LSK.fid, id); return id || null;
  }
  async function download(at) {
    const id = await fileId(at); if (!id) return null;
    try { return (await (await api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {}, at)).json()).items || {}; }
    catch (e) { if (/404/.test(e.message)) { localStorage.removeItem(LSK.fid); return null; } throw e; }
  }
  async function upload(at, items) {
    const body = JSON.stringify({ app: 'israeli-radio', v: 1, saved: new Date().toISOString(), items });
    const id = await fileId(at);
    if (id) return api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body }, at);
    const b = 'irsync' + Date.now(), meta = JSON.stringify({ name: FNAME, parents: ['appDataFolder'], mimeType: 'application/json' });
    const r = await (await api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b },
      body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` }, at)).json();
    _set.call(localStorage, LSK.fid, r.id);
  }

  async function sync(interactive = false) {
    if (busy || (!interactive && !jget(LSK.on, false))) return;
    busy = true; setStatus('syncing');
    try {
      const at = await token(interactive);
      const S = stamp(), R = await download(at), M = merge(S, R || {});
      applying = true; try { apply(M); } finally { applying = false; }
      if (!R || JSON.stringify(M) !== JSON.stringify(R)) await upload(at, M);
      jset(LSK.state, M); jset(LSK.on, true); jset(LSK.last, Date.now()); setStatus('ok');
    } catch (e) { err = e.message; setStatus(e.message === 'need-login' ? 'login' : 'error'); }
    finally { busy = false; }
  }
  const schedule = (ms = 4000) => { if (applying || !jget(LSK.on, false)) return; clearTimeout(timer); timer = setTimeout(() => sync(false), ms); };
  Storage.prototype.setItem = function (k, v) { _set.call(this, k, v); if (this === localStorage && WATCH.has(k)) schedule(); };

  function disconnect() {
    const t = jget(LSK.tok, null);
    if (t && window.google && google.accounts) try { google.accounts.oauth2.revoke(t.at, () => {}); } catch {}
    [LSK.on, LSK.tok, LSK.state, LSK.last, LSK.fid, 'ir_sync_silent_ok'].forEach(k => localStorage.removeItem(k));
    setStatus('idle');
    hideMenu();
  }

  function label() {
    const last = jget(LSK.last, 0), on = jget(LSK.on, false);
    if (status === 'syncing') return 'מסנכרן…';
    if (status === 'login') return 'צריך להתחבר שוב ל-Google';
    if (status === 'error') return 'הסנכרון נכשל';
    return on ? '✓ מחובר' + (last ? ' · ' + new Date(last).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' }) : '') : 'התחבר עם Google';
  }
  function hideMenu() { const m = document.getElementById('ir-sync-menu'); if (m) m.remove(); }
  function setStatus(s) { status = s; topBtn(); }
  function topBtn() {
    let b = document.getElementById('ir-glogin');
    if (!b) {
      const h = document.querySelector('header.app-header');
      if (!h) return;
      const wrap = document.createElement('div');
      wrap.className = 'ir-glogin-wrap';
      b = document.createElement('button');
      b.type = 'button';
      b.id = 'ir-glogin';
      b.className = 'ir-glogin';
      wrap.appendChild(b);
      h.appendChild(wrap);
      b.addEventListener('click', ev => {
        ev.preventDefault();
        const on = jget(LSK.on, false) && status !== 'login';
        if (!on) { hideMenu(); sync(true); return; }
        let m = document.getElementById('ir-sync-menu');
        if (m) { hideMenu(); return; }
        m = document.createElement('div');
        m.id = 'ir-sync-menu';
        m.className = 'ir-sync-menu';
        m.innerHTML = `<div class="ir-sync-st">${label()}</div>
          <button type="button" id="ir-sync-now">סנכרן עכשיו</button>
          <button type="button" id="ir-sync-off">התנתק</button>`;
        b.after(m);
        m.querySelector('#ir-sync-now').onclick = () => { hideMenu(); sync(true); };
        m.querySelector('#ir-sync-off').onclick = () => { if (confirm('להפסיק לסנכרן? הנתונים במכשיר וב-Google Drive יישארו.')) disconnect(); };
      });
      document.addEventListener('click', ev => {
        const m = document.getElementById('ir-sync-menu');
        if (!m) return;
        if (!m.contains(ev.target) && ev.target !== b && !b.contains(ev.target)) hideMenu();
      });
    }
    const on = jget(LSK.on, false) && status !== 'login';
    b.classList.toggle('on', on);
    b.title = on ? 'הספרייה, המועדפים וההעדפות מסונכרנים ל-Google Drive שלך' : 'התחברו עם Google כדי לזכור את הספרייה בין המכשירים';
    if (status === 'syncing') { b.innerHTML = '⟳ מסנכרן'; return; }
    if (!on) {
      b.innerHTML = '<svg viewBox="0 0 48 48" width="16" height="16" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg> התחבר עם Google';
      return;
    }
    b.textContent = status === 'login' ? 'יש להתחבר שוב' : '✓ מחובר';
  }

  setInterval(() => document.visibilityState === 'visible' && schedule(0), 3 * 60e3);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { clearTimeout(timer); sync(false); }
    else if (!maybeSilentRedirect()) schedule(500);
  });
  const boot = () => {
    topBtn();
    if (localStorage.getItem('ir_sync_after_login')) { localStorage.removeItem('ir_sync_after_login'); sync(true); }
    else if (!maybeSilentRedirect()) schedule(1500);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.irSync = { sync, disconnect };
})();
