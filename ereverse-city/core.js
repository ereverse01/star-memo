/* eReverse 핵심 규칙 (저장소와 무관한 순수 로직)
   - 구글 시트(Apps Script)와 연습 모드(브라우저 localStorage)가 같은 코드를 쓴다.
   - 이 파일을 고친 뒤에는 `node build.js` 로 apps-script.gs 를 다시 만든다. */
var EreverseCore = (function () {
  var MK = ["wood", "brick", "glass", "stone"];
  var BUILD = {
    road: { cost: { stone: 1 } }, garden: { cost: { wood: 1 } }, cabin: { cost: { wood: 3 } },
    house: { cost: { wood: 2, brick: 3 } }, shop: { cost: { brick: 4, glass: 2 } },
    school: { cost: { brick: 5, glass: 3, stone: 2 } }, fountain: { cost: { stone: 4, glass: 1 } },
    tower: { cost: { stone: 6, glass: 4, brick: 4 } }
  };
  var ADJ = ["Brave", "Swift", "Calm", "Bright", "Clever", "Gentle", "Happy", "Lucky", "Mighty", "Quiet", "Rapid", "Sunny", "Witty", "Zesty", "Bold", "Cosmic", "Dapper", "Eager", "Fuzzy", "Jolly", "Keen", "Lively", "Merry", "Noble", "Plucky"];
  var ANI = ["Otter", "Fox", "Panda", "Falcon", "Koala", "Lynx", "Heron", "Badger", "Dolphin", "Gecko", "Hawk", "Ibis", "Jaguar", "Kiwi", "Lemur", "Marten", "Newt", "Owl", "Pika", "Quokka", "Raven", "Seal", "Tapir", "Urchin", "Wren"];
  /* 표(시트)마다 열 순서와 시트에 보이는 한글 제목 */
  var TABLES = {
    students: { name: "학생", cols: ["no", "nick", "seed", "plot", "pin", "claimedAt"], labels: ["학번", "닉네임", "아바타 씨앗", "땅 번호", "비밀번호", "가입 시각"] },
    posts: { name: "게시글", cols: ["id", "board", "title", "body", "due", "at"], labels: ["글 번호", "게시판(activity/homework)", "제목", "내용", "마감일", "올린 시각"] },
    subs: { name: "제출", cols: ["postId", "no", "nick", "text", "at", "updatedAt"], labels: ["과제 번호", "학번", "닉네임", "답안", "처음 제출", "마지막 수정"] },
    grants: { name: "지급", cols: ["id", "no", "nick", "wood", "brick", "glass", "stone", "note", "ref", "at"], labels: ["지급 번호", "학번", "닉네임", "목재", "벽돌", "유리", "돌", "피드백·사유", "과제 번호", "지급 시각"] },
    homes: { name: "집터", cols: ["no", "nick", "x", "z", "at"], labels: ["학번", "닉네임", "가로 위치(x)", "세로 위치(z)", "집터 정한 시각"] },
    lands: { name: "땅", cols: ["no", "nick", "tiles", "openedAt", "updatedAt"], labels: ["학번", "닉네임", "건물 배치(JSON)", "땅 받은 시각", "마지막 수정"] }
  };
  var HOME_R = 92, HOME_GAP = 26, TOWN_X = 40, TOWN_Z = -17, TOWN_KEEP = 54; // 대륙 안쪽 반지름, 집터 사이 최소 거리(미터)
  var LIM = { text: 3000, body: 5000, title: 100, note: 300 };

  function S(v) { return v == null ? "" : String(v); }
  function N(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function fail(code) { return { ok: false, error: code }; }
  function pid(plot) { return "p" + plot; }

  function students(st) { return st.rows("students").map(function (r) { return { no: S(r.no), nick: S(r.nick), seed: S(r.seed), plot: N(r.plot), pin: S(r.pin), claimedAt: N(r.claimedAt) }; }); }
  function byNo(st, no) { no = S(no); var l = students(st); for (var i = 0; i < l.length; i++) if (l[i].no === no) return l[i]; return null; }
  function byPid(st, id) { var l = students(st); for (var i = 0; i < l.length; i++) if (pid(l[i].plot) === S(id)) return l[i]; return null; }
  function parseTiles(s) { try { var o = JSON.parse(S(s) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  function costOf(tiles) {
    var c = { wood: 0, brick: 0, glass: 0, stone: 0 };
    Object.keys(tiles).forEach(function (k) { var b = BUILD[tiles[k]]; if (b) for (var m in b.cost) c[m] += b.cost[m]; });
    return c;
  }
  function earned(st, no) {
    var e = { wood: 0, brick: 0, glass: 0, stone: 0 };
    st.rows("grants").forEach(function (g) { if (S(g.no) === S(no)) MK.forEach(function (m) { e[m] += N(g[m]); }); });
    return e;
  }
  function ensureLand(st, stu, now) {
    var has = st.rows("lands").some(function (l) { return S(l.no) === stu.no; });
    if (!has) st.put("lands", ["no"], { no: stu.no, nick: stu.nick, tiles: "{}", openedAt: now, updatedAt: now });
  }

  /* ----- 로그인 확인 ----- */
  function who(st, req) {
    if (req.tpw != null && req.tpw !== "") {
      var pw = S(st.cfg("teacherPw"));
      if (!pw) return { err: "setup" };
      return S(req.tpw) === pw ? { role: "teacher" } : { err: "badtpw" };
    }
    if (req.no != null && req.no !== "") {
      var stu = byNo(st, req.no);
      if (!stu) return { err: "nostudent" };
      if (!stu.pin) return { err: "unclaimed" };
      return S(req.pin) === stu.pin ? { role: "student", stu: stu } : { err: "badpin" };
    }
    return { role: "guest" };
  }

  /* ----- 화면에 보낼 상태 ----- */
  function stateFor(st, w) {
    var list = students(st), idOf = {};
    list.forEach(function (s) { idOf[s.no] = pid(s.plot); });
    var out = { ok: true, v: st.version(), role: w.role, now: Date.now() };
    out.students = list.sort(function (a, b) { return a.plot - b.plot; }).map(function (s) {
      var o = { id: pid(s.plot), nick: s.nick, seed: s.seed, plot: s.plot, claimed: !!s.pin };
      if (w.role === "teacher") o.no = s.no;
      return o;
    });
    out.posts = st.rows("posts").map(function (p) { return { id: S(p.id), board: S(p.board), title: S(p.title), body: S(p.body), due: S(p.due), at: N(p.at) }; }).sort(function (a, b) { return b.at - a.at; });
    out.lands = {};
    st.rows("lands").forEach(function (l) { if (idOf[S(l.no)]) out.lands[idOf[S(l.no)]] = { tiles: parseTiles(l.tiles), openedAt: N(l.openedAt) }; });
    out.homes = {};
    st.rows("homes").forEach(function (h) { if (idOf[S(h.no)]) out.homes[idOf[S(h.no)]] = { x: N(h.x), z: N(h.z) }; });
    var mine = w.role === "student" ? w.stu.no : null;
    if (mine) out.me = idOf[mine];
    out.grants = st.rows("grants").filter(function (g) { return w.role === "teacher" || (mine && S(g.no) === mine); }).map(function (g) {
      return { id: S(g.id), no: idOf[S(g.no)] || "", items: { wood: N(g.wood), brick: N(g.brick), glass: N(g.glass), stone: N(g.stone) }, note: S(g.note), ref: S(g.ref), at: N(g.at) };
    });
    out.subs = st.rows("subs").filter(function (s) { return w.role === "teacher" || (mine && S(s.no) === mine); }).map(function (s) {
      return { postId: S(s.postId), no: idOf[S(s.no)] || "", text: S(s.text), at: N(s.at), updatedAt: N(s.updatedAt) };
    });
    return out;
  }

  function newNick(st, taken) {
    for (var i = 0; i < 2000; i++) {
      var n = ADJ[Math.floor(Math.random() * ADJ.length)] + ANI[Math.floor(Math.random() * ANI.length)];
      if (!taken[n]) return n;
    }
    return "Citizen" + Math.floor(Math.random() * 9000 + 1000);
  }
  function validTiles(t) {
    if (!t || typeof t !== "object") return false;
    var ks = Object.keys(t);
    if (ks.length > 64) return false;
    for (var i = 0; i < ks.length; i++) {
      var m = /^([0-7]),([0-7])$/.exec(ks[i]);
      if (!m || !BUILD[t[ks[i]]]) return false;
    }
    return true;
  }
  function items(it) {
    var o = { wood: 0, brick: 0, glass: 0, stone: 0 }, any = false;
    MK.forEach(function (m) { var n = Math.floor(N(it && it[m])); if (n > 0) { o[m] = Math.min(99, n); any = true; } });
    return { o: o, any: any };
  }

  var WRITES = { register: 1, submit: 1, saveLand: 1, setHome: 1, addPost: 1, delPost: 1, addStudents: 1, reroll: 1, delStudent: 1, resetPin: 1, openLand: 1, grant: 1 };
  var TEACHER = { addPost: 1, delPost: 1, addStudents: 1, reroll: 1, delStudent: 1, resetPin: 1, openLand: 1, grant: 1 };

  function route(st, req) {
    var a = S(req.action), now = Date.now();
    if (a === "ping") return { ok: true, app: "ereverse" };
    var w = who(st, req);
    if (a === "register") {
      var stu = byNo(st, req.no);
      if (!S(req.no).trim()) return fail("nostudent");
      if (!stu) return fail("nostudent");
      var pin = S(req.pin);
      if (stu.pin) { if (stu.pin !== pin) return fail("claimed"); }
      else {
        if (!/^\d{4}$/.test(pin)) return fail("pinformat");
        st.put("students", ["no"], { no: stu.no, nick: stu.nick, seed: stu.seed, plot: stu.plot, pin: pin, claimedAt: now });
        st.bump();
      }
      return stateFor(st, who(st, { no: stu.no, pin: pin }));
    }
    if (w.err) return fail(w.err);
    if (TEACHER[a] && w.role !== "teacher") return fail("needteacher");
    if (a === "state") {
      if (req.v != null && S(req.v) === S(st.version())) return { ok: true, same: true, v: st.version(), role: w.role };
      return stateFor(st, w);
    }
    if (!WRITES[a]) return fail("action");

    if (a === "submit") {
      if (w.role !== "student") return fail("needstudent");
      var post = st.rows("posts").filter(function (p) { return S(p.id) === S(req.postId) && S(p.board) === "homework"; })[0];
      if (!post) return fail("nopost");
      var text = S(req.text).trim();
      if (!text) return fail("empty");
      if (text.length > LIM.text) return fail("toolong");
      var old = st.rows("subs").filter(function (s) { return S(s.postId) === S(post.id) && S(s.no) === w.stu.no; })[0];
      st.put("subs", ["postId", "no"], { postId: S(post.id), no: w.stu.no, nick: w.stu.nick, text: text, at: old ? N(old.at) : now, updatedAt: now });
      ensureLand(st, w.stu, now);
    } else if (a === "saveLand") {
      if (w.role !== "student") return fail("needstudent");
      var land = st.rows("lands").filter(function (l) { return S(l.no) === w.stu.no; })[0];
      if (!land) return fail("noland");
      if (!validTiles(req.tiles)) return fail("badtiles");
      var spent = costOf(req.tiles), have = earned(st, w.stu.no);
      for (var i = 0; i < MK.length; i++) if (spent[MK[i]] > have[MK[i]]) return fail("lack");
      st.put("lands", ["no"], { no: w.stu.no, nick: w.stu.nick, tiles: JSON.stringify(req.tiles), openedAt: N(land.openedAt), updatedAt: now });
    } else if (a === "setHome") {
      if (w.role !== "student") return fail("needstudent");
      var ln = st.rows("lands").filter(function (l) { return S(l.no) === w.stu.no; })[0];
      if (!ln) return fail("noland");
      var hx = Math.round(N(req.x) * 10) / 10, hz = Math.round(N(req.z) * 10) / 10;
      if (!isFinite(hx) || !isFinite(hz) || Math.hypot(hx, hz) > HOME_R || Math.hypot(hx - TOWN_X, hz - TOWN_Z) < TOWN_KEEP) return fail("badspot");
      var clash = st.rows("homes").some(function (h) { return S(h.no) !== w.stu.no && Math.hypot(N(h.x) - hx, N(h.z) - hz) < HOME_GAP; });
      if (clash) return fail("spotTaken");
      st.put("homes", ["no"], { no: w.stu.no, nick: w.stu.nick, x: hx, z: hz, at: now });
    } else if (a === "addPost") {
      var board = S(req.board) === "homework" ? "homework" : "activity", title = S(req.title).trim().slice(0, LIM.title);
      if (!title) return fail("empty");
      st.add("posts", { id: st.uid(), board: board, title: title, body: S(req.body).slice(0, LIM.body), due: /^\d{4}-\d{2}-\d{2}$/.test(S(req.due)) ? S(req.due) : "", at: now });
    } else if (a === "delPost") {
      st.del("posts", function (p) { return S(p.id) === S(req.id); });
    } else if (a === "addStudents") {
      var ids = (Array.isArray(req.ids) ? req.ids : []).map(function (x) { return S(x).trim(); }).filter(Boolean);
      if (!ids.length) return fail("empty");
      for (var k = 0; k < ids.length; k++) if (!/^[A-Za-z0-9_-]{1,20}$/.test(ids[k])) return fail("badid");
      var cur = students(st), taken = {}, maxPlot = -1, added = 0;
      cur.forEach(function (s) { taken[s.nick] = 1; maxPlot = Math.max(maxPlot, s.plot); });
      ids.forEach(function (id) {
        if (byNo(st, id)) return;
        var nick = newNick(st, taken); taken[nick] = 1;
        st.add("students", { no: id, nick: nick, seed: nick + id, plot: ++maxPlot, pin: "", claimedAt: "" }); added++;
      });
      st.bump(); var r = stateFor(st, w); r.added = added; return r;
    } else if (a === "reroll" || a === "delStudent" || a === "resetPin" || a === "openLand") {
      var s0 = byPid(st, req.id);
      if (!s0) return fail("nostudent");
      if (a === "reroll") {
        var tk = {}; students(st).forEach(function (s) { tk[s.nick] = 1; });
        var nn = newNick(st, tk), seed = nn + s0.no;
        st.put("students", ["no"], { no: s0.no, nick: nn, seed: seed, plot: s0.plot, pin: s0.pin, claimedAt: s0.claimedAt });
        st.rows("subs").forEach(function (r) { if (S(r.no) === s0.no) { r.nick = nn; st.put("subs", ["postId", "no"], r); } });
        st.rows("grants").forEach(function (r) { if (S(r.no) === s0.no) { r.nick = nn; st.put("grants", ["id"], r); } });
        st.rows("lands").forEach(function (r) { if (S(r.no) === s0.no) { r.nick = nn; st.put("lands", ["no"], r); } });
        st.rows("homes").forEach(function (r) { if (S(r.no) === s0.no) { r.nick = nn; st.put("homes", ["no"], r); } });
      } else if (a === "delStudent") {
        st.del("students", function (r) { return S(r.no) === s0.no; });
        ["subs", "grants", "lands", "homes"].forEach(function (t) { st.del(t, function (r) { return S(r.no) === s0.no; }); });
      } else if (a === "resetPin") {
        st.put("students", ["no"], { no: s0.no, nick: s0.nick, seed: s0.seed, plot: s0.plot, pin: "", claimedAt: "" });
      } else ensureLand(st, s0, now);
    } else if (a === "grant") {
      var it = items(req.items), note = S(req.note).trim().slice(0, LIM.note);
      if (!it.any && !note) return fail("empty");
      var targets = (Array.isArray(req.ids) ? req.ids : [req.id]).map(function (x) { return byPid(st, x); }).filter(Boolean);
      if (!targets.length) return fail("nostudent");
      targets.forEach(function (t) {
        st.add("grants", { id: st.uid(), no: t.no, nick: t.nick, wood: it.o.wood, brick: it.o.brick, glass: it.o.glass, stone: it.o.stone, note: note, ref: S(req.ref), at: now });
      });
    }
    st.bump();
    return stateFor(st, who(st, req));
  }

  function handle(st, req) {
    try { return route(st, req || {}); }
    catch (e) { return { ok: false, error: "server", msg: String(e && e.message || e) }; }
  }

  return { HOME_R: HOME_R, HOME_GAP: HOME_GAP, handle: handle, isWrite: function (a) { return !!WRITES[a]; }, TABLES: TABLES, MK: MK, BUILD: BUILD, LIM: LIM };
})();
