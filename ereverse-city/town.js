/* eReverse 광장 마을: 학생들 집이 있는 들판과 따로 떨어진, 길·상점·공공기관·학교·정류장·공원·하천이 갖춰진 완성된 마을.
   높이 규칙(mod)과 배치 정보는 THREE 없이도 쓸 수 있고, build()가 THREE 로 3D 마을을 만든다. */
var EreverseTown = (function () {
"use strict";
const TX = 40, TZ = -17, TH = 1.7, FLAT = 42, HOME_KEEP = 54;   // 마을 중심(월드), 바닥 높이, 평평한 반지름, 학생 집터 금지 반지름
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const streamX = lz => 31 + 2 * Math.sin(lz * 0.12);
const W = (lx, lz) => [TX + lx, TZ + lz];

/* 지형: 마을 터를 평평하게 고르고 하천(동쪽)과 연못을 판다. 월드 좌표 → 높이 */
function mod(x, z, h) {
  const lx = x - TX, lz = z - TZ, d = Math.hypot(lx, lz);
  if (d > 62) return h;
  const k = 1 - smooth(FLAT, 58, d); h = h + (TH - h) * k;
  const kk = 1 - smooth(40, 52, d);
  if (kk > 0) {
    let c = (1 - smooth(2.0, 4.8, Math.abs(lx - streamX(lz)))) * (1 - smooth(34, 46, Math.abs(lz)));
    c = Math.max(c, 1 - smooth(4, 7, Math.hypot(lx - 31, lz + 40)), 1 - smooth(4, 7, Math.hypot(lx - 31, lz - 44)));
    if (c > 0) h = h * (1 - c * kk) + (-0.75) * c * kk;
  }
  return h;
}
function inTown(x, z, r) { return Math.hypot(x - TX, z - TZ) < (r || FLAT + 4); }

/* 다리 (월드 좌표): 높이를 데크로 올려 걸어서 건널 수 있게 한다 */
const BRIDGES = [
  { x: TX + 31, z: TZ + 0, len: 11, wid: 8, deck: TH + 0.15 },
  { x: TX + 31, z: TZ - 22, len: 9, wid: 3.4, deck: TH + 0.15 }
];
function deckAt(x, z) {
  for (const b of BRIDGES) { const k = (1 - smooth(b.len / 2 - 1.5, b.len / 2, Math.abs(x - b.x))) * (1 - smooth(b.wid / 2 - 0.4, b.wid / 2, Math.abs(z - b.z))); if (k > 0) return { k, y: b.deck }; }
  return null;
}

/* 건물 배치 (마을 중심 기준 로컬 좌표, face: 문이 향하는 쪽) */
const SHOP = [0xff8a65, 0x4fc3f7, 0xf06292, 0x81c784, 0xffd54f, 0xba68c8];
const BUILDINGS = [
  // 상점가 (남쪽 큰길)
  { name: "빵집", icon: "🥐", x: -12, z: 21, w: 7, d: 8, h: 5.5, wall: 0xffe0b2, roof: 0xc0763a, face: "+x", aw: SHOP[0], kind: "shop" },
  { name: "편의점", icon: "🏪", x: -12, z: 29, w: 7, d: 8, h: 5.5, wall: 0xeaf4ff, roof: 0x3d7fd1, face: "+x", aw: SHOP[1], kind: "shop" },
  { name: "꽃집", icon: "💐", x: -12, z: 37, w: 7, d: 8, h: 5.5, wall: 0xffe3ec, roof: 0xd6638a, face: "+x", aw: SHOP[2], kind: "shop" },
  { name: "문구점", icon: "✏️", x: 12, z: 21, w: 7, d: 8, h: 5.5, wall: 0xe6f4d8, roof: 0x4f9f5f, face: "-x", aw: SHOP[3], kind: "shop" },
  { name: "카페", icon: "☕", x: 12, z: 29, w: 7, d: 8, h: 5.5, wall: 0xf1e1cf, roof: 0x7a4b2a, face: "-x", aw: SHOP[4], kind: "shop" },
  { name: "서점", icon: "📚", x: 12, z: 37, w: 7, d: 8, h: 5.5, wall: 0xe8defc, roof: 0x6f55b8, face: "-x", aw: SHOP[5], kind: "shop" },
  // 공공기관
  { name: "시청", icon: "🏛", x: 0, z: -36, w: 24, d: 10, h: 9, wall: 0xf3efe3, roof: 0x5c6f8a, face: "+z", kind: "hall" },
  { name: "주민센터", icon: "🏢", x: -14, z: -21, w: 8, d: 10, h: 6.5, wall: 0xf6e7c8, roof: 0xa2593a, face: "+x", kind: "plain" },
  { name: "병원", icon: "🏥", x: -20, z: -12, w: 12, d: 9, h: 8, wall: 0xffffff, roof: 0xe05252, face: "+z", kind: "hospital" },
  { name: "소방서", icon: "🚒", x: -33, z: -12, w: 11, d: 9, h: 7, wall: 0xf2d6d0, roof: 0xc94a3d, face: "+z", kind: "fire" },
  { name: "도서관", icon: "📖", x: 19, z: -12, w: 12, d: 9, h: 7.5, wall: 0xf0e6d2, roof: 0x7a5a3a, face: "+z", kind: "library" },
  { name: "우체국", icon: "✉️", x: 18, z: 12, w: 9, d: 8, h: 6, wall: 0xfff0d0, roof: 0xe0553d, face: "-z", kind: "post" },
  { name: "마트", icon: "🛒", x: -20, z: 12, w: 11, d: 8, h: 6, wall: 0xe9f3df, roof: 0x3f9a5c, face: "-z", aw: 0x4caf50, kind: "shop" },
  { name: "학교", icon: "🏫", x: -28, z: 22, w: 20, d: 10, h: 9.5, wall: 0xf3d98b, roof: 0xb34a33, face: "+z", kind: "school" }
];
const POIS = [
  { key: "plaza", name: "광장", icon: "⛲", x: 0, z: 0 },
  { key: "hall", name: "시청", icon: "🏛", x: 0, z: -28 },
  { key: "school", name: "학교", icon: "🏫", x: -28, z: 34 },
  { key: "shops", name: "상점가", icon: "🛍", x: 0, z: 26 },
  { key: "bus", name: "정류장", icon: "🚌", x: 8, z: 18 },
  { key: "park", name: "공원", icon: "🌳", x: 18, z: -23 },
  { key: "stream", name: "하천", icon: "🏞", x: 28, z: 6 },
  { key: "library", name: "도서관", icon: "📖", x: 19, z: -6 },
  { key: "market", name: "시장", icon: "🧺", x: 8.5, z: 8.5 }
];
function footprint(b) { const sw = b.face === "+x" || b.face === "-x"; return { x: b.x, z: b.z, hw: (sw ? b.d : b.w) / 2, hd: (sw ? b.w : b.d) / 2 }; }
const OBST = BUILDINGS.map(footprint).concat([{ x: 8.5, z: -8.5, hw: 5.2, hd: 5.2 }, { x: -8.5, z: -8.5, hw: 1.6, hd: 1.6 }, { x: 18, z: -22, hw: 4.2, hd: 3.4 }, { x: 22, z: -27, hw: 2.6, hd: 2.6 }]);
function blocked(wx, wz) {
  const lx = wx - TX, lz = wz - TZ;
  for (const o of OBST) if (Math.abs(lx - o.x) < o.hw + 0.5 && Math.abs(lz - o.z) < o.hd + 0.5) return true;
  return false;
}
/* 지도에 그릴 도로와 구역 (로컬) */
const ROADS = [[-4, -30, 4, 40], [-40, -4, 40, 4]].map(r => [r[0], r[1], r[2], r[3]]);
const ZONES = [{ c: "#e9dcbf", r: [-13, -13, 13, 13] }, { c: "#a6e08a", r: [8, -30, 28, -15] }, { c: "#c98b5e", r: [-38, 30, -18, 39] }];

/* ---------- 3D ---------- */
function build(THREE, Mo, scene, ctx) {
  const { part, sm, sg } = Mo, root = new THREE.Group(); root.position.set(TX, TH, TZ); scene.add(root);
  const upd = [], coarse = ctx && ctx.coarse;
  const box = (w, h, d) => sg("tb" + w + "_" + h + "_" + d, () => new THREE.BoxGeometry(w, h, d));
  const cyl = (r0, r1, h, n) => sg("tc" + r0 + "_" + r1 + "_" + h + "_" + n, () => new THREE.CylinderGeometry(r0, r1, h, n || 10));
  const B = (g, w, h, d, col, x, y, z, o) => { const m = part(g, box(w, h, d), sm("t", col, o), x, y, z); m.castShadow = !coarse; m.receiveShadow = true; return m; };
  const C = (g, r0, r1, h, col, x, y, z, n, o) => { const m = part(g, cyl(r0, r1, h, n), sm("t", col, o), x, y, z); m.castShadow = !coarse; return m; };
  const glowM = (c) => sm("tg", c, { emissive: c, emissiveIntensity: 0.6 });
  const sign = (g, text, y, w) => { const s = Mo.nameSprite(text, w || 8, (w || 8) / 4); s.position.set(0, y, 0); g.add(s); };

  /* 바닥: 도로·보도·광장·잔디 */
  const flat = (x1, z1, x2, z2, col, y, th) => B(root, x2 - x1, th || 0.08, z2 - z1, col, (x1 + x2) / 2, y == null ? 0.04 : y, (z1 + z2) / 2);
  flat(-13, -13, 13, 13, 0xe3d6b8, 0.05, 0.1);
  for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) if ((i + j) % 2 === 0) flat(i * 2.2, j * 2.2, i * 2.2 + 2.2, j * 2.2 + 2.2, 0xd8c9a6, 0.11, 0.02);
  [[-4, -30, 4, -13], [-4, 13, 4, 41], [13, -4, 36, 4], [-40, -4, -13, 4]].forEach(r => flat(r[0], r[1], r[2], r[3], 0x4b5058, 0.07, 0.1));
  [[-7, -30, -4, -13], [4, -30, 7, -13], [-7, 13, -4, 41], [4, 13, 7, 41], [13, -7, 26, -4], [13, 4, 26, 7], [-40, -7, -13, -4], [-40, 4, -13, 7]].forEach(r => flat(r[0], r[1], r[2], r[3], 0xd2cabb, 0.1, 0.16));
  for (let z = 14; z < 40; z += 4) B(root, 0.25, 0.02, 2, 0xf4f0d8, 0, 0.13, z);
  for (let z = -28; z < -14; z += 4) B(root, 0.25, 0.02, 2, 0xf4f0d8, 0, 0.13, z);
  for (let x = 14; x < 26; x += 4) B(root, 2, 0.02, 0.25, 0xf4f0d8, x, 0.13, 0);
  for (let x = -38; x < -14; x += 4) B(root, 2, 0.02, 0.25, 0xf4f0d8, x, 0.13, 0);
  for (let i = -3; i <= 3; i++) { B(root, 0.7, 0.02, 3, 0xffffff, i * 1.1, 0.13, 15); B(root, 0.7, 0.02, 3, 0xffffff, i * 1.1, 0.13, -15); }
  flat(8, -30, 28, -15, 0x93df78, 0.03, 0.1);                                  // 공원 잔디
  flat(-38, 30, -18, 39.5, 0xc98b5e, 0.04, 0.1); flat(-36, 31.5, -20, 38, 0x6fc76a, 0.06, 0.04);   // 운동장
  [[-36, 34.75, 0.1, 6.5], [-20, 34.75, 0.1, 6.5], [-28, 31.5, 16, 0.1], [-28, 38, 16, 0.1], [-28, 34.75, 0.1, 6.5]].forEach(l => B(root, l[2], 0.02, l[3], 0xffffff, l[0], 0.09, l[1]));
  [[-36.5, 34.75], [-19.5, 34.75]].forEach(g => { B(root, 0.2, 2.4, 0.2, 0xffffff, g[0], 1.2, g[1] - 1.5); B(root, 0.2, 2.4, 0.2, 0xffffff, g[0], 1.2, g[1] + 1.5); B(root, 0.2, 0.2, 3.2, 0xffffff, g[0], 2.4, g[1]); });

  /* 하천(물은 월드 물 면이 보이고, 여기선 둑과 다리) */
  BRIDGES.forEach(b => {
    const lx = b.x - TX, lz = b.z - TZ, g = new THREE.Group(); g.position.set(lx, b.deck - TH, lz); root.add(g);
    B(g, b.len, 0.3, b.wid, 0xb98a52, 0, -0.15, 0);
    [-1, 1].forEach(s => { B(g, b.len, 0.15, 0.2, 0x7a5230, 0, 1.0, s * (b.wid / 2 - 0.1)); for (let i = -b.len / 2 + 0.5; i <= b.len / 2; i += 2) B(g, 0.25, 1.1, 0.25, 0x7a5230, i, 0.5, s * (b.wid / 2 - 0.1)); });
  });
  for (let z = -34; z <= 36; z += 7) { const x = streamX(z) - 3.8, x2 = streamX(z) + 3.8; [x, x2].forEach((xx, i) => { C(root, 0.9, 1.1, 0.5, 0x8d8a85, xx, 0.2, z + (i ? 2 : 0), 7); }); }

  /* 건물 */
  const YAW = { "+z": 0, "-z": Math.PI, "+x": Math.PI / 2, "-x": -Math.PI / 2 };
  function windowsOn(g, w, h, d, floors, z, col) {
    const n = Math.max(1, Math.floor(w / 2.6));
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (w / n); B(g, 1.1, 1.3, 0.12, col || 0xbfe6f5, x, 1.9 + f * 3.0, z, { emissive: 0x6fb7d8, emissiveIntensity: 0.25 }); }
  }
  function roofGable(g, w, d, h, col) {
    const r = (d + 1) / 1.732, geo = sg("rg" + r.toFixed(2) + "_" + w, () => { const gm = new THREE.CylinderGeometry(r, r, w + 1, 3); gm.rotateZ(Math.PI / 2); gm.rotateX(-Math.PI / 2); gm.scale(1, 0.62, 1); return gm; });
    const m = part(g, geo, sm("t", col), 0, h + r * 0.31, 0); m.castShadow = !coarse; return m;
  }
  function building(o) {
    const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = YAW[o.face]; root.add(g);
    B(g, o.w, o.h, o.d, o.wall, 0, o.h / 2, 0);
    const fz = o.d / 2 + 0.07;
    if (o.kind === "shop" || o.kind === "plain" || o.kind === "post" || o.kind === "library" || o.kind === "fire" || o.kind === "hospital") {
      if (o.kind === "hospital" || o.kind === "library" || o.kind === "fire") B(g, o.w + 0.6, 0.6, o.d + 0.6, o.roof, 0, o.h + 0.3, 0); else roofGable(g, o.w, o.d, o.h, o.roof);
    }
    const floors = Math.max(1, Math.round((o.h - 1) / 3.2));
    if (o.kind === "shop") {
      B(g, o.w - 1, 2.6, 0.12, 0xcdeefc, 0, 1.6, fz, { emissive: 0x6fb7d8, emissiveIntensity: 0.35 });
      const aw = B(g, o.w + 0.6, 0.22, 2.4, o.aw || 0xff8a65, 0, 3.15, fz + 1.1); aw.rotation.x = 0.28;
      B(g, 1.3, 2.2, 0.14, 0x6b4a2c, o.w / 2 - 1.3, 1.1, fz + 0.04);
      if (floors > 1) windowsOn(g, o.w, o.h, o.d, floors - 1, fz, 0xbfe6f5);
    } else {
      windowsOn(g, o.w, o.h, o.d, floors, fz);
      B(g, 2, 2.6, 0.14, 0x5b3a20, 0, 1.3, fz + 0.04);
    }
    if (o.kind === "hall") {
      for (let i = -4; i <= 4; i++) C(g, 0.45, 0.45, o.h - 0.4, 0xfaf7ee, i * 2.6, (o.h - 0.4) / 2 + 0.2, fz + 1.4, 10);
      B(g, o.w + 1, 0.9, 4.4, 0xe5dfcf, 0, o.h + 0.4, fz + 0.4);
      const tri = part(g, sg("hallroof", () => { const gm = new THREE.CylinderGeometry(3.2, 3.2, o.w + 2, 3); gm.rotateZ(Math.PI / 2); gm.rotateX(-Math.PI / 2); gm.scale(1, 0.5, 0.9); return gm; }), sm("t", o.roof), 0, o.h + 1.9, 0);
      C(g, 1.6, 1.6, 0.5, 0xffffff, 0, o.h + 3.3, fz + 0.3, 20).rotation.x = Math.PI / 2;
      C(g, 0.06, 0.06, 5, 0xdddddd, 0, o.h + 4.6, 0, 6); B(g, 1.6, 0.9, 0.05, 0xe04b4b, 0.9, o.h + 6.4, 0);
      for (let s = 0; s < 4; s++) B(g, o.w * 0.5 + s * 0.4, 0.22, 1.2, 0xd8d2c2, 0, 0.11 + s * 0.2, fz + 3.2 - s * 0.35);
    } else if (o.kind === "school") {
      B(g, 4, 3.4, 4, o.wall, 0, o.h + 1.7, 0); roofGable(g, 4, 4, o.h + 3.4, o.roof).scale.set(1, 1, 1);
      C(g, 1.3, 1.3, 0.4, 0xffffff, 0, o.h + 1.9, 2.1, 20).rotation.x = Math.PI / 2; B(g, 0.12, 0.9, 0.12, 0x333333, 0, o.h + 1.9, 2.35); B(g, 0.8, 0.1, 0.12, 0x333333, 0.3, o.h + 1.9, 2.35);
      B(g, 4, 0.9, 0.5, 0xb34a33, 0, 0.45, fz + 0.5); roofGable(g, o.w, o.d, o.h, 0xc65a3f);
      C(g, 0.07, 0.07, 6, 0xdddddd, o.w / 2 + 1, 3, o.d / 2 + 2, 6); B(g, 1.5, 0.9, 0.05, 0x2f7fc1, o.w / 2 + 1.8, 5.4, o.d / 2 + 2);
    } else if (o.kind === "hospital") {
      B(g, 3.4, 1, 0.12, 0xe05252, 0, o.h - 1.5, fz + 0.1); B(g, 1, 3.4, 0.12, 0xe05252, 0, o.h - 1.5, fz + 0.1);
    } else if (o.kind === "fire") {
      [-2.6, 2.6].forEach(x => B(g, 3.4, 3.8, 0.14, 0xc94a3d, x, 1.9, fz + 0.06)); B(g, 2.2, 8.8, 2.2, 0xd8b8b0, o.w / 2 - 1.2, 4.4, -o.d / 2 + 1.3);
      const tr = new THREE.Group(); tr.position.set(-2.6, 0, fz + 3.4); g.add(tr); B(tr, 2.2, 1.6, 5, 0xe53935, 0, 1.1, 0); B(tr, 2, 1.1, 1.4, 0xffffff, 0, 2.1, 1.4); [-1, 1].forEach(s => { C(tr, 0.5, 0.5, 0.3, 0x222222, s * 1.15, 0.5, -1.6, 10).rotation.z = Math.PI / 2; C(tr, 0.5, 0.5, 0.3, 0x222222, s * 1.15, 0.5, 1.6, 10).rotation.z = Math.PI / 2; }); B(tr, 0.2, 0.3, 3.6, 0xdddddd, 0, 2.1, -0.4);
    } else if (o.kind === "library") {
      B(g, 6, 0.5, 0.2, 0x7a5a3a, 0, o.h - 1.2, fz + 0.1); for (let i = -2; i <= 2; i++) B(g, 0.4, 1.2, 0.14, [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047, 0x8e24aa][i + 2], i * 0.9, o.h - 0.4, fz + 0.12);
    } else if (o.kind === "post") {
      C(g, 0.5, 0.5, 1.5, 0xe53935, o.w / 2 + 1.2, 0.75, fz + 1.6, 10); B(g, 1.1, 0.35, 1.1, 0xe53935, o.w / 2 + 1.2, 1.7, fz + 1.6);
    }
    const sp = Mo.nameSprite(o.icon + " " + o.name, 9, 2.25); sp.position.set(0, o.h + (o.kind === "hall" ? 8.4 : o.kind === "school" ? 6.8 : 3.2), 0); g.add(sp);
    return g;
  }
  BUILDINGS.forEach(building);

  /* 광장: 분수(북동) · 시계탑(북서) · 시장(남동) · 쉼터(남서) */
  const fnt = Mo.tileModel("fountain", 0); fnt.scale.set(9.5, 7, 9.5); fnt.position.set(8.5, 0.1, -8.5); root.add(fnt);
  C(root, 5.6, 5.6, 0.25, 0xcfc7b6, 8.5, 0.15, -8.5, 28);
  const tw = new THREE.Group(); tw.position.set(-8.5, 0.1, -8.5); root.add(tw);
  B(tw, 3, 1, 3, 0xd8d2c2, 0, 0.5, 0); B(tw, 2, 10, 2, 0xc9a37a, 0, 6, 0); B(tw, 2.6, 0.6, 2.6, 0x7a4b2a, 0, 11.3, 0);
  [[0, 1.05, 0], [0, -1.05, Math.PI], [1.05, 0, Math.PI / 2], [-1.05, 0, -Math.PI / 2]].forEach(f => { const c = C(tw, 0.9, 0.9, 0.2, 0xffffff, f[0], 9, f[1], 20); c.rotation.set(Math.PI / 2, 0, 0); c.position.set(f[0], 9, f[1]); if (f[0]) { c.rotation.set(0, 0, Math.PI / 2); } });
  const cone = part(tw, sg("twcone", () => new THREE.ConeGeometry(1.9, 2.6, 4)), sm("t", 0xc0553a), 0, 12.9, 0); cone.rotation.y = Math.PI / 4;
  [[-12, -11], [-6, -12], [-12, -6], [-6, -6]].forEach(p => { C(root, 0.9, 0.9, 0.5, 0x8d6e63, p[0], 0.3, p[1], 8); C(root, 0.8, 0.8, 0.15, 0x6b4a2c, p[0], 0.58, p[1], 8); [0xff6f91, 0xffd54f, 0xba68c8].forEach((c, i) => C(root, 0.18, 0.18, 0.5, c, p[0] + (i - 1) * 0.4, 0.9, p[1] + (i % 2) * 0.3, 6)); });
  [[5.5, 5.5, 0xe53935], [10.5, 5.5, 0x43a047], [5.5, 10.5, 0x1e88e5], [10.5, 10.5, 0xfdd835]].forEach(p => {
    const s = new THREE.Group(); s.position.set(p[0], 0.1, p[1]); root.add(s);
    [-1.3, 1.3].forEach(x => [-1, 1].forEach(z => C(s, 0.07, 0.07, 2.6, 0x8a6a45, x, 1.3, z * 0.9, 5))); B(s, 3.2, 0.12, 2.4, p[2], 0, 2.7, 0); B(s, 3, 0.9, 1.6, 0xb98a52, 0, 0.5, 0.1);
    [0xe53935, 0xffb300, 0x7cb342].forEach((c, i) => C(s, 0.28, 0.28, 0.3, c, -0.9 + i * 0.9, 1.1, 0.1, 8));
  });
  const mk = Mo.nameSprite("🧺 시장", 6, 1.5); mk.position.set(8, 5.5, 8); root.add(mk);
  const mnm = new THREE.Group(); mnm.position.set(-8.5, 0.1, 8.5); root.add(mnm); C(mnm, 1.3, 1.5, 0.8, 0xcfc7b6, 0, 0.4, 0, 12); C(mnm, 0.7, 0.9, 2.6, 0xb0a89a, 0, 2, 0, 10); part(mnm, sg("star", () => new THREE.OctahedronGeometry(0.9, 0)), glowM(0xffd54f), 0, 4.2, 0);
  upd.push(t => { mnm.children[2].rotation.y = t * 0.8; });
  [[-12, 5], [-5.5, 12], [-12, 11], [-5, 6]].forEach(p => { const t = Mo.tileModel("garden", Mo.h32("p" + p[0]) % 97); t.scale.set(4, 4.4, 4); t.position.set(p[0], 0.1, p[1]); root.add(t); });
  [[-8.5, 5.5, 0], [-8.5, 11.5, Math.PI], [-12.3, 8.5, Math.PI / 2], [-4.7, 8.5, -Math.PI / 2]].forEach(b => { const bn = new THREE.Group(); bn.position.set(b[0], 0.1, b[1]); bn.rotation.y = b[2]; root.add(bn); B(bn, 2.2, 0.15, 0.7, 0x9a6b3c, 0, 0.55, 0); B(bn, 2.2, 0.6, 0.12, 0x9a6b3c, 0, 0.95, -0.3); B(bn, 0.12, 0.55, 0.6, 0x555555, -0.9, 0.28, 0); B(bn, 0.12, 0.55, 0.6, 0x555555, 0.9, 0.28, 0); });

  /* 가로등·가로수 */
  const lamp = (x, z) => { C(root, 0.09, 0.12, 5.2, 0x3a3f4a, x, 2.7, z, 6); part(root, sg("lampb", () => new THREE.SphereGeometry(0.34, 8, 6)), glowM(0xffe9a6), x, 5.4, z); };
  for (let z = -28; z <= 38; z += 11) if (Math.abs(z) > 14) { lamp(-7.2, z); lamp(7.2, z); }
  for (let x = 16; x <= 36; x += 10) { lamp(x, -7.2); lamp(x, 7.2); } for (let x = -16; x >= -38; x -= 11) { lamp(x, -7.2); lamp(x, 7.2); }
  [[-13.5, -13.5], [13.5, -13.5], [-13.5, 13.5], [13.5, 13.5]].forEach(p => lamp(p[0], p[1]));
  const treeAt = (x, z, s) => { const t = Mo.tileModel("garden", Mo.h32("t" + x + z) % 97); t.scale.set(s || 3.6, (s || 3.6) * 1.15, s || 3.6); t.position.set(x, 0.1, z); root.add(t); };
  for (let z = -26; z <= 40; z += 8) if (Math.abs(z) > 17) { treeAt(-7.6, z + 3, 3.4); treeAt(7.6, z + 3, 3.4); }
  for (let x = -37; x <= -15; x += 8) { treeAt(x, -7.7, 3.4); treeAt(x, 7.7, 3.4); } treeAt(33, -7.5, 3.4); treeAt(33, 7.5, 3.4);

  /* 정류장 */
  const stop = (x, z, rot) => {
    const s = new THREE.Group(); s.position.set(x, 0.1, z); s.rotation.y = rot; root.add(s);
    [-1.6, 1.6].forEach(px => C(s, 0.07, 0.07, 2.6, 0x555b66, px, 1.3, 0, 6)); B(s, 3.8, 0.14, 1.9, 0x2f7fc1, 0, 2.65, 0); B(s, 3.4, 1.6, 0.08, 0xcdeefc, 0, 1.6, -0.85, { transparent: true, opacity: 0.55 });
    B(s, 2.6, 0.12, 0.6, 0x9a6b3c, 0, 0.6, -0.5); C(s, 0.05, 0.05, 3.2, 0x777777, 2.3, 1.6, 0.6, 6); B(s, 1.1, 0.7, 0.08, 0x2f7fc1, 2.3, 3.0, 0.6);
    const sp = Mo.nameSprite("🚌 정류장", 5, 1.25); sp.position.set(0, 4.1, 0); s.add(sp);
  };
  stop(6, 17, Math.PI / 2); stop(-6, -17, -Math.PI / 2);

  /* 공원: 연못 · 정자 · 놀이터 · 꽃밭 · 산책로 */
  C(root, 4.3, 4.3, 0.12, 0xd6d0c0, 18, 0.14, -22, 24); C(root, 3.8, 3.8, 0.14, 0x4fb4e6, 18, 0.2, -22, 24, { emissive: 0x2a8fc0, emissiveIntensity: 0.4 });
  const duck = (x, z) => { const d = new THREE.Group(); d.position.set(x, 0.3, z); root.add(d); B(d, 0.5, 0.35, 0.7, 0xfff3a0, 0, 0.1, 0); part(d, sg("duckh", () => new THREE.SphereGeometry(0.2, 6, 5)), sm("t", 0xfff3a0), 0, 0.42, 0.28); return d; };
  const ducks = [duck(17, -22), duck(19.5, -21), duck(18, -23.5)]; upd.push(t => ducks.forEach((d, i) => { d.position.x = 18 + Math.cos(t * 0.4 + i * 2) * (1.6 + i * 0.3); d.position.z = -22 + Math.sin(t * 0.4 + i * 2) * (1.4 + i * 0.3); d.rotation.y = -(t * 0.4 + i * 2); }));
  const gz = new THREE.Group(); gz.position.set(22, 0.1, -27); root.add(gz);
  for (let a = 0; a < 6; a++) C(gz, 0.12, 0.12, 3, 0xf5efe0, Math.cos(a * 1.047) * 2.2, 1.5, Math.sin(a * 1.047) * 2.2, 6);
  part(gz, sg("gzr", () => new THREE.ConeGeometry(3.2, 1.8, 6)), sm("t", 0x4a8f6a), 0, 3.9, 0); C(gz, 2.6, 2.6, 0.2, 0xcfc7b6, 0, 0.1, 0, 12); B(gz, 1.8, 0.14, 0.5, 0x9a6b3c, 0, 0.6, 0);
  const pg = new THREE.Group(); pg.position.set(13, 0.1, -27); root.add(pg);
  B(pg, 5.5, 0.12, 4.5, 0xf2dfa4, 0, 0.06, 0);
  B(pg, 1.1, 0.2, 3.4, 0xe53935, 1.3, 1.1, 0.3).rotation.x = -0.55; B(pg, 0.12, 2.4, 0.12, 0x607d8b, 1.3, 1.2, -1.5); B(pg, 0.8, 0.14, 0.8, 0xfdd835, 1.3, 2.4, -1.6);
  B(pg, 0.14, 3.2, 0.14, 0x607d8b, -2, 1.6, 0); B(pg, 0.14, 3.2, 0.14, 0x607d8b, -0.2, 1.6, 0); B(pg, 1.9, 0.14, 0.14, 0x607d8b, -1.1, 3.2, 0);
  const sw = [-1.5, -0.7].map(x => { const s = new THREE.Group(); s.position.set(x, 3.2, 0); pg.add(s); B(s, 0.05, 2.2, 0.05, 0x888888, 0, -1.1, 0); B(s, 0.6, 0.1, 0.4, 0x1e88e5, 0, -2.2, 0); return s; }); upd.push(t => sw.forEach((s, i) => { s.rotation.x = Math.sin(t * 1.6 + i) * 0.45; }));
  const seesaw = new THREE.Group(); seesaw.position.set(0.2, 0.7, 1.6); pg.add(seesaw); B(seesaw, 3, 0.14, 0.4, 0x43a047, 0, 0, 0); B(pg, 0.3, 0.7, 0.4, 0x777777, 0.2, 0.35, 1.6); upd.push(t => { seesaw.rotation.z = Math.sin(t * 1.2) * 0.22; });
  [[10, -17.5, 0xff6f91], [12.5, -17.5, 0xffd54f], [15, -17.5, 0xba68c8], [24, -17.5, 0xff8a65], [26, -17.5, 0x4fc3f7], [10, -25.5, 0xff6f91], [26, -22, 0xffd54f]].forEach(f => { B(root, 2, 0.35, 1.2, 0x8d6e63, f[0], 0.28, f[1]); for (let i = 0; i < 5; i++) C(root, 0.14, 0.14, 0.5, f[2], f[0] - 0.8 + i * 0.4, 0.7, f[1] + (i % 2) * 0.3 - 0.15, 6); });
  B(root, 14, 0.04, 1.2, 0xeadbb5, 18, 0.12, -17.7); B(root, 1.2, 0.04, 12, 0xeadbb5, 10.5, 0.12, -22.5); B(root, 1.2, 0.04, 12, 0xeadbb5, 26.5, 0.12, -22.5); B(root, 14, 0.04, 1.2, 0xeadbb5, 18, 0.12, -27.3);
  [[9.5, -20], [12, -29], [26, -29], [27, -19], [16, -16], [21, -16]].forEach(p => treeAt(p[0], p[1], 4.4));
  [[13, -18.5, 0], [24, -18.5, 0], [18, -26.2, Math.PI]].forEach(b => { const bn = new THREE.Group(); bn.position.set(b[0], 0.1, b[1]); bn.rotation.y = b[2]; root.add(bn); B(bn, 2.2, 0.15, 0.7, 0x9a6b3c, 0, 0.55, 0); B(bn, 2.2, 0.6, 0.12, 0x9a6b3c, 0, 0.95, -0.3); B(bn, 0.12, 0.55, 0.6, 0x555555, -0.9, 0.28, 0); B(bn, 0.12, 0.55, 0.6, 0x555555, 0.9, 0.28, 0); });
  const ps = Mo.nameSprite("🌳 공원", 6, 1.5); ps.position.set(18, 7, -23); root.add(ps);
  const ss = Mo.nameSprite("🏞 하천", 6, 1.5); ss.position.set(31, 5, 6); root.add(ss);
  const gate = new THREE.Group(); gate.position.set(0, 0.1, 41.5); root.add(gate);
  [-6.5, 6.5].forEach(x => B(gate, 1.4, 7, 1.4, 0xe3d6b8, x, 3.5, 0)); B(gate, 15, 1.6, 1.2, 0xc9a37a, 0, 7, 0); const gs = Mo.nameSprite("eReverse 광장마을", 11, 2.75); gs.position.set(0, 9.8, 0); gate.add(gs);

  /* 버스·자동차·마을 사람들 */
  const car = (x, z, rot, col) => { const c = new THREE.Group(); c.position.set(x, 0.1, z); c.rotation.y = rot; root.add(c); B(c, 2, 0.9, 4, col, 0, 0.75, 0); B(c, 1.8, 0.8, 2, 0xcdeefc, 0, 1.55, -0.2); [-1, 1].forEach(s => [-1.3, 1.3].forEach(zz => C(c, 0.4, 0.4, 0.3, 0x222222, s * 1.0, 0.4, zz, 10).rotation.z = Math.PI / 2)); return c; };
  car(-5.6, 24, 0, 0xe53935); car(5.6, 33, Math.PI, 0x1e88e5); car(-5.6, 36, 0, 0xfdd835); car(20, 5.4, Math.PI / 2, 0x43a047);
  const bus = new THREE.Group(); root.add(bus); B(bus, 2.6, 2.6, 8, 0xfbc02d, 0, 1.7, 0); B(bus, 2.65, 0.9, 7.4, 0x263238, 0, 2.1, 0); B(bus, 2.65, 0.3, 8.02, 0xe53935, 0, 1.0, 0);
  [-1, 1].forEach(s => [-2.6, 2.6].forEach(z => C(bus, 0.55, 0.55, 0.3, 0x222222, s * 1.25, 0.55, z, 12).rotation.z = Math.PI / 2));
  const bsp = Mo.nameSprite("🚌 마을버스", 4, 1); bsp.position.set(0, 4, 0); bus.add(bsp);
  upd.push(t => {                                   // 남쪽 입구에서 출발 → 정류장에서 잠깐 멈춤 → 북쪽 끝까지
    const T = 36, u = t % T; let d;
    if (u < 10) d = 23 * u / 10; else if (u < 14) d = 23; else if (u < 34) d = 23 + 47 * (u - 14) / 20; else d = 70;
    bus.visible = u < 34; bus.position.set(2.2, 0.1, 41 - d); bus.rotation.y = Math.PI;
  });
  const people = [], skin = [0xf5cfa0, 0xe0ac7c, 0xc68a5a, 0xf7d9b5], cloth = [0xe57373, 0x64b5f6, 0x81c784, 0xffd54f, 0xba68c8, 0xff8a65, 0x4db6ac, 0xf06292];
  const loops = [
    [[-6, -6], [6, -6], [6, 6], [-6, 6]], [[-5.5, 14], [-5.5, 38], [5.5, 38], [5.5, 14]], [[-10, 5.5], [-30, 5.5], [-30, -5.5], [-10, -5.5]], [[14, 5.5], [26, 5.5], [26, -5.5], [14, -5.5]],
    [[10, -17.5], [26, -17.5], [26, -27.3], [10, -27.3]], [[-35, 33], [-21, 33], [-21, 37], [-35, 37]], [[-5.5, -14], [-5.5, -29], [5.5, -29], [5.5, -14]]
  ];
  for (let i = 0; i < 16; i++) {
    const pg0 = new THREE.Group(); const h = 1.35 + (i % 3) * 0.12 - (i >= 12 ? 0.3 : 0);
    C(pg0, 0.26, 0.3, h * 0.6, cloth[i % 8], 0, h * 0.3 + 0.35, 0, 8); part(pg0, sg("hd", () => new THREE.SphereGeometry(0.24, 8, 6)), sm("t", skin[i % 4]), 0, h * 0.6 + 0.6, 0); C(pg0, 0.12, 0.12, 0.4, 0x37474f, 0, 0.2, 0, 6);
    root.add(pg0); people.push({ g: pg0, loop: loops[i % loops.length], off: i * 0.37 + (i % 2 ? 0.5 : 0), sp: 0.9 + (i % 5) * 0.18 });
  }
  upd.push(t => people.forEach(o => {
    const L = o.loop, segs = []; let tot = 0;
    for (let k = 0; k < L.length; k++) { const a = L[k], b = L[(k + 1) % L.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); segs.push(l); tot += l; }
    let s = (t * o.sp + o.off * 6) % tot, k = 0; while (s > segs[k]) { s -= segs[k]; k++; }
    const a = L[k], b = L[(k + 1) % L.length], f = s / segs[k];
    o.g.position.set(a[0] + (b[0] - a[0]) * f, 0.1 + Math.abs(Math.sin(t * 6 + o.off * 9)) * 0.06, a[1] + (b[1] - a[1]) * f); o.g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }));
  return { group: root, update(t) { upd.forEach(f => f(t)); } };
}
return { TX, TZ, TH, FLAT, HOME_KEEP, mod, inTown, deckAt, blocked, BUILDINGS, POIS, ROADS, ZONES, BRIDGES, streamX, W, build };
})();
