'use strict';
/* ============================================================
   별메모장 — 구글 로그인 + 내 구글 드라이브(앱 전용 공간) 동기화
   드라이브 파일: n.{페이지 id}.json = 페이지 한 장, img.{번호} = 사진 한 장
   index.html 의 S, cfg, DB 등을 함께 씁니다 (실행할 때만 참조).
   ============================================================ */
const CONF = window.STAR_CONFIG || {};
const SESSION_KEY = 'smemo.session';
const SCOPE = 'openid email https://www.googleapis.com/auth/drive.appdata';
const POLL_MS = 10000;
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const configured = () => !!(CONF.clientId && CONF.authUrl);
const syncOn = () => !!(S.user && !cfg.localOnly);
const loadSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; } };
const saveSession = s => { try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch (e) {} };
const failure = (code, message) => Object.assign(new Error(message || code), { code });
const timed = (url, opt = {}, ms = 45000) => fetch(url, Object.assign({ signal: AbortSignal.timeout(ms) }, opt));

/* ---------- 로그인 ---------- */
let access = null;   // { token, until }
// Apps Script 는 본문을 글자로 보내야 다른 주소에서 부를 수 있음 (Content-Type 을 따로 넣지 않기)
async function authCall(body) {
  const r = await (await timed(CONF.authUrl, { method: 'POST', body: JSON.stringify(body) })).json();
  if (!r.ok) throw failure(r.error === 'relogin' ? 'relogin' : 'auth', r.error === 'relogin' ? '구글 연결이 끊겼어요' : '로그인 서버 오류: ' + r.error);
  if (r.access_token) access = { token: r.access_token, until: Date.now() + (r.expires_in - 120) * 1000 };
  return r;
}
async function accessToken() {
  if (access && Date.now() < access.until) return access.token;
  const s = loadSession(); if (!s) throw failure('relogin', '로그인이 필요해요');
  await authCall({ action: 'token', sid: s.sid });
  return access.token;
}
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
const redirectUri = () => new URL('oauth.html', location.origin + location.pathname).href;
const PENDING_KEY = 'smemo.login';
async function startLogin() {
  if (!configured()) { toast('구글 연결 설정이 아직 안 되어 있어요'); return; }
  const verifier = random(48), nonce = random(18);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  // PC 프로그램: 구글은 프로그램 속 화면에서의 로그인을 막으므로 기본 브라우저에서 로그인하고, 결과만 이 컴퓨터 안에서 돌려받음
  const port = host ? await askHost('loginstart', 'loginport:') : '';
  const state = port ? `pc.${port}.${nonce}` : `web.${nonce}`;
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
  const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: CONF.clientId, redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent select_account', state, code_challenge: challenge, code_challenge_method: 'S256',
  });
  if (port) { host.postMessage('openlogin:' + url); toast('열린 인터넷 창에서 구글 로그인을 마쳐 주세요'); }
  else location.assign(url);
}
function askHost(message, prefix) {
  return new Promise(resolve => {
    const done = v => { clearTimeout(t); host.removeEventListener('message', on); resolve(v); };
    const on = e => { if (typeof e.data === 'string' && e.data.startsWith(prefix)) done(e.data.slice(prefix.length)); };
    const t = setTimeout(() => done(''), 3000);
    host.addEventListener('message', on); host.postMessage(message);
  });
}
// 로그인 뒤 돌아온 값(code, state) 처리
async function finishLogin(query) {
  const p = new URLSearchParams(query);
  let pend = null; try { pend = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch (e) {}
  if (!pend || p.get('state') !== pend.state) return;
  localStorage.removeItem(PENDING_KEY);
  if (!p.get('code')) { toast('로그인을 취소했어요'); return; }
  setStatus('syncing');
  try {
    const r = await authCall({ action: 'exchange', code: p.get('code'), verifier: pend.verifier, redirect_uri: redirectUri() });
    saveSession({ sid: r.sid, email: r.email });
    await onUser({ email: r.email });
  } catch (e) { console.warn(e); setStatus('auth', e.message); toast('로그인하지 못했어요: ' + e.message); }
}

/* ---------- 드라이브 ---------- */
async function api(url, opt = {}, again = true) {
  const headers = Object.assign({}, opt.headers, { Authorization: 'Bearer ' + await accessToken() });
  const r = await timed(url, Object.assign({}, opt, { headers }));
  if (r.status === 401 && again) { access = null; return api(url, opt, false); }
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    if (text.includes('storageQuotaExceeded')) throw failure('quota', '구글 드라이브 저장 공간이 가득 찼어요');
    if (r.status === 403 && /insufficient/i.test(text)) throw failure('relogin', '드라이브 저장 허용이 필요해요');
    throw failure('http', `드라이브 오류 ${r.status}`);
  }
  return r;
}
async function listFiles() {
  const out = []; let pageToken = '';
  do {
    const q = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,appProperties)' });
    if (pageToken) q.set('pageToken', pageToken);
    const r = await (await api(DRIVE + '?' + q)).json();
    out.push(...r.files); pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}
async function writeFile(id, name, body, props) {
  const meta = id ? { appProperties: props } : { name, appProperties: props, parents: ['appDataFolder'] };
  const bd = 'star' + random(12);
  const data = new Blob([`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n`, body, `\r\n--${bd}--`]);
  const url = UPLOAD + (id ? '/' + id : '') + '?uploadType=multipart&fields=id';
  return (await api(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: data })).json();
}
const readFile = async id => (await api(`${DRIVE}/${id}?alt=media`)).text();
const removeFile = id => api(`${DRIVE}/${id}`, { method: 'DELETE' });

/* ---------- 사진 따로 저장 ----------
   드라이브의 페이지에는 사진 대신 작은 그림 주소(번호)만 넣고, 사진은 img.{번호} 로 한 번만 올림 → 글자만 고치면 글자만 오감 */
const IMG_BY_H = new Map(), H_BY_IMG = new Map(), REMOTE_IMG = new Map();
const IMG_SRC_RE = /src="(data:image\/[^"]+)"/g, CM_SRC_RE = /src="data:image\/svg\+xml;cmimg=([a-z0-9]+)\.\d+,[^"]*"/g;
const CM_PH = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="80"><rect width="100%" height="100%" fill="#eee"/><text x="50%" y="55%" text-anchor="middle" font-size="15" fill="#888">사진을 아직 못 받았어요</text></svg>');
const isCm = d => d.startsWith('data:image/svg+xml;cmimg=');
function imgHash(d) {
  let h = H_BY_IMG.get(d); if (h) return h;
  let a = 0xdeadbeef ^ d.length, b = 0x41c6ce57 ^ d.length;
  for (let i = 0; i < d.length; i++) { const k = d.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
  h = (a >>> 0).toString(36).padStart(7, '0') + (b >>> 0).toString(36).padStart(7, '0') + d.length.toString(36);
  H_BY_IMG.set(d, h); IMG_BY_H.set(h, d);
  return h;
}
async function packImgs(html) {
  const map = new Map();
  for (const m of html.matchAll(IMG_SRC_RE)) {
    const d = m[1]; if (map.has(d) || isCm(d)) continue;
    const h = imgHash(d);
    if (!REMOTE_IMG.has(h)) REMOTE_IMG.set(h, (await writeFile('', 'img.' + h, d, {})).id);
    map.set(d, `data:image/svg+xml;cmimg=${h}.1,${CM_PH}`);
  }
  return html.replace(IMG_SRC_RE, (all, d) => map.has(d) ? `src="${map.get(d)}"` : all);
}
async function unpackImgs(html) {
  if (html.indexOf(';cmimg=') < 0) return html;
  const need = [...new Set([...html.matchAll(CM_SRC_RE)].map(m => m[1]))];
  if (need.some(h => !IMG_BY_H.has(h))) for (const n of S.notes.values()) for (const m of (n.content || '').matchAll(IMG_SRC_RE)) if (!isCm(m[1])) imgHash(m[1]);
  for (const h of need) {
    if (IMG_BY_H.has(h) || !REMOTE_IMG.has(h)) continue;
    const d = await readFile(REMOTE_IMG.get(h));
    IMG_BY_H.set(h, d); H_BY_IMG.set(d, h);
  }
  return html.replace(CM_SRC_RE, (all, h) => IMG_BY_H.has(h) ? `src="${IMG_BY_H.get(h)}"` : all);
}

/* ---------- 동기화 ---------- */
const wire = n => ({ id: n.id, parentId: n.parentId || '', title: n.title || '', icon: n.icon || '', content: n.content || '', created: n.created || 0, updated: n.updated || 0, order: n.order || 0, pinned: !!n.pinned, deleted: n.deleted || 0 });
// _base = 마지막으로 드라이브와 맞춘 판(그때의 updated). 드라이브 값이 이것과 다르면 다른 기기에서 바꾼 것
let syncT;
function scheduleSync(ms = 1500) { if (!syncOn()) return; clearTimeout(syncT); syncT = setTimeout(sync, ms); }
const typingNow = () => Date.now() - (S.lastInput || 0) < 1800;
async function sync(force) {
  if (!syncOn()) { setStatus(cfg.localOnly || !configured() ? 'local' : 'auth'); return; }
  if (!force && typingNow()) { clearTimeout(syncT); syncT = setTimeout(sync, 2000); return; }
  if (S.syncing) { S.again = true; return; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  clearTimeout(syncT);
  S.syncing = true;
  const email = S.user.email, same = () => S.user && S.user.email === email;
  if (force || anyDirty()) setStatus('syncing');
  flushEditor();
  try {
    const remote = new Map(), files = await listFiles();
    for (const f of files) {
      if (f.name.startsWith('img.')) { REMOTE_IMG.set(f.name.slice(4), f.id); continue; }
      const m = /^n\.([a-z0-9]+)\.json$/.exec(f.name); if (!m) continue;
      const x = { fid: f.id, u: Number(f.appProperties && f.appProperties.u) || 0 };
      const old = remote.get(m[1]);
      if (!old) remote.set(m[1], x);
      else { const [keep, drop] = x.u > old.u ? [x, old] : [old, x]; remote.set(m[1], keep); await removeFile(drop.fid); }
    }
    await pull(remote, same);
    for (const n of [...S.notes.values()].filter(n => n._dirty)) { if (!same()) return; await push(n, remote.get(n.id)); }
    if (!same()) return;
    S.lastSync = Date.now(); S.err = 0;
    setStatus(anyDirty() ? 'pending' : 'ok');
    if (anyDirty()) scheduleSync(2000);
    if (!S.first) { S.first = true; afterFirstSync(); }
  } catch (e) {
    if (!same()) return;
    console.warn('동기화 오류', e);
    if (e.code === 'relogin') { setStatus('auth', e.message); return; }
    S.err++;
    setStatus(navigator.onLine ? 'error' : 'offline', e.name === 'TimeoutError' ? '응답이 너무 늦어요' : e.message);
    scheduleSync(Math.min(60000, 4000 * S.err));
  } finally {
    S.syncing = false;
    if (S.again) { S.again = false; scheduleSync(300); }
  }
}
async function pull(remote, same) {
  const got = [];
  for (const [id, x] of remote) {
    const l = get(id);
    if (l && l._base === x.u) continue;
    const r = JSON.parse(await readFile(x.fid));
    r.content = await unpackImgs(r.content || '');
    if (!same()) return;
    const cur = get(id);
    if (cur && cur._dirty) {
      if (cur.content === r.content && cur.title === r.title) { cur._base = x.u; if (cur.updated <= x.u) cur._dirty = false; persist(cur); continue; }
      if (cur._base !== undefined) {
        // 두 곳에서 같은 페이지를 고침 → 다른 기기 것은 새 페이지로 남기고, 이 기기 것을 올림
        cur._base = x.u;
        newNote(cur.parentId, { title: (r.title || '제목 없음') + ' (다른 기기에서 쓴 내용)', icon: r.icon, content: r.content, order: cur.order + 1 });
        persist(cur); renderSide(); toast('두 기기에서 같이 고친 페이지가 있어 둘 다 남겼어요');
        continue;
      }
      if (cur.updated > x.u) { cur._base = x.u; persist(cur); continue; }
    }
    got.push(Object.assign(wire(r), { id, _base: x.u }));
  }
  applyRemote(got);
}
async function push(n, x) {
  const w = wire(n);
  w.content = await packImgs(w.content);
  const res = await writeFile(x ? x.fid : '', `n.${n.id}.json`, JSON.stringify(w), { u: String(w.updated) });
  const l = get(n.id); if (!l) return;
  l._base = w.updated;
  if (l.updated === w.updated) l._dirty = false;
  persist(l);
  return res;
}

/* ---------- 로그인 상태 ---------- */
async function onUser(u) {
  const owner = (await DB.get('owner')) || '';
  if (owner && owner !== u.email) {
    // 이 기기에 다른 계정의 메모가 남아 있으면 비우고 새 계정 것을 받음
    S.notes.clear(); await DB.clearNotes(); await DB.verClear(); verPrev.clear(); verT.clear(); S.cur = null; renderSide(); showEmpty('메모를 불러오는 중…');
  } else if (!owner) {
    for (const n of [...S.notes.values()]) {   // 로그인 전 이 기기에서 쓴 메모 올리기 (손대지 않은 '시작하기'는 빼고)
      if (n.title === '시작하기' && n.content === WELCOME) { S.notes.delete(n.id); DB.del(n.id); if (S.cur === n) S.cur = null; continue; }
      n._dirty = true; delete n._base; persist(n);
    }
    renderSide();
  }
  await DB.set('owner', u.email);
  S.user = u; cfg.localOnly = false; saveCfg(); S.first = false;
  if (S.modal && $('#loginBox', S.modal)) closeModal();
  setStatus('syncing');
  sync(true);
}
function cloudInit() {
  setInterval(() => { if (!document.hidden && syncOn() && S.status !== 'auth' && !S.err) sync(); }, POLL_MS);
  const back = () => { if (!document.hidden && syncOn() && Date.now() - S.lastSync > 3000) sync(); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  if (host) host.addEventListener('message', e => { if (typeof e.data === 'string' && e.data.startsWith('oauth:')) finishLogin(e.data.slice(6)); });
  // oauth.html 이 넘겨준 로그인 결과
  let ret = ''; try { ret = sessionStorage.getItem('smemo.oauth') || ''; sessionStorage.removeItem('smemo.oauth'); } catch (e) {}
  if (ret) { finishLogin(ret); return; }
  const s = loadSession();
  if (s && !cfg.localOnly) onUser({ email: s.email }).catch(e => console.warn(e));
  else if (configured() && !cfg.localOnly) { setStatus('auth'); askLogin(); }
  else { setStatus('local'); afterFirstSync(true); }
}
// 처음 켰을 때 뜨는 안내
function askLogin() {
  if (S.modal && $('#loginBox', S.modal)) return;
  const back = modal('별메모장 시작하기', `<div class="modal-b" id="loginBox">
    <p>내 <b>구글 드라이브</b>에 저장해서 PC·휴대폰에서 같은 메모를 써요.</p>
    <ol style="padding-left:20px;line-height:1.8">
      <li>아래 <b>구글 계정으로 로그인</b>을 눌러요</li>
      <li>내 계정을 골라요 (학교 계정이 막히면 개인 Gmail)</li>
      <li><b>드라이브에 앱 데이터 저장</b>을 <b>허용</b>해요 (체크 칸이 있으면 꼭 체크)</li>
    </ol>
    <p style="font-size:13px;color:var(--muted)">별메모장은 드라이브의 앱 전용 공간만 쓰고, 다른 파일은 볼 수 없어요.</p>
    <div class="btns"><button class="btn primary" id="lgGoogle" style="width:100%">G&nbsp; 구글 계정으로 로그인</button></div>
    <div class="btns" style="margin-top:14px"><button class="btn" id="lgLocal" style="border:0;color:var(--muted)">로그인 없이 이 기기에서만 쓰기</button></div></div>`);
  $('#lgGoogle', back).onclick = () => startLogin().catch(e => toast(e.message));
  $('#lgLocal', back).onclick = () => { cfg.localOnly = true; saveCfg(); closeModal(); setStatus('local'); afterFirstSync(true); };
}
async function logout() {
  if (!S.user) return;
  flushEditor(); flushPersist();
  if (anyDirty()) await sync(true);
  if (!confirm(anyDirty() ? '아직 올라가지 않은 메모가 있어요. 로그아웃하면 이 기기에서 지워져요. 그래도 로그아웃할까요?' : '로그아웃하면 이 기기에 있던 메모가 화면에서 사라져요 (드라이브에는 그대로 있어요). 로그아웃할까요?')) return;
  const s = loadSession();
  saveSession(null); access = null; S.user = null; S.notes.clear(); S.cur = null; REMOTE_IMG.clear();
  await DB.clearNotes(); await DB.set('owner', ''); await DB.verClear(); verPrev.clear(); verT.clear();
  closeModal(); renderSide(); showEmpty(''); setStatus('auth');
  if (s) authCall({ action: 'logout', sid: s.sid }).catch(() => {});
}
// 동기화 버튼: 바로 맞추고 상황을 보여 줌
function openSync() {
  if (S.status === 'auth' || !S.user) { askLogin(); return; }
  modal('동기화', `<div class="modal-b"><div id="syncInfo" style="line-height:1.9"></div>
    <div class="btns"><button class="btn primary" id="syNow">지금 동기화</button></div></div>`);
  const draw = () => {
    const box = $('#syncInfo'); if (!box) { clearInterval(t); return; }
    const wait = [...S.notes.values()].filter(n => n._dirty);
    box.innerHTML = `<p><b>${esc(STATUS[S.status] || '')}</b>${S.statusDetail ? '<br>' + esc(S.statusDetail) : ''}</p>
      <p>마지막 동기화: ${S.lastSync ? new Date(S.lastSync).toLocaleTimeString('ko-KR') : '아직 없어요'}<br>
      아직 안 올라간 페이지: ${wait.length ? wait.map(n => esc(n.title || '제목 없음')).join(', ') : '없어요'}<br>
      연결된 계정: ${esc(S.user ? S.user.email : '')}</p>`;
  };
  const t = setInterval(draw, 500);
  $('#syNow').onclick = () => sync(true);
  draw(); sync(true);
}
