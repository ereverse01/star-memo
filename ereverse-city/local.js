/* 연습 모드 / 시험용 저장소: 표를 메모리(또는 localStorage)에 둔다. 구글 시트 없이 앱을 써 볼 때 쓴다. */
var EreverseLocal = (function () {
  function create(load, save, teacherPw) {
    var db = null;
    try { db = load(); } catch (e) { db = null; }
    if (!db || !db.t) db = { t: {}, v: 1, cfg: { teacherPw: teacherPw || "teacher" } };
    var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
    var tbl = function (t) { return db.t[t] || (db.t[t] = []); };
    var flush = function () { try { save(db); } catch (e) {} };
    var same = function (r, keys, o) { return keys.every(function (k) { return String(r[k]) === String(o[k]); }); };
    return {
      rows: function (t) { return clone(tbl(t)); },
      put: function (t, keys, o) {
        var l = tbl(t), i = l.findIndex(function (r) { return same(r, keys, o); });
        if (i < 0) l.push(clone(o)); else l[i] = clone(o);
        flush();
      },
      add: function (t, o) { tbl(t).push(clone(o)); flush(); },
      del: function (t, pred) { db.t[t] = tbl(t).filter(function (r) { return !pred(r); }); flush(); },
      cfg: function (n) { return db.cfg[n]; },
      version: function () { return db.v; },
      bump: function () { db.v++; flush(); },
      uid: function () { return Math.random().toString(36).slice(2, 10); },
      _db: db
    };
  }
  return { create: create };
})();
