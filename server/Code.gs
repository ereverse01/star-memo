/**
 * 별메모장 로그인 서버 — 구글 로그인이 1시간마다 끊기지 않게 이어 줍니다. 메모 내용은 이곳을 지나지 않아요.
 * 스크립트 속성: CLIENT_ID, CLIENT_SECRET, REDIRECT_URI (예: https://ereverse01.github.io/star-memo/oauth.html)
 * 배포: 웹 앱 · 실행 사용자 "나" · 액세스 "모든 사용자"
 */
var PROPS = PropertiesService.getScriptProperties();

function doPost(e) {
  try {
    var q = JSON.parse(e.postData.contents);
    if (q.action === 'exchange') return reply(exchange(q));
    if (q.action === 'token') return reply(refresh(q.sid));
    if (q.action === 'logout') { if (isSid(q.sid)) PROPS.deleteProperty('s.' + q.sid); return reply({ ok: true }); }
    return reply({ ok: false, error: 'action' });
  } catch (err) {
    console.error(err);
    return reply({ ok: false, error: 'server' });
  }
}

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function isSid(s) { return /^[0-9a-f]{64}$/.test(String(s)); }

function google(params) {
  params.client_id = PROPS.getProperty('CLIENT_ID');
  params.client_secret = PROPS.getProperty('CLIENT_SECRET');
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: params, muteHttpExceptions: true });
  return JSON.parse(r.getContentText());
}

function exchange(q) {
  if (q.redirect_uri !== PROPS.getProperty('REDIRECT_URI')) return { ok: false, error: 'redirect' };
  var t = google({ grant_type: 'authorization_code', code: q.code, code_verifier: q.verifier, redirect_uri: q.redirect_uri });
  if (!t.refresh_token || !t.id_token) return { ok: false, error: t.error || 'token' };
  if (String(t.scope).indexOf('drive.appdata') < 0) return { ok: false, error: '드라이브 저장을 허용해 주세요' };
  // id_token 은 구글에서 방금 직접 받은 것이라 내용만 읽음
  var who = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad(t.id_token.split('.')[1]))).getDataAsString());
  var sid = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PROPS.setProperty('s.' + sid, t.refresh_token);
  return { ok: true, sid: sid, email: who.email, access_token: t.access_token, expires_in: t.expires_in };
}

function pad(s) { while (s.length % 4) s += '='; return s; }

function refresh(sid) {
  var rt = isSid(sid) && PROPS.getProperty('s.' + sid);
  if (!rt) return { ok: false, error: 'relogin' };
  var t = google({ grant_type: 'refresh_token', refresh_token: rt });
  if (t.error === 'invalid_grant') { PROPS.deleteProperty('s.' + sid); return { ok: false, error: 'relogin' }; }
  if (!t.access_token) return { ok: false, error: t.error || 'token' };
  return { ok: true, access_token: t.access_token, expires_in: t.expires_in };
}
