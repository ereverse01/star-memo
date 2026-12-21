/* eReverse 세계지도: 기존 ereverse 3D 세계(떠 있는 행성, 두 대륙)를 가져와 수업 대륙에 우리 반 시민의 집을 세운다.
   three.js r128(전역 THREE)과 OrbitControls가 먼저 로드되어 있어야 한다. */
(function () {
"use strict";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SEA = 0.2, R_WORLD = 15, TOP = 0.6;
const CONT = {
  work: { name: "업무 대륙", sub: "선생님의 일터", center: [-6.2, 0, 0.2] },
  class: { name: "수업 대륙", sub: "우리 반 시민이 사는 땅", center: [6.2, 0, 0.2] }
};
const WORK_SPOTS = [[-2.75, 0.75], [-1.4, 2.05], [0.05, 1.45], [2.75, 0.15]];
const COLS = 6, GX = 1.2, GZ = 1.2;

let host, renderer, scene, camera, controls, world, ro;
let built = false, running = false, raf = 0, onPick = null;
let HOUSE, TREE, ship, shipIre, updateShip = null, shipGoTo = null, pauseShift = null, bubble = null, pausedAt = 0;
const say = { text: "", until: 0 };
let citizens = [], sig = "", cityGroup = null, hover = null, tip, labelEls = {}, frameN = 0;
const updaters = [];
const contGroups = {};
const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, flatShading: true, roughness: 0.85, metalness: 0 }, o || {}));
function mesh(geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m; }

function build() {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  camera.position.set(0, 15, 30);
  scene.add(new THREE.HemisphereLight(0xeaf0ff, 0x4a3a6a, 0.85));
  const sun = new THREE.DirectionalLight(0xffe9cc, 1.0);
  sun.position.set(-12, 22, 14); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 70 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8fa8ff, 0.6); rim.position.set(14, 8, -16); scene.add(rim);
  (function () {
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 512;
    const x = cv.getContext("2d");
    const bg = x.createLinearGradient(0, 0, 0, 512); bg.addColorStop(0, "#070a1c"); bg.addColorStop(0.5, "#141a3c"); bg.addColorStop(1, "#0a0d22");
    x.fillStyle = bg; x.fillRect(0, 0, 1024, 512);
    const blobs = [[180, 200, 220, "rgba(120,80,200,0.35)"], [330, 260, 160, "rgba(232,131,58,0.18)"], [620, 180, 260, "rgba(60,110,220,0.32)"], [820, 300, 200, "rgba(200,80,160,0.22)"], [500, 330, 180, "rgba(42,157,143,0.2)"], [960, 160, 150, "rgba(120,80,200,0.25)"], [60, 330, 160, "rgba(60,110,220,0.25)"]];
    blobs.forEach(([cx, cy, r, c]) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, c); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 1024, 512); });
    for (let i = 0; i < 900; i++) { x.fillStyle = "rgba(255,255,255," + (Math.random() * 0.6) + ")"; x.fillRect(Math.random() * 1024, Math.random() * 512, 1, 1); }
    const tex = new THREE.CanvasTexture(cv);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 24), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
    scene.add(sky);
    [[1600, 1.0, 0xfbf1d0], [260, 2.4, 0xffffff], [60, 4.2, 0xffe7a8]].forEach(([n, size, col]) => {
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const r = 170 + Math.random() * 200, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
        pos[i * 3] = r * Math.sin(p) * Math.cos(t); pos[i * 3 + 1] = r * Math.cos(p); pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color: col, size, sizeAttenuation: true, transparent: true, opacity: 0.9, fog: false });
      scene.add(new THREE.Points(g, m));
      if (size > 4) updaters.push(t => { m.opacity = 0.6 + 0.4 * Math.sin(t * 1.7); });
    });
  })();
  scene.fog = new THREE.FogExp2(0x141a35, 0.0045);
  
  // ---------- noise ----------
  function hash(i, j) { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s / 0.97; }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  
  // ---------- floating world base ----------
  const world = new THREE.Group(); scene.add(world);
  const SEA = 0.2, R_WORLD = 15;
  // ocean with moving waves
  const oceanGeo = new THREE.RingGeometry(0.01, R_WORLD, 160, 48); oceanGeo.rotateX(-Math.PI / 2);
  const oPos = oceanGeo.attributes.position, oBase = Float32Array.from(oPos.array);
  const ocean = new THREE.Mesh(oceanGeo, new THREE.MeshStandardMaterial({ color: 0x2a5cb4, roughness: 0.6, metalness: 0.05, flatShading: true }));
  ocean.position.y = SEA; ocean.receiveShadow = true; world.add(ocean);
  updaters.push(t => { if (frameN % 2) return;
    for (let i = 0; i < oPos.count; i++) {
      const x = oBase[i * 3], z = oBase[i * 3 + 2];
      oPos.array[i * 3 + 1] = 0.06 * Math.sin(x * 0.9 + t * 1.3) + 0.05 * Math.sin(z * 1.2 - t * 1.1) + 0.03 * Math.sin((x + z) * 2.1 + t * 2.0);
    }
    oPos.needsUpdate = true; oceanGeo.computeVertexNormals();
  });
  // water rim + glowing edge
  const rimWall = new THREE.Mesh(new THREE.CylinderGeometry(R_WORLD, R_WORLD, 0.5, 160, 1, true), new THREE.MeshStandardMaterial({ color: 0x5f8fe0, emissive: 0x2d5fb0, emissiveIntensity: 0.5, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  rimWall.position.y = SEA - 0.2; world.add(rimWall);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R_WORLD, 0.08, 8, 200), new THREE.MeshBasicMaterial({ color: 0xbfe0ff }));
  lip.rotation.x = Math.PI / 2; lip.position.y = SEA + 0.03; world.add(lip);
  // rocky underside
  (function () {
    const g = new THREE.ConeGeometry(R_WORLD + 0.1, 15, 96, 30, true); g.rotateX(Math.PI); g.translate(0, -7.5 + SEA - 0.4, 0);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c1 = new THREE.Color(0x7a5a3c), c2 = new THREE.Color(0x4a3a5e), c3 = new THREE.Color(0x1d1830), tmpc = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, z), a = Math.atan2(z, x);
      if (y < SEA - 0.6) {
        const n = fbm(a * 3 + 10, y * 0.35 + 5); const k = 1 + (n - 0.5) * 0.45 + 0.12 * Math.sin(a * 7 + y);
        x *= k; z *= k; y += (vnoise(a * 9, y * 0.8) - 0.5) * 0.9;
        p.setXYZ(i, x, y, z);
      }
      const depth = Math.min(1, Math.max(0, (SEA - y) / 14));
      if (depth < 0.15) tmpc.copy(c1); else if (depth < 0.55) tmpc.copy(c1).lerp(c2, (depth - 0.15) / 0.4); else tmpc.copy(c2).lerp(c3, (depth - 0.55) / 0.45);
      const v = 0.85 + 0.3 * hash(i, 7); col[i * 3] = tmpc.r * v; col[i * 3 + 1] = tmpc.g * v; col[i * 3 + 2] = tmpc.b * v;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const under = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
    under.castShadow = true; world.add(under);
    // crystals glowing in the rock
    const crysM = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x5fb8ff, emissiveIntensity: 1.4, flatShading: true });
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2 + hash(i, 3), d = 2 + hash(i, 4) * 9, y = -1.5 - d * 0.9;
      const rr = (R_WORLD + 0.1) * (1 - (SEA - 0.4 - y) / 15) * 0.97;
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.25 + hash(i, 5) * 0.35, 0), crysM);
      c.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr); c.scale.y = 1.8; c.rotation.z = (hash(i, 6) - 0.5); world.add(c);
    }
    // hanging rocks
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + 0.3, r = 4 + hash(i, 9) * 5;
      const h = 3 + hash(i, 8) * 4;
      const s = new THREE.Mesh(new THREE.ConeGeometry(1.1 + hash(i, 2), h, 7), new THREE.MeshStandardMaterial({ color: 0x2c2340, flatShading: true }));
      s.rotation.x = Math.PI; s.position.set(Math.cos(a) * r, -14 - h / 2 + 1.5 + r * 0.4, Math.sin(a) * r); world.add(s);
    }
  })();
  
  // waterfalls pouring off the rim
  (function () {
    const spots = [0.35, 1.7, 2.75, 4.1, 5.3];
    const per = 260, n = spots.length * per, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
    function spawn(i) {
      const a = spots[Math.floor(i / per)] + (Math.random() - 0.5) * 0.06;
      const r = R_WORLD + 0.05;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = SEA + Math.random() * 0.1; pos[i * 3 + 2] = Math.sin(a) * r;
      const out = 0.6 + Math.random() * 0.5; vel[i * 3] = Math.cos(a) * out; vel[i * 3 + 1] = -Math.random() * 0.3; vel[i * 3 + 2] = Math.sin(a) * out;
      life[i] = 0;
    }
    for (let i = 0; i < n; i++) { spawn(i); const k = Math.random() * 3; pos[i * 3] += vel[i * 3] * k; pos[i * 3 + 2] += vel[i * 3 + 2] * k; pos[i * 3 + 1] -= 4.9 * k * k * 0.25; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0x9cc6ff, size: 0.16, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
    world.add(new THREE.Points(g, m));
    let last = 0;
    updaters.push(t => {
      const dt = Math.min(0.05, t - last); last = t;
      for (let i = 0; i < n; i++) {
        vel[i * 3 + 1] -= 9.8 * dt * 0.35;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < -16) spawn(i);
      }
      g.attributes.position.needsUpdate = true;
    });
  })();
  
  // floating islets orbiting the world
  const islets = [];
  (function () {
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const s = 0.6 + hash(i, 11) * 1.1;
      const rock = new THREE.Mesh(new THREE.ConeGeometry(1.2 * s, 2.2 * s, 7), new THREE.MeshStandardMaterial({ color: 0x5b4a73, flatShading: true }));
      rock.rotation.x = Math.PI; rock.position.y = -1.1 * s; rock.castShadow = true; g.add(rock);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.2 * s, 1.15 * s, 0.25 * s, 7), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x6fbf73 : 0x8fcf6a, flatShading: true }));
      cap.position.y = 0.05; cap.castShadow = true; g.add(cap);
      if (i % 3 === 0) { const tr = new THREE.Mesh(new THREE.ConeGeometry(0.35 * s, 0.9 * s, 6), new THREE.MeshStandardMaterial({ color: 0x3e8e5e, flatShading: true })); tr.position.y = 0.6 * s; g.add(tr); }
      if (i % 3 === 1) { const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.3 * s, 0), new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb43a, emissiveIntensity: 1.3, flatShading: true })); cr.position.y = 0.6 * s; g.add(cr); }
      scene.add(g);
      islets.push({ g, r: 19 + hash(i, 12) * 7, a: i / 9 * Math.PI * 2, y: -3 + hash(i, 13) * 8, sp: 0.02 + hash(i, 14) * 0.03, ph: i });
    }
    updaters.push(t => islets.forEach(o => { const a = o.a + t * o.sp; o.g.position.set(Math.cos(a) * o.r, o.y + Math.sin(t * 0.6 + o.ph) * 0.4, Math.sin(a) * o.r); o.g.rotation.y = t * 0.1 + o.ph; }));
  })();
  
  // golden orbit ring with dust
  (function () {
    const ringG = new THREE.Group(); ringG.rotation.set(0.32, 0, -0.12); ringG.position.y = -1.5; scene.add(ringG);
    const band = new THREE.Mesh(new THREE.TorusGeometry(27, 0.07, 6, 300), new THREE.MeshBasicMaterial({ color: 0xffd36a }));
    band.rotation.x = Math.PI / 2; ringG.add(band);
    const n = 2600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 4.5; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - 0.5) * 0.6; pos[i * 3 + 2] = Math.sin(a) * r; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe0a0, size: 0.18, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    ringG.add(dust);
    updaters.push(t => { dust.rotation.y = t * 0.03; });
  })();
  
  // sea of clouds far below
  (function () {
    const cm = new THREE.MeshStandardMaterial({ color: 0x8f97c8, transparent: true, opacity: 0.3, flatShading: true, roughness: 1 });
    for (let i = 0; i < 70; i++) {
      const a = hash(i, 21) * Math.PI * 2, r = 8 + hash(i, 22) * 45;
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(2 + hash(i, 23) * 3.5, 0), cm);
      c.position.set(Math.cos(a) * r, -32 - hash(i, 24) * 6, Math.sin(a) * r); c.scale.y = 0.45; scene.add(c);
    }
  })();
  

  /* ---------- 대륙 ---------- */
  const VILLAGE = []; for (let x = -3.6; x <= 3.61; x += 1.2) for (let z = -3.6; z <= 3.61; z += 1.2) VILLAGE.push([x, z]);
  function blobR(t, seed) { return 4.6 * (1 + 0.1 * Math.sin(3 * t + seed) + 0.06 * Math.sin(5 * t + seed * 2) + 0.035 * Math.sin(8 * t + seed * 3)); }
  function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; let k = l ? ((px - ax) * dx + (pz - az) * dz) / l : 0; k = Math.max(0, Math.min(1, k)); return Math.hypot(px - ax - k * dx, pz - az - k * dz); }
  function makeHeight(id) {
    const seed = id === "work" ? 0.7 : 2.4, sx = 1.12, sz = 0.92, off = id === "work" ? 3.1 : 17.3;
    const pts = id === "work" ? WORK_SPOTS : VILLAGE;
    const segs = []; if (id === "work") for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]);
    return function (x, z) {
      const u = x / sx, v = -z / sz, d = Math.hypot(u, v), t = Math.atan2(v, u);
      const edge = blobR(t, seed) - d;
      if (edge < 0) return SEA - 0.25 + edge * 0.6;
      let y = SEA - 0.25 + (TOP - SEA + 0.25) * smooth(0, 0.8, edge);
      let near = 99; pts.forEach(p => near = Math.min(near, Math.hypot(x - p[0], z - p[1])));
      segs.forEach(([a, b]) => near = Math.min(near, segDist(x, z, a[0], a[1], b[0], b[1]) + 0.6));
      const away = smooth(1.55, 2.4, near) * smooth(0.4, 1.4, edge);
      const n = fbm(x * 0.42 + off, z * 0.42 + off);
      const ridge = 1 - Math.abs(fbm(x * 0.7 + off * 2, z * 0.7) * 2 - 1);
      y += away * (Math.max(0, n - 0.4) * 13 + ridge * 0.6);
      y += 0.05 * (vnoise(x * 3, z * 3) - 0.5);
      return y;
    };
  }
  function tree(x, z, s, col) {
    const t = new THREE.Group(); t.position.set(x, TOP, z); t.scale.setScalar(s || 1);
    t.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 5), M(0x7a4b2a), 0, 0.15, 0));
    t.add(mesh(new THREE.ConeGeometry(0.32, 0.75, 6), M(col || 0x3e8e5e), 0, 0.6, 0));
    return t;
  }
  function house(x, z, roofCol, s, rot) {
    const h = new THREE.Group(); h.position.set(x, TOP, z); h.scale.setScalar(s || 1); h.rotation.y = rot || 0;
    h.add(mesh(new THREE.BoxGeometry(0.62, 0.5, 0.6), M(0xfbf6ec), 0, 0.25, 0));
    const roof = mesh(new THREE.ConeGeometry(0.55, 0.42, 4), M(roofCol), 0, 0.71, 0); roof.rotation.y = Math.PI / 4; h.add(roof);
    h.add(mesh(new THREE.BoxGeometry(0.14, 0.24, 0.02), M(0x7a4b2a), 0, 0.12, 0.31));
    return h;
  }
  function continent(id) {
    const g = new THREE.Group(); g.position.set(...CONT[id].center); world.add(g); contGroups[id] = g;
    const h = makeHeight(id);
    const geo = new THREE.PlaneGeometry(14, 12, 150, 128); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    const grass = new THREE.Color(id === "work" ? 0x9cbf55 : 0x5cc08e), grass2 = new THREE.Color(id === "work" ? 0xc9b25a : 0x3e9e78);
    const sand = new THREE.Color(0xf0d9a4), rock = new THREE.Color(0x8b7f9c), snow = new THREE.Color(0xf6f4ff), soil = new THREE.Color(id === "work" ? 0xd98a4a : 0x2a9d8f);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = h(x, z); p.setY(i, y);
      if (y < SEA + 0.12) c.copy(y < SEA - 0.1 ? soil : sand);
      else if (y < TOP + 0.6) c.copy(grass).lerp(grass2, vnoise(x * 1.3, z * 1.3) * 0.7);
      else if (y < 2.6) c.copy(grass2).lerp(rock, smooth(TOP + 0.6, 1.8, y));
      else c.copy(rock).lerp(snow, smooth(2.6, 3.3, y));
      const v = 0.92 + 0.12 * hash(i, 1); col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
    land.receiveShadow = true; land.castShadow = true; g.add(land);
    const trunkG = new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5); trunkG.translate(0, 0.15, 0);
    const crownG = new THREE.ConeGeometry(0.28, 0.75, 6); crownG.translate(0, 0.62, 0);
    const N = 170, trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x6b4426, flatShading: true }), N);
    const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }), N);
    trunks.castShadow = crowns.castShadow = true;
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    const tc = [new THREE.Color(0x2f7d4f), new THREE.Color(0x3f9a5c), new THREE.Color(0x5aae5f), new THREE.Color(id === "work" ? 0x8a9a3a : 0x2a8a7a)];
    let k = 0, tries = 0;
    while (k < N && tries < 6000) {
      tries++;
      const x = (Math.random() - 0.5) * 12, z = (Math.random() - 0.5) * 10, y = h(x, z);
      if (y < SEA + 0.15 || y > 2.3) continue;
      if (id === "class" && Math.abs(x) < 4.2 && Math.abs(z) < 3.7) continue;
      if (id === "work" && WORK_SPOTS.some(pl => Math.hypot(x - pl[0], z - pl[1]) < 1.2)) continue;
      if (y < TOP + 0.15 && vnoise(x * 0.8 + 4, z * 0.8) < 0.72) continue;
      const s = 0.7 + Math.random() * 0.7;
      ps.set(x, y - 0.02, z); sc.set(s, s * (0.9 + Math.random() * 0.4), s); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6);
      mtx.compose(ps, q, sc); trunks.setMatrixAt(k, mtx); crowns.setMatrixAt(k, mtx); crowns.setColorAt(k, tc[Math.floor(Math.random() * 4)]); k++;
    }
    trunks.count = crowns.count = k; g.add(trunks, crowns);
    return g;
  }
  continent("work");
  continent("class");
  const roofs = [0xe8833a, 0xd95d7a, 0x2a9d8f, 0x5b6bc4, 0xc9654a];
  WORK_SPOTS.forEach((s, i) => { contGroups.work.add(house(s[0], s[1], roofs[i % 5], 1.5, i)); });
  contGroups.work.add(tree(-0.6, 0.2, 1.2), tree(1.4, 1.2, 1), tree(-3.8, 1.8, 1.1));


  /* ---------- 화려한 장식: 무지개, 열기구, 반딧불, 꼬마전구 ---------- */
  (function () {
    const cx = CONT.class.center[0], cz = CONT.class.center[2];
    [0xff5a5a, 0xff9b3d, 0xffd93d, 0x5ad17a, 0x4fa8ff, 0x9a6bff].forEach((c, i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(5.6 - i * 0.24, 0.12, 6, 64, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, fog: false }));
      r.position.set(cx, -0.6, cz - 5.6); scene.add(r);
    });
    const bal = [];
    [[3.2, 3.6, -2.4, 0xff5a7a], [9.4, 4.2, 2.6, 0xffc93d], [7.6, 3.4, -3.8, 0x4fc3f7], [-9.4, 3.8, 3.0, 0x7be07b], [-4, 4.4, -3.4, 0xb58cff]].forEach(([x, y, z, c], i) => {
      const b = new THREE.Group();
      b.add(mesh(new THREE.SphereGeometry(0.46, 14, 10), M(c, { emissive: c, emissiveIntensity: 0.15 }), 0, 0.5, 0));
      b.add(mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), M(0x8a5a2b), 0, -0.34, 0));
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); stripe.rotation.x = Math.PI / 2; stripe.position.y = 0.5; b.add(stripe);
      b.position.set(x, y, z); b.scale.setScalar(1.1); scene.add(b); bal.push([b, x, y, z, i]);
    });
    updaters.push(t => bal.forEach(([b, x, y, z, i]) => { b.position.y = y + Math.sin(t * 0.7 + i * 1.7) * 0.3; b.position.x = x + Math.sin(t * 0.2 + i) * 0.8; b.rotation.y = t * 0.2 + i; }));
    const NF = 90, fp = new Float32Array(NF * 3), fb = [];
    for (let i = 0; i < NF; i++) { fb.push([cx + (Math.random() - 0.5) * 9, TOP + 0.3 + Math.random() * 1.3, cz + (Math.random() - 0.5) * 8, Math.random() * 6]); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(fp, 3));
    const fm = new THREE.PointsMaterial({ color: 0xfff3a0, size: 0.1, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    scene.add(new THREE.Points(fg, fm));
    updaters.push(t => { fb.forEach((f, i) => { fp[i * 3] = f[0] + Math.sin(t * 0.5 + f[3]) * 0.4; fp[i * 3 + 1] = f[1] + Math.sin(t * 0.9 + f[3] * 2) * 0.2; fp[i * 3 + 2] = f[2] + Math.cos(t * 0.4 + f[3]) * 0.4; }); fg.attributes.position.needsUpdate = true; fm.opacity = 0.65 + 0.3 * Math.sin(t * 2.2); });
    const bulbs = [], bc = [0xff5a7a, 0xffd93d, 0x5ad17a, 0x4fc3f7, 0xb58cff], bp = [], cols = [];
    const ring = (hx, hz, y) => { const P = 56; for (let i = 0; i < P; i++) { const t = i / P * 4; const e = Math.floor(t), f = t - e; let px, pz; if (e === 0) { px = -hx + f * 2 * hx; pz = -hz; } else if (e === 1) { px = hx; pz = -hz + f * 2 * hz; } else if (e === 2) { px = hx - f * 2 * hx; pz = hz; } else { px = -hx; pz = hz - f * 2 * hz; } bp.push(cx + px, y + Math.sin(i * 1.3) * 0.04, cz + pz); const c = new THREE.Color(bc[i % 5]); cols.push(c.r, c.g, c.b); } };
    ring(4.3, 3.9, TOP + 0.2);
    const bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    const bm = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    scene.add(new THREE.Points(bg, bm)); updaters.push(t => { bm.size = 0.14 + 0.05 * Math.sin(t * 3); });
  })();

  /* 구름과 달 */
  const clouds = [];
  [[-9, 4.5, -6], [8, 5.2, -7], [0, 6, 6], [-3, 5, -10]].forEach(([x, y, z], i) => {
    const c = new THREE.Group(); const cm = M(0xffffff, { transparent: true, opacity: 0.9 });
    [[0, 0, 0, 0.7], [0.7, -0.1, 0.1, 0.5], [-0.7, -0.1, 0, 0.55], [0.2, 0.3, 0, 0.5]].forEach(([a, b, d, r]) => { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), cm); s.position.set(a, b, d); c.add(s); });
    c.position.set(x, y, z); scene.add(c); clouds.push([c, x, i]);
  });
  updaters.push(t => clouds.forEach(([c, x, i]) => { c.position.x = x + Math.sin(t * 0.08 + i) * 2.5; }));
  const moon = mesh(new THREE.IcosahedronGeometry(1.4, 1), M(0xd9ddf0, { emissive: 0x555a78, emissiveIntensity: 0.4 }), 18, 12, -22); moon.castShadow = false; scene.add(moon);
  updaters.push(t => { moon.rotation.y = t * 0.05; });

  /* 시민의 집을 세울 때 쓰는 땅 높이 */
  HOUSE = house; TREE = tree;
  function smoothen(root) {
    root.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry, q = g.parameters || {}; let n = null;
      if (g.type === "SphereGeometry") n = new THREE.SphereGeometry(q.radius, Math.max(q.widthSegments, 40), Math.max(q.heightSegments, 28), q.phiStart, q.phiLength, q.thetaStart, q.thetaLength);
      else if (g.type === "CylinderGeometry") n = new THREE.CylinderGeometry(q.radiusTop, q.radiusBottom, q.height, Math.max(q.radialSegments, 32), q.heightSegments, q.openEnded, q.thetaStart, q.thetaLength);
      else if (g.type === "ConeGeometry") n = new THREE.ConeGeometry(q.radius, q.height, Math.max(q.radialSegments, 32), q.heightSegments, q.openEnded, q.thetaStart, q.thetaLength);
      else if (g.type === "TorusGeometry") n = new THREE.TorusGeometry(q.radius, q.tube, Math.max(q.radialSegments, 16), Math.max(q.tubularSegments, 64), q.arc);
      else if (g.type === "CircleGeometry") n = new THREE.CircleGeometry(q.radius, Math.max(q.segments, 64), q.thetaStart, q.thetaLength);
      if (n) o.geometry = n;
      if (o.material && o.material.flatShading) { o.material = o.material.clone(); o.material.flatShading = false; o.material.needsUpdate = true; }
    });
  }
  function makeIre() {
    const fig = new THREE.Group();
    const skin = M(0xf6d2b8), hair = M(0x3b2618), dress = M(0xe87a6a), top = M(0xf59ac0), shoe = M(0x1e2440);
    const jeans = M(0x3f6aa8), seam = M(0x2c4d80);
    const legL = new THREE.Group(), legR = new THREE.Group(); legL.position.set(-0.055, 0.56, 0); legR.position.set(0.055, 0.56, 0); fig.add(legL, legR);
    [legL, legR].forEach(l => { l.add(mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.5, 8), jeans, 0, -0.25, 0)); l.add(mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.03, 8), seam, 0, -0.47, 0)); l.add(mesh(new THREE.BoxGeometry(0.08, 0.05, 0.13), shoe, 0, -0.52, 0.025)); });
    fig.add(mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.13, 10), jeans, 0, 0.6, 0));
    fig.add(mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.025, 10), M(0x6b4a2a), 0, 0.665, 0));
    fig.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.24, 10), top, 0, 0.8, 0));
    const armL = new THREE.Group(), armR = new THREE.Group(); armL.position.set(-0.13, 0.9, 0); armR.position.set(0.13, 0.9, 0); fig.add(armL, armR);
    [armL, armR].forEach((a, i) => { a.add(mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.3, 6), top, 0, -0.15, 0)); a.add(mesh(new THREE.SphereGeometry(0.035, 6, 5), skin, 0, -0.31, 0)); a.rotation.z = i ? -0.15 : 0.15; });
    fig.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.06, 6), skin, 0, 0.95, 0));
    fig.add(mesh(new THREE.SphereGeometry(0.14, 14, 10), skin, 0, 1.08, 0));
    const hr = mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.3), hair, 0, 1.1, -0.015); fig.add(hr);
    fig.add(mesh(new THREE.SphereGeometry(0.155, 14, 10, Math.PI, Math.PI, 0, Math.PI * 0.62), hair, 0, 1.1, -0.015));
    fig.add(mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.17, 14, 1, true, Math.PI / 2, Math.PI), hair, 0, 1.03, -0.03));
    [-1, 1].forEach(sd => { const lock = mesh(new THREE.BoxGeometry(0.05, 0.26, 0.12), hair, sd * 0.14, 0.98, -0.02); lock.rotation.z = sd * 0.08; fig.add(lock); });
    fig.add(mesh(new THREE.BoxGeometry(0.3, 0.24, 0.05), hair, 0, 1.0, -0.15));
    const bang = mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), hair, 0, 1.17, 0.1); bang.rotation.x = -0.4; fig.add(bang);
    fig.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), hair, 0, 1.12, -0.16)); // bun
    [-0.05, 0.05].forEach(x => fig.add(mesh(new THREE.SphereGeometry(0.016, 6, 5), M(0x1e2440), x, 1.09, 0.13)));
    [-0.08, 0.08].forEach(x => fig.add(mesh(new THREE.SphereGeometry(0.022, 6, 5), M(0xf4a0a0), x, 1.05, 0.115)));
    // backpack: a round white tabby-cat face with a red bow tie (original design)
    const pack = new THREE.Group(); pack.position.set(0, 0.78, -0.17); fig.add(pack);
    const white = M(0xfdfcf8), black = M(0x1e2440), red = M(0xe03a3e);
    pack.add(mesh(new THREE.BoxGeometry(0.3, 0.32, 0.12), M(0xf3efe6), 0, -0.02, 0.02));
    const face = mesh(new THREE.SphereGeometry(0.19, 16, 12), white, 0, 0.02, -0.06); face.scale.set(1.12, 0.92, 0.6); pack.add(face);
    [-1, 1].forEach(s => { const ear = mesh(new THREE.ConeGeometry(0.065, 0.11, 8), white, s * 0.12, 0.2, -0.06); ear.rotation.z = -s * 0.35; pack.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.035, 0.06, 8), M(0xf7b8c4), s * 0.12, 0.2, -0.085); inner.rotation.z = -s * 0.35; pack.add(inner); });
    [-0.07, 0.07].forEach(x => { const e = mesh(new THREE.SphereGeometry(0.022, 8, 6), black, x, 0.03, -0.17); e.scale.set(1, 1.3, 0.6); pack.add(e); });
    pack.add(mesh(new THREE.SphereGeometry(0.018, 8, 6), M(0xf28aa0), 0, -0.01, -0.175));
    const mouth = mesh(new THREE.TorusGeometry(0.025, 0.006, 4, 10, Math.PI), black, 0, -0.03, -0.17); mouth.rotation.z = Math.PI; pack.add(mouth);
    [-1, 1].forEach(s => [-0.025, 0.01].forEach(y => { const w = mesh(new THREE.BoxGeometry(0.09, 0.006, 0.006), black, s * 0.17, y, -0.14); w.rotation.z = s * y * 6; pack.add(w); }));
    // tabby stripes on the forehead and a bow tie under the chin (original design)
    [-0.04, 0, 0.04].forEach((x, i) => { const st = mesh(new THREE.BoxGeometry(0.018, 0.06 - (i % 2) * 0.015, 0.01), M(0x9aa0b4), x, 0.14, -0.155); st.rotation.x = -0.5; pack.add(st); });
    const bow = new THREE.Group(); bow.position.set(0, -0.15, -0.12); pack.add(bow);
    [-1, 1].forEach(s => { const lobe = mesh(new THREE.ConeGeometry(0.06, 0.1, 8), red, s * 0.055, 0, 0); lobe.rotation.z = s * Math.PI / 2; bow.add(lobe); });
    bow.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), red, 0, 0, 0));
    // straps
    [-0.09, 0.09].forEach(x => fig.add(mesh(new THREE.BoxGeometry(0.035, 0.3, 0.02), M(0xe03a3e), x, 0.84, 0.1)));
    smoothen(fig);
    return { fig, legL, legR, armL, armR, pack };
  }
  

  /* ---------- 이레의 우주선 ---------- */
  const SHIP_S = 2.4;
  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  ship = new THREE.Group(); scene.add(ship);
  shipIre = makeIre();
  const shipLights = [];
  (function () {
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.6, 36, 18), M(0xd9d3f7, { metalness: 0.55, roughness: 0.25 })); hull.scale.set(1, 0.26, 1); ship.add(hull);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 12), M(0x8b7fd6, { metalness: 0.5, roughness: 0.3 })); belly.scale.set(1, 0.35, 1); belly.position.y = -0.08; ship.add(belly);
    const rimM = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.045, 10, 48), M(0xf28aa0, { emissive: 0xf28aa0, emissiveIntensity: 0.7, metalness: 0.3 })); rimM.rotation.x = Math.PI / 2; ship.add(rimM);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const l = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x5ff0d8 : 0xf6c945, emissive: i % 2 ? 0x5ff0d8 : 0xf6c945, emissiveIntensity: 1.5 })); l.position.set(Math.cos(a) * 0.6, 0.03, Math.sin(a) * 0.6); ship.add(l); shipLights.push(l); }
    const jet = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0x5ff0d8, transparent: true, opacity: 0.85, side: THREE.DoubleSide })); jet.rotation.x = Math.PI / 2; jet.position.y = -0.2; ship.add(jet);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x5ff0d8, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = -0.45; ship.add(beam);
    const fig = shipIre.fig; fig.scale.setScalar(0.6); fig.position.y = 0.06; ship.add(fig);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.58, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false })); dome.position.y = 0.05; ship.add(dome);
    smoothen(ship);
    ship.traverse(o => { o.castShadow = false; o.receiveShadow = false; });
    ship.scale.setScalar(SHIP_S);
  })();
  ship.position.set(2.5, 3.2, 3.5);

  /* 자동 운항: 대륙과 시민 집을 차례로 돌아다니며 인사한다 */
  let leg = null, dwellUntil = 0, curKey = "class", queue = [];
  const shipSayNow = (text, ms) => { say.text = text; say.until = performance.now() + ms; };
  function slotPos(i, n) {
    const rows = Math.max(1, Math.ceil(n / COLS));
    return [(i % COLS - (COLS - 1) / 2) * GX, (Math.floor(i / COLS) - (rows - 1) / 2) * GZ];
  }
  function targets() {
    const list = [
      { key: "work", pos: new THREE.Vector3(-6.2, 2.8, 0.2), text: "여기는 업무 대륙이에요!" },
      { key: "class", pos: new THREE.Vector3(6.2, 2.8, 0.2), text: "여기는 수업 대륙이에요. 우리 반 시민이 살아요!" }
    ];
    citizens.forEach((c, i) => {
      if (!c.opened) return;
      const [x, z] = slotPos(i, citizens.length);
      list.push({ key: "c" + c.no, pos: new THREE.Vector3(6.2 + x, TOP + 1.9, 0.2 + z), text: c.nick + "의 마을이에요!" });
    });
    return list;
  }
  function launch(t) {
    const now = performance.now(), from = ship.position.clone();
    const mid = from.clone().lerp(t.pos, 0.5); mid.y += 1.8 + from.distanceTo(t.pos) * 0.12;
    leg = { from, mid, to: t.pos.clone(), t0: now, ms: 2600 + from.distanceTo(t.pos) * 330, t };
    curKey = t.key; say.until = 0;
  }
  shipGoTo = function (key) { const t = targets().find(x => x.key === key); if (t) { queue = [t]; dwellUntil = 0; if (leg) leg = null; launch(queue.shift()); } };
  function nextTarget() {
    if (queue.length) return queue.shift();
    const all = targets().filter(t => t.key !== curKey);
    if (!all.length) return null;
    const cit = all.filter(t => t.key[0] === "c" && t.key !== "class");
    const r = Math.random();
    if (cit.length && r < 0.6) return cit[Math.floor(Math.random() * cit.length)];
    const cont = all.filter(t => t.key === "work" || t.key === "class");
    return (cont.length ? cont : all)[Math.floor(Math.random() * (cont.length ? cont.length : all.length))];
  }
  const bez = (a, m, b, e) => { const u = 1 - e; return new THREE.Vector3(u * u * a.x + 2 * u * e * m.x + e * e * b.x, u * u * a.y + 2 * u * e * m.y + e * e * b.y, u * u * a.z + 2 * u * e * m.z + e * e * b.z); };
  const qLevel = new THREE.Quaternion(), eul = new THREE.Euler(), vtmp = new THREE.Vector3();
  updateShip = function (t, now) {
    if (leg) {
      const k = Math.min(1, (now - leg.t0) / leg.ms), e = ease(k);
      const pos = bez(leg.from, leg.mid, leg.to, e), ahead = bez(leg.from, leg.mid, leg.to, Math.min(1, e + 0.03));
      ship.position.copy(pos);
      if (ahead.distanceToSquared(pos) > 1e-6) ship.lookAt(ahead);
      ship.rotateZ(0.25 * Math.sin(Math.PI * k));
      if (k >= 1) { shipSayNow(leg.t.text, 4200); dwellUntil = now + 4600; leg = null; }
    } else {
      ship.position.y += 0.0035 * Math.sin(t * 2.2);
      eul.set(0.05, Math.atan2(camera.position.x - ship.position.x, camera.position.z - ship.position.z), 0);
      qLevel.setFromEuler(eul); ship.quaternion.slerp(qLevel, 0.06);
      if (!reduce && now > dwellUntil) { const n = nextTarget(); if (n) launch(n); }
    }
    shipLights.forEach((l, i) => { l.material.emissiveIntensity = 0.6 + 1.4 * (0.5 + 0.5 * Math.sin(t * 5 - i * 0.8)); });
    const talking = !leg && now < say.until;
    shipIre.armR.rotation.z += ((talking ? 2.5 + 0.35 * Math.sin(t * 7) : -0.15) - shipIre.armR.rotation.z) * 0.2;
    shipIre.legL.rotation.x = shipIre.legR.rotation.x = 0; shipIre.fig.position.y = 0.06 + 0.01 * Math.sin(t * 3);
    if (bubble) {
      if (bubble.textContent !== say.text && say.text) bubble.textContent = say.text;
      bubble.classList.toggle("on", talking);
      vtmp.copy(ship.position); vtmp.y += 1.1; vtmp.project(camera);
      bubble.style.left = ((vtmp.x + 1) / 2 * host.clientWidth) + "px"; bubble.style.top = ((1 - vtmp.y) / 2 * host.clientHeight) + "px";
    }
  };
  pauseShift = function (d) { if (leg) leg.t0 += d; dwellUntil += d; say.until += d; };
  say.text = "안녕! 나는 이레야. 우주선으로 도시를 돌아보는 중이야."; say.until = performance.now() + 5000; dwellUntil = performance.now() + 5200;

}

/* ---------- 시민 집 ---------- */
function h32(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const SHARED = new Set();
function disposeGroup(g) { g.traverse(o => { if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (SHARED.has(m)) return; if (m.map) m.map.dispose(); m.dispose(); }); }); }

/* ---------- 땅 위 건물 모델 (칸 하나 = 1 단위) ---------- */
const T = 0.125, TY = 2.1;
const GC = {}, MC = {};
function sg(key, make) { if (!GC[key]) { GC[key] = make(); SHARED.add(GC[key]); } return GC[key]; }
function sm(key, col, o) { const k = key + col; if (!MC[k]) { MC[k] = M(col, o); SHARED.add(MC[k]); } return MC[k]; }
function part(g, geo, mat, x, y, z, ry) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; g.add(m); return m; }
const WALLS = [0xfbf6ec, 0xffe3c2, 0xffd6dd, 0xd9ecff, 0xe3f5d2, 0xfff0a8];
const ROOFS = [0xe8833a, 0xd95d7a, 0x2a9d8f, 0x5b6bc4, 0xc9654a, 0xf6c945, 0x8e6bd1];
const glow = (c) => sm("glow", c, { emissive: c, emissiveIntensity: 0.9 });
let towerBlink = null;
function tileModel(type, v) {
  const g = new THREE.Group(), box = (w, h, d) => sg("b" + w + h + d, () => new THREE.BoxGeometry(w, h, d));
  const roof4 = (r, h) => sg("r" + r + h, () => new THREE.ConeGeometry(r, h, 4));
  if (type === "road") {
    part(g, box(1, 0.08, 1), sm("road", 0x7f8991), 0, 0.04, 0);
    part(g, box(0.1, 0.02, 0.4), sm("dash", 0xf4f7fa), 0, 0.09, 0);
  } else if (type === "garden") {
    part(g, sg("trk", () => new THREE.CylinderGeometry(0.07, 0.09, 0.4, 5)), sm("trk", 0x7a4b2a), 0, 0.2, 0);
    const bl = v % 3 === 0 ? 0xff9ec4 : v % 3 === 1 ? 0x49b86e : 0xffc94d;
    part(g, sg("crn", () => new THREE.IcosahedronGeometry(0.34, 0)), sm("crn", bl), 0, 0.58, 0);
    part(g, sg("crn2", () => new THREE.IcosahedronGeometry(0.2, 0)), sm("crn2", 0x3aa35f), 0.2, 0.4, 0.1);
  } else if (type === "cabin") {
    part(g, box(0.8, 0.5, 0.7), sm("cab", 0xc98b4e), 0, 0.25, 0);
    part(g, roof4(0.65, 0.42), sm("cabr", 0x7d4b2a), 0, 0.71, 0, Math.PI / 4);
    part(g, box(0.16, 0.26, 0.04), sm("door", 0x4b2e1a), 0, 0.13, 0.36);
    part(g, box(0.1, 0.4, 0.1), sm("chim", 0x8c8c8c), 0.25, 0.75, 0);
  } else if (type === "house") {
    part(g, box(0.8, 0.6, 0.7), sm("wall", WALLS[v % WALLS.length]), 0, 0.3, 0);
    part(g, roof4(0.7, 0.5), sm("roof", ROOFS[v % ROOFS.length]), 0, 0.85, 0, Math.PI / 4);
    part(g, box(0.16, 0.3, 0.04), sm("door", 0x7a4b2a), 0, 0.15, 0.36);
    part(g, box(0.16, 0.16, 0.04), glow(0xffe08a), -0.25, 0.38, 0.36);
    part(g, box(0.16, 0.16, 0.04), glow(0xffe08a), 0.25, 0.38, 0.36);
  } else if (type === "shop") {
    part(g, box(0.95, 0.62, 0.8), sm("shop", 0xf1e3bd), 0, 0.31, 0);
    const aw = part(g, box(1.0, 0.1, 0.42), sm("aw", 0x2f7fc1), 0, 0.62, 0.42); aw.rotation.x = 0.35;
    part(g, box(0.5, 0.3, 0.04), glow(0xbfe6f5), -0.12, 0.28, 0.41);
    part(g, box(0.2, 0.42, 0.04), sm("sdoor", 0x6b4a2c), 0.33, 0.21, 0.41);
    part(g, box(0.9, 0.06, 0.76), sm("shopt", 0xe05a4e), 0, 0.65, 0);
  } else if (type === "school") {
    part(g, box(1.0, 0.7, 0.82), sm("sch", 0xf0d27c), 0, 0.35, 0);
    part(g, roof4(0.82, 0.5), sm("schr", 0xb34a33), 0, 0.97, 0, Math.PI / 4);
    part(g, sg("clk", () => new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14)), sm("clk", 0xffffff), 0, 0.78, 0.42).rotation.x = Math.PI / 2;
    part(g, box(0.22, 0.34, 0.04), sm("sdr", 0x5b3a20), 0, 0.17, 0.42);
    part(g, sg("pole", () => new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4)), sm("pole", 0x444444), 0.3, 1.35, 0);
    part(g, box(0.28, 0.16, 0.02), sm("flag", 0xe04b4b), 0.45, 1.55, 0);
  } else if (type === "fountain") {
    part(g, sg("fb", () => new THREE.CylinderGeometry(0.46, 0.5, 0.18, 12)), sm("fb", 0xa7b0b8), 0, 0.09, 0);
    part(g, sg("fw", () => new THREE.CylinderGeometry(0.4, 0.4, 0.04, 12)), sm("fw", 0x6fc3e8, { emissive: 0x2a8fc0, emissiveIntensity: 0.5 }), 0, 0.19, 0);
    part(g, sg("fc", () => new THREE.CylinderGeometry(0.06, 0.08, 0.5, 6)), sm("fc", 0xd3dae0), 0, 0.42, 0);
    part(g, sg("fj", () => new THREE.ConeGeometry(0.2, 0.34, 8, 1, true)), sm("fj", 0xbfe9fb, { emissive: 0x8fd6f5, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }), 0, 0.72, 0);
  } else if (type === "tower") {
    part(g, box(0.62, 2.3, 0.62), sm("twr", 0x5d7388), 0, 1.15, 0);
    part(g, box(0.74, 0.12, 0.74), sm("twt", 0x3f5366), 0, 2.36, 0);
    for (let i = 0; i < 4; i++) { part(g, box(0.5, 0.14, 0.04), glow(0xa9dcf5), 0, 0.5 + i * 0.5, 0.32); part(g, box(0.04, 0.14, 0.5), glow(0xa9dcf5), 0.32, 0.5 + i * 0.5, 0); }
    if (!towerBlink) { towerBlink = M(0xff4444, { emissive: 0xff2222, emissiveIntensity: 1 }); SHARED.add(towerBlink); updaters.push(t => { towerBlink.emissiveIntensity = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3)); }); }
    part(g, sg("tb", () => new THREE.SphereGeometry(0.08, 8, 6)), towerBlink, 0, 2.5, 0);
  }
  return g;
}
function nameSprite(text) {
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 64;
  const x = cv.getContext("2d");
  x.fillStyle = "rgba(10,14,40,.72)"; x.beginPath(); if (x.roundRect) x.roundRect(4, 8, 248, 48, 24); else x.rect(4, 8, 248, 48); x.fill();
  x.font = "700 28px 'Jua','Noto Sans KR',sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff4c2"; x.fillText(text, 128, 33);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  sp.scale.set(0.95, 0.24, 1); return sp;
}
function rebuildCity() {
  if (!built) return;
  const cg = contGroups.class;
  if (cityGroup) { cg.remove(cityGroup); disposeGroup(cityGroup); }
  cityGroup = new THREE.Group(); cg.add(cityGroup);
  const n = citizens.length, rows = Math.max(1, Math.ceil(n / COLS));
  const hit = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const slab = sg("slab", () => new THREE.BoxGeometry(1.0, 0.06, 1.0)), rim = sg("rim", () => new THREE.BoxGeometry(1.08, 0.04, 1.08));
  const flagPole = sg("fp", () => new THREE.CylinderGeometry(0.015, 0.015, 0.35, 4)), flagTri = sg("ft", () => new THREE.ConeGeometry(0.07, 0.14, 3));
  citizens.forEach((c, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const x = (col - (COLS - 1) / 2) * GX, z = (row - (rows - 1) / 2) * GZ;
    const g = new THREE.Group(); g.position.set(x, TOP, z); g.userData.no = c.no;
    const hv = h32(c.seed || c.no), accent = ROOFS[hv % ROOFS.length];
    if (!c.opened) {
      part(g, slab, sm("slabE", 0x6f8f64), 0, 0.03, 0);
      part(g, flagPole, sm("fpm", 0xe9e4d6), 0.3, 0.2, 0.3);
      part(g, flagTri, sm("ftm", 0xc9cde6), 0.34, 0.32, 0.3);
    } else if (c.tiles) {
      part(g, rim, sm("rim", accent), 0, 0.02, 0);
      part(g, slab, sm("slabO", 0x4fb865), 0, 0.05, 0);
      const keys = Object.keys(c.tiles);
      keys.forEach((k, j) => {
        const m = /^(\d),(\d)$/.exec(k); if (!m) return;
        const r = +m[1], cc = +m[2];
        const tm = tileModel(c.tiles[k], h32(c.seed + k) % 97);
        tm.position.set((cc - 3.5) * T, 0.08, (r - 3.5) * T); tm.scale.set(T * 0.92, T * TY, T * 0.92);
        g.add(tm);
      });
      if (!keys.length) { part(g, flagPole, sm("fpm", 0xe9e4d6), 0.3, 0.2, 0.3); part(g, flagTri, sm("ftm2", accent), 0.34, 0.32, 0.3); }
      const sp = nameSprite(c.nick); sp.position.set(0, 0.16, 0.74); g.add(sp);
    } else {
      const s = 0.85 + Math.min(0.55, c.count * 0.035);
      const hs = HOUSE(0, 0, accent, s, ((h32(c.no) % 5) - 2) * 0.12);
      hs.position.set(0, 0, 0); g.add(hs);
      if (c.count >= 3) { const t = TREE(0.36, 0.28, 0.6); t.position.set(0.36, 0, 0.28); g.add(t); }
      if (c.count >= 8) { const t = TREE(-0.36, 0.3, 0.5); t.position.set(-0.36, 0, 0.3); g.add(t); }
    }
    const hb = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.9, 1.08), hit); hb.position.y = 0.45; hb.userData.hit = true; g.add(hb);
    cityGroup.add(g);
  });
}

/* ---------- 화면 요소 ---------- */
function ui() {
  const labels = document.createElement("div"); labels.className = "wlabels"; host.appendChild(labels);
  Object.keys(CONT).forEach(id => {
    const b = document.createElement("div"); b.className = "wtag " + id;
    const t = document.createElement("b"); t.textContent = CONT[id].name; const s = document.createElement("span"); s.textContent = CONT[id].sub;
    b.append(t, s); labels.appendChild(b); labelEls[id] = b;
  });
  tip = document.createElement("div"); tip.className = "wtip"; tip.hidden = true; host.appendChild(tip);
  bubble = document.createElement("div"); bubble.className = "wsay"; host.appendChild(bubble);
  const bar = document.createElement("div"); bar.className = "wbar";
  [["all", "전체 보기"], ["class", "수업 대륙"], ["work", "업무 대륙"]].forEach(([k, label]) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "wbtn"; b.textContent = label;
    b.addEventListener("click", () => { focus(k); if (k !== "all" && shipGoTo) shipGoTo(k); }); bar.appendChild(b);
  });
  host.appendChild(bar);
  const hint = document.createElement("div"); hint.className = "whint"; hint.textContent = "끌어서 돌리고, 모아서 확대해 보세요. 집을 누르면 그 시민의 땅이 열려요. 우주선의 이레도 눌러 보세요.";
  host.appendChild(hint);
}

/* ---------- 카메라 이동 ---------- */
let tween = null;
function focus(k) {
  const to = k === "class" ? { t: [6.2, 0.6, 0.2], p: [6.2, 7.2, 8.4] } : k === "work" ? { t: [-6.2, 0.6, 0.2], p: [-6.2, 8.5, 11] } : { t: [0, 0, 0], p: [0, 15, 30] };
  tween = { t0: performance.now(), ms: reduce ? 1 : 1000, fp: camera.position.clone(), ft: controls.target.clone(), tp: new THREE.Vector3(...to.p), tt: new THREE.Vector3(...to.t) };
  controls.autoRotate = false;
}

/* ---------- 선택과 말풍선 ---------- */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function pickAt(ev) {
  if (!cityGroup) return null;
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(cityGroup.children, true);
  for (const h of hits) { let o = h.object; while (o && !o.userData.no) o = o.parent; if (o) return o.userData.no; }
  return null;
}
function wire() {
  const el = renderer.domElement;
  let down = null, pend = false;
  el.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; controls.autoRotate = false; });
  el.addEventListener("pointerup", e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
    if (moved > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera);
    if (ship && ray.intersectObject(ship, true).length) { say.text = "안녕! 나는 이레야. 같이 도시를 둘러볼래?"; say.until = performance.now() + 4000; return; }
    const no = pickAt(e); if (no && onPick) onPick(no);
  });
  el.addEventListener("pointermove", e => {
    if (pend || e.buttons) return; pend = true;
    requestAnimationFrame(() => {
      pend = false;
      const no = pickAt(e);
      hover = no; el.style.cursor = no ? "pointer" : "grab";
      if (no) {
        const c = citizens.find(x => x.no === no);
        tip.textContent = c ? c.nick + (c.opened ? " · 건물 " + c.count + "채" : " · 아직 빈 땅") : "";
        const r = host.getBoundingClientRect(); tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 14) + "px"; tip.hidden = false;
      } else tip.hidden = true;
    });
  });
  el.addEventListener("pointerleave", () => { tip.hidden = true; });
}

/* ---------- 루프 ---------- */
const clock = { t0: performance.now() };
const tmp = new THREE.Vector3();
function frame(now) {
  if (!running) return;
  raf = requestAnimationFrame(frame);
  frameN++;
  const t = (now - clock.t0) / 1000;
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / tween.ms), e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(tween.fp, tween.tp, e); controls.target.lerpVectors(tween.ft, tween.tt, e);
    if (k >= 1) tween = null;
  }
  if (!reduce) updaters.forEach(f => f(t));
  if (updateShip) updateShip(t, now);
  controls.update();
  renderer.render(scene, camera);
  const w = host.clientWidth, h = host.clientHeight;
  Object.keys(labelEls).forEach(id => {
    tmp.set(CONT[id].center[0], id === "class" ? 4.8 : 4.0, CONT[id].center[2]).project(camera);
    const el = labelEls[id];
    el.style.opacity = tmp.z < 1 ? 1 : 0;
    el.style.left = ((tmp.x + 1) / 2 * w) + "px"; el.style.top = ((1 - tmp.y) / 2 * h) + "px";
  });
}
function resize() {
  if (!built || !host.clientWidth || !host.clientHeight) return;
  const w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 62 : w / h < 1.2 ? 52 : 42;
  camera.updateProjectionMatrix();
}

window.EreverseWorld = {
  /* host: 3D 화면을 담는 요소. 처음 한 번만 만들어 지고 이후 다른 곳으로 옮겨도 된다. */
  mount(el, pick) {
    if (built) return true;
    host = el; onPick = pick;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); } catch (e) { return false; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-label", "eReverse 세계지도: 업무 대륙과 수업 대륙이 떠 있는 작은 행성");
    host.appendChild(renderer.domElement);
    build();
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 7; controls.maxDistance = 48; controls.maxPolarAngle = Math.PI * 0.49; controls.enablePan = false;
    controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.5;
    controls.target.set(0, 0, 0);
    built = true;
    ui(); wire(); rebuildCity();
    ro = new ResizeObserver(resize); ro.observe(host); resize();
    return true;
  },
  setCitizens(list) {
    const s = JSON.stringify(list.map(c => [c.no, c.nick, c.seed, c.opened, c.count, c.tiles || null]));
    citizens = list; if (s === sig) return; sig = s; rebuildCity();
  },
  start() { if (!built || running) return; running = true; if (pausedAt && pauseShift) pauseShift(performance.now() - pausedAt); pausedAt = 0; resize(); raf = requestAnimationFrame(frame); },
  stop() { if (running) pausedAt = performance.now(); running = false; cancelAnimationFrame(raf); },
  resize
};
})();
