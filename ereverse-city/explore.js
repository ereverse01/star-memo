/* eReverse 1인칭 탐험: 수업 대륙(초원·숲·산·강·호수)을 걸어 다니며 친구들 집을 구경하고,
   아래 지도(네이버 로드뷰처럼)를 줌아웃해서 가고 싶은 곳을 누르면 순간이동한다.
   빈 땅을 골라 내 집터를 잡을 수도 있다. three.js(전역 THREE)와 models.js 가 먼저 로드되어 있어야 한다. */
var EreverseExplore = (function () {
"use strict";
const coarse = matchMedia("(pointer: coarse)").matches, reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const HALF = 110, WATER = -0.3, EYE = 1.7, PLOT = 20, TILE = 2.4, GAP = 26, HOME_R = 92, BZ = 14;
const Town = EreverseTown, Mo = EreverseModels, M = Mo.M, part = Mo.part, sm = Mo.sm;

/* ---------- 지형 (모든 기기에서 똑같이 만들어지는 규칙) ---------- */
function hash(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s / 0.9375; }
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function rc(z) { return -22 + 26 * Math.sin(z * 0.028 + 0.6) + z * 0.12; }
function baseH(x, z) {
  const d = Math.hypot(x, z);
  let h = 1.4 + (fbm(x * 0.011 + 3, z * 0.011 + 7) - 0.5) * 7 + (fbm(x * 0.04, z * 0.04) - 0.5) * 1.2;
  const north = smooth(-35, -100, z), side = smooth(68, 100, Math.abs(x)), ring = Math.max(north, side);
  if (ring > 0) { const ridge = 1 - Math.abs(fbm(x * 0.022 + 9, z * 0.022 + 2) * 2 - 1); h += ring * (14 + ridge * 38 + fbm(x * 0.05, z * 0.05) * 8); }
  h -= smooth(72, 102, z) * 10;
  const dist = Math.abs(x - rc(z)), c = (1 - smooth(3.5, 10, dist)) * smooth(-50, -30, z);
  if (c > 0) h = h * (1 - c) - 2.2 * c;
  const pd = Math.hypot(x - 58, z - 48), c2 = 1 - smooth(10, 22, pd); if (c2 > 0) h = h * (1 - c2) - 2.6 * c2;
  const pd2 = Math.hypot(x + 62, z + 20), c3 = 1 - smooth(8, 16, pd2); if (c3 > 0) h = h * (1 - c3) - 2.4 * c3;
  return Town.mod(x, z, h);
}
const forestness = (x, z) => smooth(0.5, 0.72, fbm(x * 0.018 + 20, z * 0.018 + 5));
const flowerness = (x, z) => smooth(0.55, 0.7, fbm(x * 0.025 + 40, z * 0.025 + 11));
let homes = [];                       // {no,nick,seed,x,z,h,count,tiles,mine}
let DECK = 1.0;
function plotBlend(x, z, h) {
  for (let i = 0; i < homes.length; i++) {
    const p = homes[i], dx = Math.abs(x - p.x), dz = Math.abs(z - p.z), m = Math.max(dx, dz);
    if (m > PLOT / 2 + 8) continue;
    const k = 1 - smooth(PLOT / 2 + 1, PLOT / 2 + 8, m); h = h + (p.h - h) * k;
  }
  return h;
}
function H(x, z) { return plotBlend(x, z, baseH(x, z)); }
function walkH(x, z) {
  let h = H(x, z); const dk = Town.deckAt(x, z); if (dk) h = h + (Math.max(h, dk.y) - h) * dk.k;
  const dz = Math.abs(z - BZ);
  if (dz < 2.4) { const k = (1 - smooth(11, 15, Math.abs(x - rc(BZ)))) * (1 - smooth(1.8, 2.4, dz)); if (k > 0) return h + (Math.max(h, DECK) - h) * k; }
  return h;
}
function placeCheck(x, z, others, meNo) {
  if (Math.hypot(x - Town.TX, z - Town.TZ) < Town.HOME_KEEP) return { ok: false, why: "광장 마을 안에는 집을 지을 수 없어요. 들판에서 골라 주세요." };
  if (Math.hypot(x, z) > HOME_R) return { ok: false, why: "대륙 가장자리에는 집을 지을 수 없어요." };
  let lo = 1e9, hi = -1e9;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const h = baseH(x + i * 8, z + j * 8); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  if (lo < WATER + 0.7) return { ok: false, why: "물가라 집을 지을 수 없어요." };
  if (hi - lo > 2.4 || hi > 12) return { ok: false, why: "비탈이 심해서 집을 지을 수 없어요." };
  if (Math.abs(z - BZ) < 14 && Math.abs(x - rc(BZ)) < 22) return { ok: false, why: "다리 근처는 비워 둬요." };
  for (const o of others) if (o.no !== meNo && Math.hypot(o.x - x, o.z - z) < GAP) return { ok: false, why: o.nick + "의 집과 너무 가까워요." };
  return { ok: true, why: "집을 지을 수 있는 평평한 땅이에요!" };
}
function biomeName(x, z) {
  if (Town.inTown(x, z, 46)) { let best = null, bd = 17; Town.POIS.forEach(p => { const w = Town.W(p.x, p.z), d = Math.hypot(w[0] - x, w[1] - z); if (d < bd) { bd = d; best = p; } }); return "광장 마을" + (best ? " · " + best.name + " 근처" : ""); }
  const h = baseH(x, z);
  if (h < WATER) return Math.hypot(x - 58, z - 48) < 24 || Math.hypot(x + 62, z + 20) < 18 ? "호수" : "강";
  if (h > 26) return "산 정상";
  if (h > 11) return "산";
  if (z > 80) return "바닷가";
  if (Math.abs(x - rc(z)) < 16 && z > -40) return "강가";
  if (h < WATER + 0.8) return "물가";
  if (forestness(x, z) > 0.45) return "숲";
  if (flowerness(x, z) > 0.45) return "꽃밭";
  return "초원";
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function demoHomes(n, seed) {
  const r = rng(seed || 7), out = [];
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 500; t++) {
      const x = (r() - 0.5) * 170, z = (r() - 0.5) * 150 + 10;
      if (placeCheck(x, z, out.map((o, k) => ({ no: "d" + k, nick: "", x: o.x, z: o.z })), "").ok) { out.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }); break; }
    }
  }
  return out;
}

/* ---------- 상태 ---------- */
let host, ui = {}, opts = {}, renderer, scene, camera, built = false, running = false, raf = 0;
let terrain, tgeo, baseCol, baseY, water, waterTex, sunLight, fogBase = new THREE.Color(0xcfe6f5);
let homesGroup = null, sceneryMeshes = null, mm = null;
let px = -30, pz = 45, py = 0, yaw = 0, pitch = -0.05, bob = 0, walkTo = null;
let canBuild = false, meNo = null, pending = 0, selected = null, mode = "split", lastT = 0, mapDirty = true;
let treeDots = [], lastSig = "", town = null;
const keys = {}, joy = { x: 0, z: 0 }, updaters = [];
const T3 = new THREE.Vector3(), clock0 = performance.now();

/* ---------- 장면 만들기 ---------- */
function gradientTex() {
  const cv = document.createElement("canvas"); cv.width = 4; cv.height = 256; const x = cv.getContext("2d");
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, "#3b82d6"); g.addColorStop(0.45, "#86c3ee"); g.addColorStop(0.5, "#cfe6f5"); g.addColorStop(1, "#dcecf6");
  x.fillStyle = g; x.fillRect(0, 0, 4, 256); return new THREE.CanvasTexture(cv);
}
function glowTex() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128; const x = cv.getContext("2d");
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,250,220,1)"); g.addColorStop(0.18, "rgba(255,240,190,.9)"); g.addColorStop(1, "rgba(255,230,160,0)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv);
}
function waterTexture() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 256; const x = cv.getContext("2d");
  x.fillStyle = "#3aa7d9"; x.fillRect(0, 0, 256, 256); x.lineCap = "round";
  for (let i = 0; i < 90; i++) { x.strokeStyle = "rgba(255,255,255," + (0.1 + Math.random() * 0.25) + ")"; x.lineWidth = 1 + Math.random() * 2; const a = Math.random() * 256, b = Math.random() * 256, l = 8 + Math.random() * 18; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l / 2, b - 3, a + l, b); x.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(70, 70); return t;
}
function build() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, 1, 0.1, 900);
  scene.fog = new THREE.FogExp2(0xcfe6f5, 0.0042);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.MeshBasicMaterial({ map: gradientTex(), side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(sky); updaters.push(() => sky.position.set(px, 0, pz));
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x6b8a4a, 0.85));
  sunLight = new THREE.DirectionalLight(0xfff0d0, 1.05); sunLight.position.set(60, 90, -50);
  if (!coarse) { sunLight.castShadow = true; sunLight.shadow.mapSize.set(1024, 1024); Object.assign(sunLight.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 260 }); }
  scene.add(sunLight); scene.add(sunLight.target);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, fog: false, depthWrite: false })); sun.scale.set(110, 110, 1); scene.add(sun);
  updaters.push(() => { sun.position.set(px + 260, 330, pz - 220); });

  tgeo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, coarse ? 150 : 220, coarse ? 150 : 220); tgeo.rotateX(-Math.PI / 2);
  const n = tgeo.attributes.position.count; baseCol = new Float32Array(n * 3); baseY = new Float32Array(n);
  tgeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  terrain = new THREE.Mesh(tgeo, new THREE.MeshLambertMaterial({ vertexColors: true })); terrain.receiveShadow = true; scene.add(terrain);
  computeBase(); applyPlots();

  waterTex = waterTexture();
  water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshLambertMaterial({ map: waterTex, color: 0xffffff, transparent: true, opacity: 0.8 }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER; scene.add(water);
  updaters.push(t => { waterTex.offset.x = t * 0.004; waterTex.offset.y = t * 0.0025; });

  /* 다리 */
  const bx = rc(BZ); DECK = Math.max((baseH(bx - 16, BZ) + baseH(bx + 16, BZ)) / 2 + 0.25, WATER + 1.0);
  const br = new THREE.Group(); br.position.set(bx, DECK, BZ);
  const wood = M(0xb98a52), dark = M(0x7a5230);
  br.add(mesh(new THREE.BoxGeometry(30, 0.3, 4.8), wood, 0, -0.15, 0));
  [-2.3, 2.3].forEach(z => { br.add(mesh(new THREE.BoxGeometry(30, 0.15, 0.2), dark, 0, 1.0, z)); for (let i = -14; i <= 14; i += 2) br.add(mesh(new THREE.BoxGeometry(0.25, 1.1, 0.25), dark, i, 0.5, z)); });
  for (let i = -14; i <= 14; i += 1.2) br.add(mesh(new THREE.BoxGeometry(0.1, 0.02, 4.7), dark, i, 0.02, 0));
  scene.add(br);

  town = Town.build(THREE, Mo, scene, { coarse }); updaters.push(t => town.update(t));

  /* 구름 */
  const cm = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false }), clouds = [], r = rng(5);
  for (let i = 0; i < 22; i++) {
    const c = new THREE.Group(); const k = 3 + Math.floor(r() * 4);
    for (let j = 0; j < k; j++) { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + r() * 8, 1), cm); s.position.set(j * 11 - k * 5, r() * 4, r() * 6); s.scale.y = 0.55; c.add(s); }
    c.position.set((r() - 0.5) * 520, 85 + r() * 40, (r() - 0.5) * 520); scene.add(c); clouds.push(c);
  }
  updaters.push(t => clouds.forEach((c, i) => { c.position.x += 0.02 * (1 + i % 3); if (c.position.x > 280) c.position.x = -280; }));

  /* 선택 표시 */
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.2, 28), new THREE.MeshBasicMaterial({ color: 0xffd54a, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 14, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.55 })); beam.position.y = 7;
  const pv = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(p => new THREE.Vector3(p[0] * PLOT / 2, 0, p[1] * PLOT / 2))), new THREE.LineBasicMaterial({ color: 0x4cd964, linewidth: 2, depthTest: false })); pv.renderOrder = 4;
  const pvFill = new THREE.Mesh(new THREE.PlaneGeometry(PLOT, PLOT).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4cd964, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  const mark = new THREE.Group(); mark.add(ring, beam, pv, pvFill); mark.visible = false; scene.add(mark); mark.userData = { ring, beam, pv, pvFill };
  ui.mark = mark; updaters.push(t => { ring.scale.setScalar(1 + 0.12 * Math.sin(t * 4)); });
}
function mesh(geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }

/* 지형 높이와 색(바탕) 계산 */
function computeBase() {
  const p = tgeo.attributes.position, c = new THREE.Color(), cc = new THREE.Color();
  const grassA = new THREE.Color(0x76c250), grassB = new THREE.Color(0x58a845), forestC = new THREE.Color(0x3f8a3d), flowerC = new THREE.Color(0xa4d65e),
    sandC = new THREE.Color(0xecd89c), townGrass = new THREE.Color(0x8ad46c), bedC = new THREE.Color(0x8a9a6a), rockC = new THREE.Color(0x908a94), snowC = new THREE.Color(0xf6f8ff), dirtC = new THREE.Color(0xb59a6a);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = baseH(x, z); baseY[i] = h;
    const sl = Math.abs(baseH(x + 1.5, z) - h) + Math.abs(baseH(x, z + 1.5) - h);
    c.copy(grassA).lerp(grassB, vnoise(x * 0.07, z * 0.07));
    c.lerp(flowerC, flowerness(x, z) * 0.8); c.lerp(forestC, forestness(x, z) * 0.9);
    if (h < WATER + 0.9) c.lerp(h < WATER - 0.3 ? bedC : sandC, 1 - smooth(WATER + 0.2, WATER + 0.9, h));
    if (z > 78) c.lerp(sandC, smooth(78, 90, z));
    c.lerp(dirtC, smooth(0.55, 1.0, sl) * 0.6);
    const rk = Math.max(smooth(0.9, 1.5, sl), smooth(13, 20, h)); c.lerp(rockC, rk);
    c.lerp(snowC, smooth(27, 34, h));
    { const dt = Math.hypot(x - Town.TX, z - Town.TZ); if (dt < 52 && h > WATER + 0.9) c.lerp(townGrass, 1 - smooth(40, 52, dt)); }
    const v = 0.94 + 0.1 * hash(Math.floor(x), Math.floor(z)); baseCol[i * 3] = c.r * v; baseCol[i * 3 + 1] = c.g * v; baseCol[i * 3 + 2] = c.b * v;
  }
}
/* 집터 평탄화와 잔디 색을 얹는다 */
function applyPlots() {
  const p = tgeo.attributes.position, col = tgeo.attributes.color, seg = tgeo.parameters.widthSegments, step = HALF * 2 / seg;
  for (let i = 0; i < p.count; i++) { p.setY(i, baseY[i]); col.array[i * 3] = baseCol[i * 3]; col.array[i * 3 + 1] = baseCol[i * 3 + 1]; col.array[i * 3 + 2] = baseCol[i * 3 + 2]; }
  const lawn = new THREE.Color(0x92dc72);
  homes.forEach(h => {
    const R = PLOT / 2 + 8, i0 = Math.max(0, Math.floor((h.x - R + HALF) / step)), i1 = Math.min(seg, Math.ceil((h.x + R + HALF) / step)), j0 = Math.max(0, Math.floor((h.z - R + HALF) / step)), j1 = Math.min(seg, Math.ceil((h.z + R + HALF) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const idx = j * (seg + 1) + i, x = p.getX(idx), z = p.getZ(idx), m = Math.max(Math.abs(x - h.x), Math.abs(z - h.z));
      const k = 1 - smooth(PLOT / 2 + 1, PLOT / 2 + 8, m); p.setY(idx, p.getY(idx) + (h.h - p.getY(idx)) * k);
      const kc = 1 - smooth(PLOT / 2, PLOT / 2 + 3, m);
      col.array[idx * 3] += (lawn.r - col.array[idx * 3]) * kc; col.array[idx * 3 + 1] += (lawn.g - col.array[idx * 3 + 1]) * kc; col.array[idx * 3 + 2] += (lawn.b - col.array[idx * 3 + 2]) * kc;
    }
  });
  p.needsUpdate = true; col.needsUpdate = true; tgeo.computeVertexNormals(); tgeo.computeBoundingSphere();
}

/* 나무·바위·꽃 */
function scenery() {
  if (!sceneryMeshes) {
    const mk = (geo, n, col) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(col == null ? { color: 0xffffff } : { color: col }), n); m.castShadow = !coarse; m.frustumCulled = false; scene.add(m); return m; };
    const tr = (r0, r1, h, y) => new THREE.CylinderGeometry(r0, r1, h, 6).translate(0, y, 0);
    sceneryMeshes = {
      pineT: mk(tr(0.25, 0.4, 2.2, 1.1), 1100, 0x6b4426), pineC: mk(new THREE.ConeGeometry(2.1, 7.5, 7).translate(0, 5.2, 0), 1100),
      roundT: mk(tr(0.3, 0.45, 3.2, 1.6), 520, 0x7a4b2a), roundC: mk(new THREE.IcosahedronGeometry(2.5, 1).translate(0, 4.6, 0), 520),
      rock: mk(new THREE.DodecahedronGeometry(1, 0), 190, 0x9a949c), flower: mk(new THREE.OctahedronGeometry(0.24, 0).translate(0, 0.3, 0), 2800)
    };
  }
  const S = sceneryMeshes, r = rng(1234), mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const pines = [0x2f7d4f, 0x3a8f5a, 0x246b45, 0x4a9a5a], rounds = [0x5aae4a, 0x78c257, 0xe8a23a, 0xf08fb0, 0xf4a5c0, 0x4f9d4a], flowers = [0xff7aa8, 0xffd23d, 0xffffff, 0xb58cff, 0xff6a5a];
  const blocked = (x, z) => {
    for (const h of homes) if (Math.abs(x - h.x) < PLOT / 2 + 4 && Math.abs(z - h.z) < PLOT / 2 + 4) return true;
    if (Math.abs(z - BZ) < 10 && Math.abs(x - rc(BZ)) < 22) return true;
    if (Town.inTown(x, z, 50)) return true;
    return false;
  };
  let np = 0, nr = 0, nk = 0, nf = 0; treeDots = [];
  const put = (m, i, x, y, z, s, sy) => { q.setFromAxisAngle(up, r() * 6.28); ps.set(x, y, z); sc.set(s, sy || s, s); mtx.compose(ps, q, sc); m.setMatrixAt(i, mtx); };
  for (let t = 0; t < 26000 && (np < 1100 || nr < 520 || nk < 190 || nf < 2800); t++) {
    const x = (r() - 0.5) * 205, z = (r() - 0.5) * 205, h = baseH(x, z);
    if (h < WATER + 0.55 || h > 24 || blocked(x, z)) continue;
    const sl = Math.abs(baseH(x + 1.5, z) - h) + Math.abs(baseH(x, z + 1.5) - h), f = forestness(x, z), fl = flowerness(x, z), pick = r();
    if (sl > 1.4 && pick > 0.1) { if (nk < 190 && sl > 1.6) { const s = 1 + r() * 2.2; put(S.rock, nk++, x, h + 0.1, z, s, s * 0.7); } continue; }
    const mountainFoot = h > 7 && h < 22;
    if (np < 1100 && pick < f * 0.55 + (mountainFoot ? 0.4 : 0) && !(fl > 0.6)) {
      const s = 0.8 + r() * 0.9; put(S.pineT, np, x, h - 0.1, z, s); const i = np; q.setFromAxisAngle(up, 0); put(S.pineC, np, x, h - 0.1, z, s); S.pineC.setColorAt(i, col.setHex(pines[Math.floor(r() * 4)])); np++; treeDots.push([x, z, 0]);
    } else if (nr < 520 && pick < 0.1 + f * 0.25 + (h < 2 ? 0.08 : 0) && fl < 0.5) {
      const s = 0.8 + r() * 0.7; put(S.roundT, nr, x, h - 0.1, z, s); put(S.roundC, nr, x, h - 0.1, z, s); S.roundC.setColorAt(nr, col.setHex(rounds[Math.floor(r() * 6)])); nr++; treeDots.push([x, z, 1]);
    } else if (nf < 2800 && fl > 0.25 && h < 8 && r() < 0.7 + fl * 0.3) {
      put(S.flower, nf, x, h, z, 0.8 + r() * 0.8); S.flower.setColorAt(nf, col.setHex(flowers[Math.floor(r() * 5)])); nf++;
    } else if (nk < 190 && r() < 0.05) { const s = 0.7 + r() * 1.6; put(S.rock, nk++, x, h + 0.05, z, s, s * 0.7); }
  }
  S.pineT.count = S.pineC.count = np; S.roundT.count = S.roundC.count = nr; S.rock.count = nk; S.flower.count = nf;
  [S.pineT, S.pineC, S.roundT, S.roundC, S.rock, S.flower].forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
}

/* 친구들의 집 */
function buildHomes() {
  if (homesGroup) { scene.remove(homesGroup); Mo.dispose(homesGroup); }
  homesGroup = new THREE.Group(); scene.add(homesGroup);
  const box = (w, h, d) => Mo.sg("xb" + w + h + d, () => new THREE.BoxGeometry(w, h, d));
  homes.forEach(hm => {
    const g = new THREE.Group(); g.position.set(hm.x, hm.h, hm.z); g.userData.no = hm.no;
    const accent = Mo.ROOFS[Mo.h32(hm.seed || hm.no) % Mo.ROOFS.length];
    part(g, box(PLOT, 0.2, PLOT), sm("lawn", 0x9be07f), 0, -0.05, 0).receiveShadow = true;
    [[0, -PLOT / 2, PLOT, 0.5], [0, PLOT / 2, PLOT, 0.5], [-PLOT / 2, 0, 0.5, PLOT], [PLOT / 2, 0, 0.5, PLOT]].forEach(b => part(g, box(b[2], 0.3, b[3]), sm("stoneB", 0xd8d2c2), b[0], 0.05, b[1]));
    part(g, box(3, 0.12, PLOT / 2 + 1), sm("path", 0xeadbb5), 0, 0.02, PLOT / 4 + 0.5);
    const keysT = Object.keys(hm.tiles || {});
    keysT.forEach(k => {
      const m = /^(\d),(\d)$/.exec(k); if (!m) return;
      const tm = Mo.tileModel(hm.tiles[k], Mo.h32(hm.seed + k) % 97); tm.position.set((+m[2] - 3.5) * TILE, 0.05, (+m[1] - 3.5) * TILE); tm.scale.set(TILE * 0.9, TILE * 1.5, TILE * 0.9);
      tm.traverse(o => { if (o.isMesh) { o.castShadow = !coarse; } }); g.add(tm);
    });
    if (!keysT.length) {
      const st = Mo.tileModel("house", Mo.h32(hm.seed) % 97); st.scale.set(4, 4.6, 4); st.position.set(0, 0.05, -1); g.add(st);
      [[-5, 3], [5, 3.5], [-6, -4]].forEach(p => { const t = Mo.tileModel("garden", Mo.h32(hm.seed + p[0]) % 97); t.scale.set(3, 3.4, 3); t.position.set(p[0], 0.05, p[1]); g.add(t); });
    }
    part(g, Mo.sg("fpole", () => new THREE.CylinderGeometry(0.1, 0.1, 7, 6)), sm("fpole", 0xdddddd), -PLOT / 2 + 1.4, 3.5, PLOT / 2 - 1.4);
    part(g, box(2.2, 1.3, 0.1), sm("flg" + accent, accent), -PLOT / 2 + 2.6, 6.2, PLOT / 2 - 1.4);
    const sp = Mo.nameSprite((hm.mine ? "⭐ " : "") + hm.nick, 9, 2.25); sp.position.set(0, 10.5, 0); g.add(sp);
    if (hm.mine) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 70, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 35; g.add(beam);
    }
    homesGroup.add(g);
  });
}
function nearestHome(x, z) { let best = null, bd = 1e9; homes.forEach(h => { const d = Math.hypot(h.x - x, h.z - z); if (d < bd) { bd = d; best = h; } }); return best ? { home: best, d: bd } : null; }

/* ---------- 입력: 보기·걷기 ---------- */
function groundAt(clientX, clientY) {
  const el = renderer.domElement, r = el.getBoundingClientRect();
  const v = new THREE.Vector3(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
  const ray = new THREE.Ray(camera.position.clone(), v);
  /* 집 상자와 먼저 부딪히는지 */
  let hh = null, hd = 1e9;
  homes.forEach(h => { const b = new THREE.Box3(new THREE.Vector3(h.x - PLOT / 2, h.h - 1, h.z - PLOT / 2), new THREE.Vector3(h.x + PLOT / 2, h.h + 12, h.z + PLOT / 2)); const hit = ray.intersectBox(b, T3); if (hit) { const d = hit.distanceTo(camera.position); if (d < hd) { hd = d; hh = h; } } });
  let prev = 0, gx = null, gz = null;
  for (let t = 1; t < 420; t += 1) {
    const x = camera.position.x + v.x * t, y = camera.position.y + v.y * t, z = camera.position.z + v.z * t;
    if (Math.abs(x) > HALF || Math.abs(z) > HALF) break;
    if (y < walkH(x, z)) { let a = prev, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (camera.position.y + v.y * m < walkH(camera.position.x + v.x * m, camera.position.z + v.z * m)) b = m; else a = m; } gx = camera.position.x + v.x * b; gz = camera.position.z + v.z * b; break; }
    prev = t;
  }
  if (hh && (gx == null || hd < Math.hypot(gx - camera.position.x, gz - camera.position.z) + 2)) return { home: hh };
  return gx == null ? null : { x: gx, z: gz };
}
function setSel(s) { selected = s; updateMark(); renderCard(); mapDirty = true; }
function updateMark() {
  const m = ui.mark; if (!selected) { m.visible = false; return; }
  const x = selected.home ? selected.home.x : selected.x, z = selected.home ? selected.home.z : selected.z, y = (selected.home ? selected.home.h : walkH(x, z));
  m.position.set(x, y + 0.15, z); m.visible = true;
  const showPlot = !selected.home && canBuild; m.userData.pv.visible = m.userData.pvFill.visible = showPlot; m.userData.ring.visible = !selected.home; m.userData.beam.visible = !selected.home;
  if (showPlot) { const ck = placeCheck(x, z, homes, meNo), c = ck.ok ? 0x4cd964 : 0xff5a5a; m.userData.pv.material.color.setHex(c); m.userData.pvFill.material.color.setHex(c); }
}
function teleport(x, z, face) {
  let tx = x, tz = z;
  if (walkH(tx, tz) < -0.8) { let ok = false; for (let r = 2; r < 40 && !ok; r += 2) for (let a = 0; a < 12 && !ok; a++) { const nx = x + Math.cos(a / 12 * 6.283) * r, nz = z + Math.sin(a / 12 * 6.283) * r; if (walkH(nx, nz) > -0.4 && Math.hypot(nx, nz) < 100) { tx = nx; tz = nz; ok = true; } } if (!ok) return false; }
  ui.fade.style.opacity = "1";
  setTimeout(() => {
    px = tx; pz = tz; py = walkH(px, pz) + EYE; walkTo = null;
    if (face === true) { const nh = nearestHome(px, pz); if (nh && nh.d < 60) yaw = Math.atan2(-(nh.home.x - px), -(nh.home.z - pz)); }
    else if (typeof face === "object" && face) yaw = Math.atan2(-(face.x - px), -(face.z - pz));
    ui.fade.style.opacity = "0"; mapDirty = true; renderCard();
  }, reduce ? 0 : 160);
  return true;
}
function goHome() { const m = homes.find(h => h.mine); if (!m) return false; return teleport(m.x, m.z + PLOT / 2 + 5, { x: m.x, z: m.z }); }
function placeHere() { if (!selected || selected.home || !opts.onPlace) return; const ck = placeCheck(selected.x, selected.z, homes, meNo); if (!ck.ok) return; opts.onPlace(Math.round(selected.x * 10) / 10, Math.round(selected.z * 10) / 10); }

function wireView() {
  const el = renderer.domElement; let drag = null, joyId = null;
  el.addEventListener("pointerdown", e => { if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }; el.setPointerCapture(e.pointerId); walkTo = null; });
  el.addEventListener("pointermove", e => { if (!drag || drag.id !== e.pointerId) return; yaw -= (e.clientX - drag.x) * 0.0042; pitch = Math.max(-1.2, Math.min(1.2, pitch - (e.clientY - drag.y) * 0.0042)); drag.x = e.clientX; drag.y = e.clientY; });
  el.addEventListener("pointerup", e => {
    if (!drag || drag.id !== e.pointerId) return; const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy), dt = performance.now() - drag.t; drag = null;
    if (moved < 8 && dt < 600) { const g = groundAt(e.clientX, e.clientY); if (g) setSel(g.home ? { home: g.home } : { x: g.x, z: g.z }); }
  });
  el.addEventListener("pointercancel", () => { drag = null; });
  const pad = ui.joy, knob = ui.knob;
  pad.addEventListener("pointerdown", e => { joyId = e.pointerId; pad.setPointerCapture(e.pointerId); walkTo = null; jmove(e); });
  pad.addEventListener("pointermove", e => { if (e.pointerId === joyId) jmove(e); });
  const jend = e => { if (e.pointerId !== joyId) return; joyId = null; joy.x = joy.z = 0; knob.style.transform = "translate(-50%,-50%)"; };
  pad.addEventListener("pointerup", jend); pad.addEventListener("pointercancel", jend);
  function jmove(e) { const r = pad.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } joy.x = dx; joy.z = dy; knob.style.transform = "translate(calc(-50% + " + dx * 34 + "px),calc(-50% + " + dy * 34 + "px))"; }
}
window.addEventListener("keydown", e => { if (!running || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) return; keys[e.key.toLowerCase()] = true; if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault(); });
window.addEventListener("keyup", e => { keys[e.key.toLowerCase()] = false; });

function tryMove(nx, nz) {
  if (Math.hypot(nx, nz) > 104 || Town.blocked(nx, nz)) return false;
  const h = walkH(nx, nz); if (h < -0.95) return false;
  const d = Math.hypot(nx - px, nz - pz) || 1; if ((h - walkH(px, pz)) / d > 1.2) return false;
  px = nx; pz = nz; return true;
}
function step(dt) {
  let f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joy.z, s = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + joy.x;
  if (keys.arrowleft) yaw += dt * 1.8; if (keys.arrowright) yaw -= dt * 1.8;
  const run = keys.shift ? 2 : 1; let moving = false;
  if (!f && !s && walkTo) { const dx = walkTo.x - px, dz = walkTo.z - pz, d = Math.hypot(dx, dz); if (d < 1.2) walkTo = null; else { yaw = Math.atan2(-dx, -dz); f = 1; } }
  if (f || s) {
    const l = Math.hypot(f, s) || 1, sp = 7 * run * dt, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const mx = (fx * f + rx * s) / Math.max(1, l) * sp, mz = (fz * f + rz * s) / Math.max(1, l) * sp;
    if (!tryMove(px + mx, pz + mz)) { if (!tryMove(px + mx, pz)) tryMove(px, pz + mz); }
    moving = true; bob += dt * 9 * run; mapDirty = true;
  }
  const ty = walkH(px, pz) + EYE + (moving ? Math.sin(bob) * 0.06 : 0); py += (ty - py) * Math.min(1, dt * 12);
}

/* ---------- 지도 (네이버 지도처럼 줌·이동·순간이동) ---------- */
const MAP_RES = 640;
function mapColor(x, z, o) {
  const h = baseH(x, z);
  if (h < WATER) { const d = Math.min(1, (WATER - h) / 2.4); o[0] = 150 - d * 40; o[1] = 205 - d * 40; o[2] = 242 - d * 18; return; }
  let r, g, b;
  if (h > 27) { r = 250; g = 251; b = 255; } else if (h > 12) { const k = Math.min(1, (h - 12) / 15); r = 206 + k * 40; g = 200 + k * 48; b = 196 + k * 56; }
  else if (h < WATER + 0.8 || z > 80) { r = 243; g = 232; b = 190; }
  else if (forestness(x, z) > 0.45) { r = 166; g = 210; b = 150; } else if (flowerness(x, z) > 0.45) { r = 226; g = 238; b = 160; } else { r = 205; g = 232; b = 180; }
  const sh = (baseH(x + 1.8, z + 1.8) - baseH(x - 1.8, z - 1.8)) * 7; r -= sh; g -= sh; b -= sh;
  o[0] = Math.max(0, Math.min(255, r)); o[1] = Math.max(0, Math.min(255, g)); o[2] = Math.max(0, Math.min(255, b));
}
function mapInit() {
  const cv = ui.mapc; mm = { cv, ctx: cv.getContext("2d"), bmp: document.createElement("canvas"), row: 0, cx: 0, cz: 0, k: 3, pts: new Map(), ready: false, follow: true, drag: null };
  mm.bmp.width = mm.bmp.height = MAP_RES; mm.bctx = mm.bmp.getContext("2d"); mm.img = mm.bctx.createImageData(MAP_RES, 1);
  mm.bctx.fillStyle = "#a9d4f2"; mm.bctx.fillRect(0, 0, MAP_RES, MAP_RES);
  const el = ui.mapc;
  el.addEventListener("pointerdown", e => { mm.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); mm.drag = { moved: 0, t: performance.now(), x: e.clientX, y: e.clientY }; if (mm.pts.size === 2) mm.pinch = pinchDist(); });
  el.addEventListener("pointermove", e => {
    const p = mm.pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (mm.pts.size === 1) { mm.cx -= dx / mm.k; mm.cz -= dy / mm.k; mm.drag.moved += Math.abs(dx) + Math.abs(dy); mm.follow = false; mapDirty = true; }
    else if (mm.pts.size === 2) { const d = pinchDist(); if (mm.pinch) zoomAt(mm.k * d / mm.pinch, midpoint()); mm.pinch = d; mm.drag.moved += 99; }
  });
  const up = e => {
    if (!mm.pts.has(e.pointerId)) return; mm.pts.delete(e.pointerId);
    if (mm.pts.size === 0 && mm.drag && mm.drag.moved < 8 && performance.now() - mm.drag.t < 600) mapTap(e.clientX, e.clientY);
    if (mm.pts.size < 2) mm.pinch = 0; if (!mm.pts.size) mm.drag = null;
  };
  el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", e => { e.preventDefault(); zoomAt(mm.k * Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY }); }, { passive: false });
  el.addEventListener("dblclick", e => zoomAt(mm.k * 1.8, { x: e.clientX, y: e.clientY }));
}
function pinchDist() { const a = [...mm.pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; }
function midpoint() { const a = [...mm.pts.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 }; }
function mapMinK() { const r = ui.mapc.getBoundingClientRect(); return Math.min(r.width, r.height) / (HALF * 2.05); }
function toWorld(cx, cy) { const r = ui.mapc.getBoundingClientRect(); return { x: mm.cx + (cx - r.left - r.width / 2) / mm.k, z: mm.cz + (cy - r.top - r.height / 2) / mm.k }; }
function zoomAt(k, at) {
  const before = toWorld(at.x, at.y); mm.k = Math.max(mapMinK(), Math.min(16, k));
  const after = toWorld(at.x, at.y); mm.cx += before.x - after.x; mm.cz += before.z - after.z; mm.follow = false; mapDirty = true;
}
function mapTap(cx, cy) {
  const w = toWorld(cx, cy);
  const hit = homes.find(h => Math.abs(h.x - w.x) < PLOT / 2 + 4 / mm.k && Math.abs(h.z - w.z) < PLOT / 2 + 4 / mm.k);
  if (hit) setSel({ home: hit }); else setSel({ x: w.x, z: w.z });
}
function mapBuildStep() {
  if (mm.ready) return;
  const o = [0, 0, 0], d = mm.img.data, per = coarse ? 24 : 40;
  for (let n = 0; n < per && mm.row < MAP_RES; n++, mm.row++) {
    const z = (mm.row + 0.5) / MAP_RES * HALF * 2 - HALF;
    for (let i = 0; i < MAP_RES; i++) { const x = (i + 0.5) / MAP_RES * HALF * 2 - HALF; mapColor(x, z, o); d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2]; d[i * 4 + 3] = 255; }
    mm.bctx.putImageData(mm.img, 0, mm.row);
  }
  mapDirty = true; if (mm.row >= MAP_RES) mm.ready = true;
}
const TCOL = { road: "#8d969b", garden: "#3aa35f", cabin: "#b87f45", house: "#cf5b44", shop: "#2f7fc1", school: "#e6c97a", fountain: "#6fc3e8", tower: "#5d7388" };
function mapDraw() {
  const cv = mm.cv, r = cv.parentNode.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(r.width * dpr)), Hh = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; if (mm.k < mapMinK()) mm.k = mapMinK(); }
  const c = mm.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#a9d4f2"; c.fillRect(0, 0, W, Hh);
  if (mm.follow) { mm.cx = px; mm.cz = pz; }
  const k = mm.k * dpr, ox = W / 2 - mm.cx * k, oz = Hh / 2 - mm.cz * k;
  c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
  c.drawImage(mm.bmp, ox - HALF * k, oz - HALF * k, HALF * 2 * k, HALF * 2 * k);
  const X = x => ox + x * k, Z = z => oz + z * k;
  /* 다리 */
  c.fillStyle = "#b98a52"; c.fillRect(X(rc(BZ) - 15), Z(BZ - 2.4), 30 * k, 4.8 * k);
  /* 광장 마을 */
  { const tx = Town.TX, tz = Town.TZ, R = (r, col) => { c.fillStyle = col; c.fillRect(X(tx + r[0]), Z(tz + r[1]), (r[2] - r[0]) * k, (r[3] - r[1]) * k); };
    Town.ZONES.forEach(zn => R(zn.r, zn.c)); Town.ROADS.forEach(r => { const ns = r[2] - r[0] < 20; R(ns ? [r[0] - 3, r[1], r[2] + 3, r[3]] : [r[0], r[1] - 3, r[2], r[3] + 3], "#e1dccd"); });
    Town.ROADS.forEach(r => R(r, "#9aa0a8")); R([-13, -13, 13, 13], "#e9dcbf");
    Town.BRIDGES.forEach(b => { c.fillStyle = "#b98a52"; c.fillRect(X(b.x - b.len / 2), Z(b.z - b.wid / 2), b.len * k, b.wid * k); });
    if (mm.k > 2.2) Town.BUILDINGS.forEach(b => { const sw = b.face === "+x" || b.face === "-x", w = sw ? b.d : b.w, d = sw ? b.w : b.d; c.fillStyle = "#" + b.wall.toString(16).padStart(6, "0"); c.fillRect(X(tx + b.x - w / 2), Z(tz + b.z - d / 2), w * k, d * k); c.strokeStyle = "#" + b.roof.toString(16).padStart(6, "0"); c.lineWidth = 2 * dpr; c.strokeRect(X(tx + b.x - w / 2), Z(tz + b.z - d / 2), w * k, d * k); });
    if (mm.k > 1.0) { c.font = "700 " + Math.min(15, 9 + mm.k) * dpr + "px 'Noto Sans KR',sans-serif"; c.textAlign = "center"; c.lineWidth = 3 * dpr; Town.POIS.forEach(p => { const sx = X(tx + p.x), sy = Z(tz + p.z); c.strokeStyle = "rgba(255,255,255,.95)"; c.fillStyle = "#2b3350"; c.strokeText(p.icon + p.name, sx, sy); c.fillText(p.icon + p.name, sx, sy); }); if (mm.k > 3.5) Town.BUILDINGS.forEach(b => { if (Town.POIS.some(p => p.name === b.name)) return; const sx = X(tx + b.x), sy = Z(tz + b.z); c.strokeStyle = "rgba(255,255,255,.95)"; c.fillStyle = "#2b3350"; c.strokeText(b.icon + b.name, sx, sy); c.fillText(b.icon + b.name, sx, sy); }); } }
  /* 나무 점 (확대했을 때) */
  if (mm.k > 3.2) { treeDots.forEach(t => { const sx = X(t[0]), sy = Z(t[1]); if (sx < -8 || sy < -8 || sx > W + 8 || sy > Hh + 8) return; c.fillStyle = t[2] ? "#6fbf6a" : "#4f9f5f"; c.beginPath(); c.arc(sx, sy, Math.max(1.5, 2.2 * k * 0.5 / dpr * dpr), 0, 6.283); c.fill(); }); }
  /* 집 */
  homes.forEach(h => {
    const sx = X(h.x), sy = Z(h.z), s = PLOT * k; if (sx < -s || sy < -s || sx > W + s || sy > Hh + s) return;
    const accent = "#" + Mo.ROOFS[Mo.h32(h.seed || h.no) % Mo.ROOFS.length].toString(16).padStart(6, "0");
    if (s > 26) {
      c.fillStyle = "#9be07f"; c.fillRect(sx - s / 2, sy - s / 2, s, s); c.strokeStyle = accent; c.lineWidth = Math.max(1.5, dpr * 1.5); c.strokeRect(sx - s / 2, sy - s / 2, s, s);
      const ts = s / 8, ks = Object.keys(h.tiles || {});
      ks.forEach(key => { const m = /^(\d),(\d)$/.exec(key); if (!m) return; c.fillStyle = TCOL[h.tiles[key]] || "#999"; c.fillRect(sx - s / 2 + (+m[2]) * ts + ts * 0.08, sy - s / 2 + (+m[1]) * ts + ts * 0.08, ts * 0.84, ts * 0.84); });
      if (!ks.length) { c.fillStyle = TCOL.house; c.fillRect(sx - ts, sy - ts, ts * 2, ts * 2); }
    } else { c.fillStyle = accent; c.beginPath(); c.arc(sx, sy, h.mine ? 9 * dpr : 6 * dpr, 0, 6.283); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 2 * dpr; c.stroke(); }
    if (h.mine) { c.fillStyle = "#ffcf33"; c.font = "700 " + 18 * dpr + "px sans-serif"; c.textAlign = "center"; c.fillText("★", sx, sy - (s > 26 ? s / 2 + 6 * dpr : 12 * dpr)); }
    if (mm.k > 1.3 || h.mine) {
      c.font = "700 " + 12 * dpr + "px 'Noto Sans KR',sans-serif"; c.textAlign = "center"; c.lineWidth = 3 * dpr; c.strokeStyle = "rgba(255,255,255,.95)"; c.fillStyle = "#2b3350";
      const ty = sy + (s > 26 ? s / 2 + 14 * dpr : 20 * dpr); c.strokeText(h.nick, sx, ty); c.fillText(h.nick, sx, ty);
    }
  });
  /* 선택 */
  if (selected) {
    const sx = X(selected.home ? selected.home.x : selected.x), sy = Z(selected.home ? selected.home.z : selected.z);
    if (!selected.home && canBuild) { const s = PLOT * k, ok = placeCheck(selected.x, selected.z, homes, meNo).ok; c.fillStyle = ok ? "rgba(76,217,100,.3)" : "rgba(255,90,90,.3)"; c.fillRect(sx - s / 2, sy - s / 2, s, s); c.strokeStyle = ok ? "#2fb84a" : "#e5484d"; c.lineWidth = 2 * dpr; c.strokeRect(sx - s / 2, sy - s / 2, s, s); }
    c.fillStyle = "#ff4d4f"; c.beginPath(); c.moveTo(sx, sy); c.bezierCurveTo(sx - 13 * dpr, sy - 18 * dpr, sx - 10 * dpr, sy - 36 * dpr, sx, sy - 36 * dpr); c.bezierCurveTo(sx + 10 * dpr, sy - 36 * dpr, sx + 13 * dpr, sy - 18 * dpr, sx, sy); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(sx, sy - 25 * dpr, 4 * dpr, 0, 6.283); c.fill();
  }
  /* 내 위치: 파란 시야 부채꼴과 흰 핀 */
  const mx = X(px), my = Z(pz), a = -yaw - Math.PI / 2, len = 46 * dpr;
  const g = c.createRadialGradient(mx, my, 0, mx, my, len); g.addColorStop(0, "rgba(55,130,255,.55)"); g.addColorStop(1, "rgba(55,130,255,0)");
  c.fillStyle = g; c.beginPath(); c.moveTo(mx, my); c.arc(mx, my, len, a - 0.62, a + 0.62); c.closePath(); c.fill();
  c.fillStyle = "#fff"; c.strokeStyle = "#2f6bff"; c.lineWidth = 3 * dpr; c.beginPath(); c.arc(mx, my, 8 * dpr, 0, 6.283); c.fill(); c.stroke();
  c.fillStyle = "#2f6bff"; c.beginPath(); c.arc(mx, my, 3.4 * dpr, 0, 6.283); c.fill();
  mapDirty = false;
}

/* ---------- 화면 요소 ---------- */
const CSS = `
.ex{position:absolute;inset:0;display:flex;flex-direction:column;background:#0b0f22;font-family:inherit;color:#1c2340;user-select:none;-webkit-user-select:none}
.ex.wide{flex-direction:row}
.ex-view{position:relative;flex:1 1 58%;min-height:0;min-width:0;overflow:hidden}
.ex-map{position:relative;flex:1 1 42%;min-height:0;min-width:0;overflow:hidden;background:#a9d4f2}
.ex.m-view .ex-map,.ex.m-map .ex-view{display:none}
.ex canvas{display:block;width:100%;height:100%;touch-action:none}
.ex-view canvas{cursor:grab}
.ex-b{position:absolute;width:44px;height:44px;border-radius:50%;border:0;background:rgba(30,34,52,.78);color:#fff;font-size:19px;cursor:pointer;display:grid;place-items:center;backdrop-filter:blur(4px);box-shadow:0 2px 8px rgba(0,0,0,.25);padding:0}
.ex-b:hover{background:rgba(30,34,52,.92)}
.ex-b.light{background:#fff;color:#2b3350}
.ex-compass{position:absolute;left:12px;top:12px;width:54px;height:54px;border-radius:50%;background:rgba(30,34,52,.8);display:grid;place-items:center;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.25)}
.ex-compass i{position:absolute;top:3px;left:50%;transform:translateX(-50%);color:#fff;font:700 11px sans-serif;font-style:normal}
.ex-compass svg{width:30px;height:30px;transition:transform .05s linear}
.ex-joy{position:absolute;left:18px;bottom:18px;width:104px;height:104px;border-radius:50%;background:rgba(255,255,255,.2);border:2px solid rgba(255,255,255,.5);touch-action:none;display:none}
.ex.touch .ex-joy{display:block}
.ex-knob{position:absolute;left:50%;top:50%;width:44px;height:44px;border-radius:50%;background:rgba(255,255,255,.75);transform:translate(-50%,-50%)}
.ex-hint{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:rgba(20,24,44,.72);color:#fff;padding:7px 14px;border-radius:999px;font-size:12.5px;white-space:nowrap;pointer-events:none;max-width:92%;overflow:hidden;text-overflow:ellipsis}
.ex.touch .ex-hint{left:auto;right:12px;transform:none;bottom:auto;top:14px;display:none}
.ex-fade{position:absolute;inset:0;background:#fff;opacity:0;transition:opacity .16s;pointer-events:none;z-index:6}
.ex-tag{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:rgba(20,24,44,.72);color:#fff;padding:6px 14px;border-radius:999px;font-size:13px;font-weight:700;pointer-events:none;white-space:nowrap}
.ex-zoom{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;gap:8px}
.ex-zoom .ex-b{position:static}
.ex-card{position:absolute;left:10px;right:10px;bottom:10px;background:#fff;border-radius:20px;padding:12px 16px 14px;box-shadow:0 6px 24px rgba(20,30,70,.28);z-index:4}
.ex-card h4{margin:0;font:800 18px/1.25 inherit}
.ex-card p{margin:3px 0 0;font-size:13px;color:#5a6280}
.ex-card .acts{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.ex-card button{border:0;border-radius:999px;padding:9px 16px;font:700 14px inherit;cursor:pointer;background:#eef1fa;color:#2b3350}
.ex-card button.p{background:#2f6bff;color:#fff}
.ex-card button.g{background:#2fb84a;color:#fff}
.ex-card button:disabled{opacity:.45;cursor:default}
.ex-card .x{position:absolute;right:10px;top:8px;padding:4px 10px;background:transparent;font-size:18px;color:#8a92ab}
.ex-poi{position:absolute;left:10px;right:64px;top:10px;display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}
.ex-poi::-webkit-scrollbar{display:none}
.ex-poi button{flex:0 0 auto;border:0;border-radius:999px;padding:7px 12px;background:rgba(255,255,255,.94);color:#2b3350;font:700 13px inherit;cursor:pointer;box-shadow:0 1px 5px rgba(20,30,70,.22)}
`;
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function setMode(m) { mode = m; ui.root.classList.toggle("m-view", m === "view"); ui.root.classList.toggle("m-map", m === "map"); setTimeout(() => { resize(); mapDirty = true; }, 30); }
function makeDom() {
  if (!document.getElementById("ex-css")) { const s = el("style"); s.id = "ex-css"; s.textContent = CSS; document.head.appendChild(s); }
  const root = el("div", "ex"); if (coarse) root.classList.add("touch");
  const view = el("div", "ex-view"), map = el("div", "ex-map");
  root.append(view, map); host.appendChild(root); ui.root = root; ui.view = view; ui.map = map;
  ui.compass = el("div", "ex-compass", '<i>N</i><svg id="exc" viewBox="0 0 30 30"><polygon points="15,4 21,16 15,13 9,16" fill="#ff4d4f"/><polygon points="15,26 21,16 15,13 9,16" fill="#e7ecf7"/></svg>'); view.appendChild(ui.compass);
  ui.tag = el("div", "ex-tag", ""); view.appendChild(ui.tag);
  const btn = (txt, cls, label, fn) => { const b = el("button", "ex-b " + cls, txt); b.title = label; b.setAttribute("aria-label", label); b.addEventListener("click", fn); return b; };
  const col = el("div", "ex-zoom"); col.style.top = "12px";
  col.append(btn("✕", "", "세계지도로 돌아가기", () => opts.onExit && opts.onExit()), btn("🏠", "", "내 집으로 이동", () => { if (!goHome()) say("아직 내 집터가 없어요. 지도에서 빈 땅을 눌러 보세요."); }), btn("🏛", "", "광장 마을로 이동", () => { const w = Town.W(0, 31); teleport(w[0], w[1], { x: Town.TX, z: Town.TZ - 10 }); }), btn("⤢", "", "크게 보기", () => setMode(mode === "view" ? "split" : "view")));
  if (host.requestFullscreen) col.append(btn("⛶", "", "전체화면", () => { if (document.fullscreenElement) document.exitFullscreen(); else host.requestFullscreen().catch(() => {}); }));
  view.appendChild(col); ui.homeBtn = col.children[1];
  ui.joy = el("div", "ex-joy", '<div class="ex-knob"></div>'); ui.knob = ui.joy.firstChild; view.appendChild(ui.joy);
  ui.hint = el("div", "ex-hint", "걷기 W A S D · 둘러보기 드래그 · 땅을 누르면 선택"); view.appendChild(ui.hint);
  ui.fade = el("div", "ex-fade"); root.appendChild(ui.fade);
  ui.mapc = el("canvas"); map.appendChild(ui.mapc);
  const zc = el("div", "ex-zoom");
  zc.append(btn("＋", "light", "확대", () => zoomAt(mm.k * 1.6, centerPt())), btn("－", "light", "축소", () => zoomAt(mm.k / 1.6, centerPt())), btn("◎", "light", "내 위치", () => { mm.follow = true; mm.k = Math.max(mm.k, 3); mapDirty = true; }), btn("⤢", "light", "지도 크게 보기", () => setMode(mode === "map" ? "split" : "map")));
  map.appendChild(zc);
  ui.legend = el("div", "ex-poi"); map.appendChild(ui.legend);
  Town.POIS.forEach(p => { const b = el("button", "", p.icon + " " + p.name); b.addEventListener("click", () => { const w = Town.W(p.x, p.z); setSel({ x: w[0], z: w[1], poi: p }); mm.follow = false; mm.cx = w[0]; mm.cz = w[1]; mm.k = Math.max(mm.k, 5); mapDirty = true; }); ui.legend.appendChild(b); });
  const hb = el("button", "", "🏠 내 집"); hb.addEventListener("click", () => { const m = homes.find(h => h.mine); if (m) { setSel({ home: m }); mm.follow = false; mm.cx = m.x; mm.cz = m.z; mm.k = Math.max(mm.k, 4); mapDirty = true; } else say("아직 내 집터가 없어요."); }); ui.legend.appendChild(hb);
  ui.card = el("div", "ex-card"); map.appendChild(ui.card);
  ui.card.addEventListener("click", e => {
    const b = e.target.closest("[data-a]"); if (!b || b.disabled) return; const a = b.dataset.a;
    if (a === "close") setSel(null);
    else if (a === "tp") { const s = selected; if (!s) return; if (s.home) teleport(s.home.x, s.home.z + PLOT / 2 + 5, { x: s.home.x, z: s.home.z }); else teleport(s.x, s.z, true); }
    else if (a === "walk") { const s = selected; if (!s) return; walkTo = s.home ? { x: s.home.x, z: s.home.z + PLOT / 2 + 3 } : { x: s.x, z: s.z }; setMode("split"); }
    else if (a === "place") placeHere();
    else if (a === "open") { if (selected && selected.home && opts.onOpen) opts.onOpen(selected.home.no); }
    else if (a === "build") opts.onBuild && opts.onBuild();
  });
}
function centerPt() { const r = ui.mapc.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function say(t) { ui.tag.textContent = t; ui.tag.style.display = "block"; clearTimeout(say.t); say.t = setTimeout(updateTag, 3200); }
function updateTag() { ui.tag.textContent = "수업 대륙 · " + biomeName(px, pz); ui.tag.style.display = "block"; }
function renderCard() {
  const c = ui.card; if (!c) return;
  if (!selected) {
    const nh = nearestHome(px, pz), near = nh ? (nh.d < 30 ? nh.home.nick + "의 집 근처예요" : "가장 가까운 집: " + nh.home.nick + " · " + Math.round(nh.d) + "m") : "아직 지어진 집이 없어요";
    c.innerHTML = "<h4>수업 대륙 · " + biomeName(px, pz) + "</h4><p>" + esc(near) + (pending ? " · 집터를 아직 못 정한 친구 " + pending + "명" : "") + "</p>";
    return;
  }
  if (selected.home) {
    const h = selected.home;
    c.innerHTML = '<button class="x" data-a="close" aria-label="닫기">×</button><h4>' + esc(h.nick) + "의 집" + (h.mine ? " ⭐" : "") + "</h4><p>건물 " + (h.count || 0) + '채 · 약 ' + Math.round(Math.hypot(h.x - px, h.z - pz)) + 'm 떨어져 있어요</p><div class="acts"><button class="p" data-a="tp">📍 순간이동</button><button data-a="walk">🚶 걸어가기</button>' +
      (!demo() ? '<button data-a="open">자세히 보기</button>' : '') + (h.mine && opts.onBuild ? '<button class="g" data-a="build">🏗 건물 짓기</button>' : '') + "</div>";
    return;
  }
  const bn = selected.poi ? selected.poi.icon + " " + selected.poi.name : biomeName(selected.x, selected.z), deep = baseH(selected.x, selected.z) < WATER - 0.2;
  let extra = "", acts = '<button class="p" data-a="tp"' + (deep ? " disabled" : "") + '>📍 순간이동</button><button data-a="walk"' + (deep ? " disabled" : "") + ">🚶 걸어가기</button>";
  if (canBuild) {
    const ck = placeCheck(selected.x, selected.z, homes, meNo), mine = homes.some(h => h.mine);
    extra = '<p style="color:' + (ck.ok ? "#1f8f3a" : "#d6403f") + ';font-weight:700">' + esc(ck.why) + "</p>";
    acts += '<button class="g" data-a="place"' + (ck.ok ? "" : " disabled") + ">🏠 " + (mine ? "여기로 이사하기" : "여기에 내 집 짓기") + "</button>";
  }
  c.innerHTML = '<button class="x" data-a="close" aria-label="닫기">×</button><h4>' + bn + "</h4><p>" + (deep ? "물 위라서 들어갈 수 없어요" : "여기까지 약 " + Math.round(Math.hypot(selected.x - px, selected.z - pz)) + "m") + "</p>" + extra + '<div class="acts">' + acts + "</div>";
}
const demo = () => !!(opts.isDemo && opts.isDemo());

/* ---------- 루프 ---------- */
function resize() {
  if (!built || !ui.view.clientWidth || !ui.view.clientHeight) return;
  const w = ui.view.clientWidth, h = ui.view.clientHeight;
  ui.root.classList.toggle("wide", host.clientWidth / Math.max(1, host.clientHeight) > 1.25);
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.9 ? 80 : 70; camera.updateProjectionMatrix(); mapDirty = true;
}
let lastCard = 0;
function frame(now) {
  if (!running) return; raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (lastT || now)) / 1000); lastT = now; const t = (now - clock0) / 1000;
  step(dt);
  camera.position.set(px, py, pz); camera.rotation.set(pitch, yaw, 0, "YXZ");
  if (!reduce) updaters.forEach(f => f(t)); Mo.tick(t);
  sunLight.target.position.set(px, 0, pz); sunLight.position.set(px + 60, 90, pz - 50);
  /* 장소에 따라 안개 분위기가 바뀐다 */
  const b = biomeName(px, pz), tint = b === "숲" ? 0xc3e0c6 : b === "산" || b === "산 정상" ? 0xe3edf9 : b === "호수" || b === "강가" || b === "강" ? 0xc2e8f0 : b === "꽃밭" ? 0xf1e6ee : 0xcfe6f5;
  fogBase.lerp(new THREE.Color(tint), 0.02); scene.fog.color.copy(fogBase); scene.fog.density += ((b === "산 정상" ? 0.0058 : b === "숲" ? 0.0052 : 0.0042) - scene.fog.density) * 0.03;
  renderer.render(scene, camera);
  ui.compass.querySelector("svg").style.transform = "rotate(" + (yaw * 180 / Math.PI) + "deg)";
  if (mm) { if (!mm.ready) mapBuildStep(); if (mapDirty || mm.follow) mapDraw(); }
  if (now - lastCard > 700) { lastCard = now; if (!selected) renderCard(); updateTag(); }
}

function applyHomes(list) {
  homes = list.map(h => ({ no: h.no, nick: h.nick, seed: h.seed || h.nick, x: h.x, z: h.z, h: baseH(h.x, h.z), count: h.count || 0, tiles: h.tiles || {}, mine: !!h.mine }));
}
function refreshWorld() { if (!built) return; applyPlots(); scenery(); buildHomes(); updateMark(); renderCard(); mapDirty = true; }

return {
  mount(el0, o) {
    if (built) return true;
    host = el0; opts = o || {};
    try { renderer = new THREE.WebGLRenderer({ antialias: !coarse, alpha: false }); } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, coarse ? 1.5 : 1.75));
    if (!coarse) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
    renderer.domElement.setAttribute("aria-label", "수업 대륙 1인칭 탐험 화면");
    makeDom(); ui.view.insertBefore(renderer.domElement, ui.view.firstChild);
    build(); built = true; wireView(); mapInit(); mm.k = mapMinK() * 1.4;
    scenery(); buildHomes();
    { const sp = Town.W(0, 37); px = sp[0]; pz = sp[1]; yaw = 0; pitch = 0.02; py = walkH(px, pz) + EYE; mm.cx = px; mm.cz = pz; }
    new ResizeObserver(resize).observe(host); new ResizeObserver(resize).observe(ui.view); resize(); renderCard(); updateTag();
    return true;
  },
  /* d: {homes:[{no,nick,seed,x,z,count,tiles,mine}], canBuild, me, pending} */
  setData(d) {
    const sig = JSON.stringify([d.homes, d.canBuild, d.me, d.pending]);
    canBuild = !!d.canBuild; meNo = d.me || null; pending = d.pending || 0;
    if (sig === lastSig) return; lastSig = sig;
    const mineBefore = homes.find(h => h.mine);
    applyHomes(d.homes || []); if (selected && selected.home) selected = homes.find(h => h.no === selected.home.no) ? { home: homes.find(h => h.no === selected.home.no) } : null;
    refreshWorld(); if (ui.homeBtn) ui.homeBtn.style.opacity = homes.some(h => h.mine) ? 1 : 0.45;
    const mineNow = homes.find(h => h.mine); if (mineNow && (!mineBefore || mineBefore.x !== mineNow.x || mineBefore.z !== mineNow.z) && mineBefore !== undefined) { selected = null; renderCard(); }
  },
  start() { if (!built || running) return; running = true; lastT = 0; resize(); raf = requestAnimationFrame(frame); },
  stop() { running = false; cancelAnimationFrame(raf); Object.keys(keys).forEach(k => keys[k] = false); joy.x = joy.z = 0; },
  resize, goHome, teleport, demoHomes, placeCheck, biomeName,
  clearSelection() { setSel(null); },
  _debug() { return { px, pz, py, yaw, homes: homes.length, mode, set(x, z, y, p) { px = x; pz = z; py = walkH(x, z) + EYE; if (y != null) yaw = y; if (p != null) pitch = p; mapDirty = true; }, H: walkH, selected: () => selected, setMode, tap: mapTap, zoom: k => { mm.k = k; mapDirty = true; } }; }
};
})();
