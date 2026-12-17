// core.js 를 읽어 구글 시트용 apps-script.gs 를 만든다.  사용: node build.js
const fs = require("fs");
const core = fs.readFileSync(__dirname + "/core.js", "utf8");
const head = `// eReverse (이레버스) — Apps Script
//
// 1) 새 구글 시트를 만들고 확장 프로그램 > Apps Script 에 이 파일 내용을 그대로 붙여넣고 저장
// 2) 아래 TEACHER_PW 의 따옴표 안에 선생님 비밀번호를 적고 저장 (이 비밀번호로 앱에서 선생님 로그인)
// 3) 배포 > 새 배포 > 유형: 웹 앱, 실행: 나, 액세스: 모든 사용자 > 배포 (권한 허용)
// 4) 나온 웹 앱 URL(…/exec)을 index.html 의 SHEET_URL 에 넣기
// 5) 코드를 고치면: 배포 > 배포 관리 > 연필(수정) > 버전: 새 버전 > 배포 (URL 은 그대로)
//
// 시트 다섯 개(학생, 게시글, 제출, 지급, 땅)가 자동으로 생겨요. 엑셀처럼 열어서 볼 수 있어요.
// - 제출: 학생이 낸 답안.  - 지급: 선생님이 준 재료와 피드백(이 시트에서 직접 고쳐도 앱에 반영돼요).
// - 학생: 학번·닉네임·비밀번호(학생이 비밀번호를 잊으면 이 칸을 비우면 다시 정할 수 있어요).
// 열 순서와 맨 윗줄 제목은 바꾸지 마세요.
//
// ※ 이 파일은 core.js 에서 만들어졌어요(node build.js). 앱 규칙을 고칠 때는 core.js 를 고치고 다시 만드세요.

var TEACHER_PW = ""; // 예: "my-secret-1234"

`;
const adapter = `

// ---------------- 구글 시트 저장소 ----------------
function _sheet(t) {
  var def = EreverseCore.TABLES[t], ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(def.name);
  if (!sh) {
    sh = ss.insertSheet(def.name);
    sh.getRange(1, 1, 1, def.labels.length).setValues([def.labels]).setFontWeight("bold");
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), def.cols.length).setNumberFormat("@");
  }
  return sh;
}
function _rows(t) {
  var sh = _sheet(t), cols = EreverseCore.TABLES[t].cols, n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, cols.length).getValues().map(function (v) {
    var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o;
  });
}
function _vals(t, o) { return EreverseCore.TABLES[t].cols.map(function (c) { return o[c] == null ? "" : String(o[c]); }); }
function _same(r, keys, o) { return keys.every(function (k) { return String(r[k]) === String(o[k]); }); }
var STORE = {
  rows: _rows,
  put: function (t, keys, o) {
    var list = _rows(t), sh = _sheet(t), cols = EreverseCore.TABLES[t].cols, row = -1;
    for (var i = 0; i < list.length; i++) if (_same(list[i], keys, o)) { row = i + 2; break; }
    if (row < 0) row = sh.getLastRow() + 1;
    sh.getRange(row, 1, 1, cols.length).setValues([_vals(t, o)]);
  },
  add: function (t, o) {
    var sh = _sheet(t), cols = EreverseCore.TABLES[t].cols;
    sh.getRange(sh.getLastRow() + 1, 1, 1, cols.length).setValues([_vals(t, o)]);
  },
  del: function (t, pred) {
    var list = _rows(t), sh = _sheet(t);
    for (var i = list.length - 1; i >= 0; i--) if (pred(list[i])) sh.deleteRow(i + 2);
  },
  cfg: function (n) { return n === "teacherPw" ? (PropertiesService.getScriptProperties().getProperty("TEACHER_PW") || TEACHER_PW) : ""; },
  version: function () { return PropertiesService.getScriptProperties().getProperty("V") || "1"; },
  bump: function () { var p = PropertiesService.getScriptProperties(); p.setProperty("V", String(Number(p.getProperty("V") || "1") + 1)); },
  uid: function () { return Utilities.getUuid().slice(0, 8); }
};

function doGet() { return _out({ ok: true, app: "ereverse" }); }

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return _out({ ok: false, error: "bad" }); }
  if (!EreverseCore.isWrite(req.action)) return _out(EreverseCore.handle(STORE, req));
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return _out(EreverseCore.handle(STORE, req)); }
  finally { lock.releaseLock(); }
}

function _out(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
`;
fs.writeFileSync(__dirname + "/apps-script.gs", head + core + adapter);
console.log("apps-script.gs 를 만들었어요.");
