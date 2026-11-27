import * as THREE from 'three';
const $ = id => document.getElementById(id), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const CS = 16, H = 64, SEA = 22, RD = 6, TILES = 16;

// ---------- noise ----------
const SEED = Math.floor(Math.random() * 1e6);
function hash(x, y, s = 0) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s) { let t = 0, a = .5, f = 1; for (let i = 0; i < 4; i++) { t += a * vnoise(x * f, y * f, s + i); a /= 2; f *= 2; } return t; }

// ---------- procedural texture atlas ----------
const atlasC = document.createElement('canvas'); atlasC.width = TILES * 16; atlasC.height = 16;
const actx = atlasC.getContext('2d');
const J = (x, y, t, a) => (hash(x, y, t) - .5) * a;
const T = [
  (x, y) => { const j = J(x, y, 1, 40); return [70 + j, 150 + j * 1.2, 50 + j * .5]; },
  (x, y) => { if (y < 3 + (hash(x, 0, 2) > .5 ? 1 : 0)) { const j = J(x, y, 1, 40); return [70 + j, 150 + j, 50 + j]; } const j = J(x, y, 3, 36); return [121 + j, 85 + j, 58 + j]; },
  (x, y) => { const j = J(x, y, 3, 36); return [121 + j, 85 + j, 58 + j]; },
  (x, y) => { const j = J(x, y, 4, 30) + (vnoise(x / 3, y / 3, 5) - .5) * 40; return [125 + j, 125 + j, 128 + j]; },
  (x, y) => { const j = J(x, y, 6, 22); return [222 + j, 206 + j, 150 + j]; },
  (x, y) => { const s = (hash(x, 0, 7) - .5) * 50 + J(x, y, 8, 14); return [100 + s, 72 + s, 42 + s]; },
  (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5), r = Math.sin(d * 2.2) * 14 + (d > 6.5 ? -30 : 0); return [170 + r, 135 + r, 85 + r]; },
  (x, y) => { const j = J(x, y, 9, 60), h = hash(x, y, 10) > .88 ? -45 : 0; return [40 + j + h, 120 + j + h, 35 + j + h * .5]; },
  (x, y) => { const j = J(x, y, 11, 14); return [40 + j, 100 + j, 200 + j]; },
  (x, y) => { const j = J(x, y, 12, 12) + (hash(Math.floor(y / 4), 0, 13) - .5) * 24, l = y % 4 === 3 ? -28 : 0; return [180 + j + l, 140 + j + l, 85 + j + l]; },
];
T.forEach((f, i) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = f(x, y); actx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; actx.fillRect(i * 16 + x, y, 1, 1); } });
const atlas = new THREE.CanvasTexture(atlasC); atlas.magFilter = atlas.minFilter = THREE.NearestFilter; atlas.colorSpace = THREE.SRGBColorSpace;
const tileCanvas = i => { const c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').drawImage(atlasC, i * 16, 0, 16, 16, 0, 0, 16, 16); return c; };
const ttex = {}, tileTex = i => ttex[i] || (ttex[i] = (() => { const t = new THREE.CanvasTexture(tileCanvas(i)); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; })());
const tileAvg = i => { const d = tileCanvas(i).getContext('2d').getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; } return new THREE.Color().setRGB(r / 1024 / 255 * 4, g / 1024 / 255 * 4, b / 1024 / 255 * 4, THREE.SRGBColorSpace); };

// block: [top, bottom, side]
const BLK = { 1: [0, 2, 1], 2: [2, 2, 2], 3: [3, 3, 3], 4: [4, 4, 4], 5: [6, 6, 5], 6: [7, 7, 7], 7: [8, 8, 8], 8: [9, 9, 9] };
const HOT = [1, 2, 3, 4, 5, 6, 8], NAMES = { 1: 'Hierba', 2: 'Tierra', 3: 'Piedra', 4: 'Arena', 5: 'Tronco', 6: 'Hojas', 8: 'Tablones' };

// ---------- three setup ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight); document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x99ccff, 40, RD * CS - 6);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .08, 700); camera.rotation.order = 'YXZ'; scene.add(camera);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
const matO = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
const matW = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, transparent: true, opacity: .7, depthWrite: false });

// ---------- world ----------
const chunks = new Map(), idx = (x, y, z) => (y * CS + z) * CS + x;
function getB(x, y, z) { if (y < 0) return 3; if (y >= H) return 0; const c = chunks.get((x >> 4) + ',' + (z >> 4)); return c ? c.d[idx(x & 15, y, z & 15)] : 255; }
const occ = (x, y, z) => { const b = getB(x, y, z); return b !== 0 && b !== 7 ? 1 : 0; };
function gen(cx, cz) {
  const d = new Uint8Array(CS * H * CS), c = { cx, cz, d, m: [], done: 0 };
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = cx * CS + x, wz = cz * CS + z;
    const h = Math.floor(14 + fbm(wx / 60, wz / 60, SEED) * 34 + fbm(wx / 18, wz / 18, SEED + 9) * 5), beach = h <= SEA + 1;
    for (let y = 0; y <= h; y++) d[idx(x, y, z)] = y === h ? (beach ? 4 : 1) : y > h - 4 ? (beach ? 4 : 2) : 3;
    for (let y = h + 1; y <= SEA; y++) d[idx(x, y, z)] = 7;
    if (!beach && x > 2 && x < 13 && z > 2 && z < 13 && hash(wx, wz, SEED + 5) < .012) {
      const th = 4 + Math.floor(hash(wx, wz, 6) * 2);
      for (let y = 1; y <= th; y++) d[idx(x, h + y, z)] = 5;
      for (let ly = th - 1; ly <= th + 2; ly++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const r = ly > th ? 1 : 2; if (Math.abs(dx) + Math.abs(dz) > r + 1 || (Math.abs(dx) === 2 && Math.abs(dz) === 2)) continue;
        const i = idx(x + dx, h + ly, z + dz); if (h + ly < H && !d[i]) d[i] = 6;
      }
    }
  }
  chunks.set(cx + ',' + cz, c);
}
const FD = [[1, 0, 0, 0, 0, -1, 0, 1, 0], [-1, 0, 0, 0, 0, 1, 0, 1, 0], [0, 1, 0, 1, 0, 0, 0, 0, -1], [0, -1, 0, 1, 0, 0, 0, 0, 1], [0, 0, 1, 1, 0, 0, 0, 1, 0], [0, 0, -1, -1, 0, 0, 0, 1, 0]];
const SH = [.82, .82, 1, .5, .68, .68], SAB = [[-1, -1], [1, -1], [1, 1], [-1, 1]], AOV = [.45, .66, .84, 1];
function disposeMesh(c) { c.m.forEach(m => { scene.remove(m); m.geometry.dispose(); }); c.m = []; }
function meshChunk(c) {
  disposeMesh(c);
  const B = [{ p: [], c: [], u: [], i: [] }, { p: [], c: [], u: [], i: [] }], X = c.cx * CS, Z = c.cz * CS;
  for (let y = 0; y < H; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const b = c.d[idx(x, y, z)]; if (!b) continue;
    const wx = X + x, wz = Z + z, w = b === 7, buf = B[w ? 1 : 0], bt = BLK[b];
    for (let f = 0; f < 6; f++) {
      const q = FD[f], nb = getB(wx + q[0], y + q[1], wz + q[2]);
      if (w ? nb !== 0 : (nb !== 0 && nb !== 7)) continue;
      const tile = f === 2 ? bt[0] : f === 3 ? bt[1] : bt[2], base = buf.p.length / 3, ao = [];
      for (let k = 0; k < 4; k++) {
        const sa = SAB[k][0], sb = SAB[k][1];
        let py = y + .5 + q[1] * .5 + sa * .5 * q[4] + sb * .5 * q[7]; if (w && f === 2) py -= .12;
        buf.p.push(wx + .5 + q[0] * .5 + sa * .5 * q[3] + sb * .5 * q[6], py, wz + .5 + q[2] * .5 + sa * .5 * q[5] + sb * .5 * q[8]);
        let a = 3;
        if (!w) {
          const s1 = occ(wx + q[0] + sa * q[3], y + q[1] + sa * q[4], wz + q[2] + sa * q[5]), s2 = occ(wx + q[0] + sb * q[6], y + q[1] + sb * q[7], wz + q[2] + sb * q[8]),
            cr = occ(wx + q[0] + sa * q[3] + sb * q[6], y + q[1] + sa * q[4] + sb * q[7], wz + q[2] + sa * q[5] + sb * q[8]);
          a = s1 && s2 ? 0 : 3 - s1 - s2 - cr;
        }
        ao.push(a); const s = SH[f] * AOV[a]; buf.c.push(s, s, s); buf.u.push((tile + (sa + 1) / 2) / TILES, (sb + 1) / 2);
      }
      if (ao[0] + ao[2] < ao[1] + ao[3]) buf.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
      else buf.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  B.forEach((buf, n) => {
    if (!buf.i.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(buf.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(buf.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.u, 2));
    g.setIndex(buf.i); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, n ? matW : matO); if (n) m.renderOrder = 1; scene.add(m); c.m.push(m);
  });
}
function setBlock(x, y, z, b) {
  const c = chunks.get((x >> 4) + ',' + (z >> 4)); if (!c || y < 0 || y >= H) return;
  c.d[idx(x & 15, y, z & 15)] = b; meshChunk(c);
  const lx = x & 15, lz = z & 15, re = (i, j) => { const n = chunks.get(i + ',' + j); if (n && n.done) meshChunk(n); };
  if (lx === 0) re(c.cx - 1, c.cz); if (lx === 15) re(c.cx + 1, c.cz); if (lz === 0) re(c.cx, c.cz - 1); if (lz === 15) re(c.cx, c.cz + 1);
}
let lcx = 1e9, lcz = 1e9, need = [];
function stream(boost) {
  const cx = Math.floor(P.x / CS), cz = Math.floor(P.z / CS);
  if (cx !== lcx || cz !== lcz) {
    lcx = cx; lcz = cz; need = [];
    for (let i = -RD - 1; i <= RD + 1; i++) for (let j = -RD - 1; j <= RD + 1; j++) need.push([cx + i, cz + j, Math.hypot(i, j)]);
    need.sort((a, b) => a[2] - b[2]);
    for (const [k, c] of chunks) if (Math.abs(c.cx - cx) > RD + 2 || Math.abs(c.cz - cz) > RD + 2) { disposeMesh(c); chunks.delete(k); }
  }
  let g = 0, m = 0;
  for (const [i, j, d] of need) {
    const c = chunks.get(i + ',' + j);
    if (!c) { if (g < (boost ? 12 : 2)) { gen(i, j); g++; } continue; }
    if (!c.done && d <= RD + .5 && m < (boost ? 4 : 1)) {
      let ok = true; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!chunks.has((i + a) + ',' + (j + b))) ok = false;
      if (ok) { meshChunk(c); c.done = 1; m++; }
    }
  }
}

// ---------- sky ----------
const sunM = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0xfff0a0, fog: false }));
const moonM = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0xcfd8ff, fog: false })); scene.add(sunM, moonM);
const sp = []; for (let i = 0; i < 500; i++) { const v = new THREE.Vector3(Math.random() - .5, Math.random() - .3, Math.random() - .5).normalize().multiplyScalar(500); sp.push(v.x, v.y, v.z); }
const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false })); scene.add(stars);
const cc = document.createElement('canvas'); cc.width = cc.height = 64; const cctx = cc.getContext('2d');
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { cctx.fillStyle = `rgba(255,255,255,${clamp((fbm(x / 9, y / 9, 77) - .5) * 7, 0, .85)})`; cctx.fillRect(x, y, 1, 1); }
const ctex = new THREE.CanvasTexture(cc); ctex.wrapS = ctex.wrapT = THREE.RepeatWrapping; ctex.repeat.set(3, 3); ctex.magFilter = THREE.NearestFilter; ctex.colorSpace = THREE.SRGBColorSpace;
const clouds = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, fog: false, depthWrite: false })); clouds.rotation.x = -Math.PI / 2; clouds.position.y = 88; scene.add(clouds);
const cDay = new THREE.Color(.45, .72, 1), cNight = new THREE.Color(.01, .02, .06), cDusk = new THREE.Color(1, .5, .25), sky = new THREE.Color();
let dayT = .08, dayF = 1;
function updateSky(dt, time) {
  dayT = (dayT + dt / 300) % 1; const a = dayT * Math.PI * 2, dir = new THREE.Vector3(Math.cos(a), Math.sin(a), .25).normalize(), sh = dir.y;
  dayF = clamp((sh + .15) / .4, 0, 1); dayF = dayF * dayF * (3 - 2 * dayF);
  sky.copy(cNight).lerp(cDay, dayF).lerp(cDusk, Math.max(0, 1 - Math.abs(sh) * 5) * .55);
  scene.background = sky; scene.fog.color.copy(sky); matO.color.setRGB(.2 + .8 * dayF, .22 + .78 * dayF, .36 + .64 * dayF); matW.color.copy(matO.color); matW.opacity = .68 + .04 * Math.sin(time * 2);
  const cp = camera.position; sunM.position.copy(cp).addScaledVector(dir, 450); moonM.position.copy(cp).addScaledVector(dir, -450); sunM.lookAt(cp); moonM.lookAt(cp);
  stars.position.copy(cp); stars.material.opacity = 1 - dayF; clouds.position.x = cp.x; clouds.position.z = cp.z;
  ctex.offset.set(cp.x / 400 + time * .004, -cp.z / 400); clouds.material.color.setScalar(.35 + .65 * dayF);
}

// ---------- audio ----------
let AC, mg, nbuf, dly, windG, crG, crL, nextMusic = 0;
function initAudio() {
  if (AC) return; AC = new AudioContext(); mg = AC.createGain(); mg.gain.value = .7; mg.connect(AC.destination);
  dly = AC.createDelay(1); dly.delayTime.value = .38; const fb = AC.createGain(); fb.gain.value = .4, wet = AC.createGain(); dly.connect(fb); fb.connect(dly); wet.gain.value = .4; dly.connect(wet); wet.connect(mg);
  nbuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const a = nbuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  const s = AC.createBufferSource(); s.buffer = nbuf; s.loop = true; const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; windG = AC.createGain(); windG.gain.value = .05;
  const l = AC.createOscillator(); l.frequency.value = .13; const lg = AC.createGain(); lg.gain.value = .035; l.connect(lg); lg.connect(windG.gain); s.connect(f); f.connect(windG); windG.connect(mg); s.start(); l.start();
  const o = AC.createOscillator(); o.frequency.value = 4400; crG = AC.createGain(); crG.gain.value = 0; const lf = AC.createOscillator(); lf.type = 'square'; lf.frequency.value = 9; crL = AC.createGain(); crL.gain.value = 0; lf.connect(crL); crL.connect(crG.gain); o.connect(crG); crG.connect(mg); o.start(); lf.start();
}
let wet;
function burst(dur, freq, q, vol, type = 'bandpass') {
  if (!AC) return; const s = AC.createBufferSource(); s.buffer = nbuf; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq * (.9 + Math.random() * .2); f.Q.value = q; const g = AC.createGain(), t = AC.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(mg); s.start(t, Math.random() * .5, dur + .05);
}
function tone(f0, f1, dur, vol, type = 'sine') {
  if (!AC) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(mg); o.start(t); o.stop(t + dur + .05);
}
const SF = { 1: 800, 2: 600, 3: 1900, 4: 500, 5: 1100, 6: 1400, 8: 1200 };
const sStep = b => burst(.08, SF[b] || 800, 1.2, .22), sBreak = b => { burst(.25, (SF[b] || 800) * .8, .8, .5); burst(.12, 3000, 1, .15); tone(120, 60, .12, .15); }, sPlace = b => { tone(160, 70, .1, .3, 'triangle'); burst(.08, SF[b] || 800, 1.5, .25); };
function pluck(f, t0, v) {
  [[f, 'triangle', 1], [f * 2, 'sine', .3]].forEach(([fr, ty, m]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = ty; o.frequency.value = fr; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v * m, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + 3); o.connect(g); g.connect(mg); g.connect(dly); o.start(t0); o.stop(t0 + 3.1); });
}
function musicTick() {
  if (!AC || AC.currentTime < nextMusic) return; const sc = [0, 2, 4, 7, 9], t = AC.currentTime + .1, n = 4 + Math.floor(Math.random() * 4), night = dayF < .4;
  for (let i = 0; i < n; i++) pluck(261.63 * Math.pow(2, (sc[Math.floor(Math.random() * 5)] + (night ? -12 : 0) + (Math.random() < .3 ? 12 : 0)) / 12), t + i * (.7 + Math.random() * .6), .09);
  nextMusic = AC.currentTime + 18 + Math.random() * 22;
}

// ---------- player ----------
const P = { x: 8, y: 60, z: 8, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false, fly: false, water: false };
const solidAt = (x, y, z) => { const b = getB(Math.floor(x), Math.floor(y), Math.floor(z)); return b !== 0 && b !== 7; };
const hits = (x, y, z) => { for (let i = Math.floor(x - .3); i <= Math.floor(x + .3); i++) for (let j = Math.floor(y); j <= Math.floor(y + 1.8); j++) for (let k = Math.floor(z - .3); k <= Math.floor(z + .3); k++) if (solidAt(i, j, k)) return true; return false; };
const keys = {}; let playing = false, sel = 0, mining = false, mineCd = 0, swing = 0, bobT = 0, stepAcc = 0, fovT = 72;
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'KeyF' && playing) P.fly = !P.fly; if (/Digit[1-7]/.test(e.code)) select(+e.code[5] - 1); e.preventDefault?.(); });
addEventListener('keyup', e => keys[e.code] = 0);
addEventListener('wheel', e => select((sel + (e.deltaY > 0 ? 1 : -1) + 7) % 7));
addEventListener('mousemove', e => { if (!playing) return; P.yaw -= e.movementX * .0022; P.pitch = clamp(P.pitch - e.movementY * .0022, -1.55, 1.55); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mouseup', e => { if (e.button === 0) mining = false; });
addEventListener('mousedown', e => { if (!playing) return; if (e.button === 0) { mining = true; mineCd = 0; } if (e.button === 2) place(); });
$('ov').onclick = () => { initAudio(); AC.resume(); renderer.domElement.requestPointerLock(); };
document.addEventListener('pointerlockchange', () => { playing = document.pointerLockElement === renderer.domElement; $('ov').style.display = playing ? 'none' : 'flex'; });

function ray() {
  const d = new THREE.Vector3(); camera.getWorldDirection(d); const o = camera.position; let lx, ly, lz;
  for (let t = 0; t < 6; t += .03) {
    const x = Math.floor(o.x + d.x * t), y = Math.floor(o.y + d.y * t), z = Math.floor(o.z + d.z * t), b = getB(x, y, z);
    if (b !== 0 && b !== 7 && b !== 255) return { x, y, z, px: lx, py: ly, pz: lz, b }; lx = x; ly = y; lz = z;
  } return null;
}
function place() {
  const r = ray(); if (!r || r.px === undefined) return; swing = 1;
  if (r.px + 1 > P.x - .3 && r.px < P.x + .3 && r.pz + 1 > P.z - .3 && r.pz < P.z + .3 && r.py + 1 > P.y && r.py < P.y + 1.8) return;
  setBlock(r.px, r.py, r.pz, HOT[sel]); sPlace(HOT[sel]);
}
function mine() {
  const r = ray(); if (!r || r.y < 1) return; swing = 1; setBlock(r.x, r.y, r.z, 0); sBreak(r.b); spawnParts(r.x + .5, r.y + .5, r.z + .5, r.b);
}

// ---------- particles ----------
const pg = new THREE.BoxGeometry(.12, .12, .12), pmats = {}, parts = [];
function spawnParts(x, y, z, b) {
  const m = pmats[b] || (pmats[b] = new THREE.MeshBasicMaterial({ color: tileAvg(BLK[b][2]) }));
  for (let i = 0; i < 16; i++) { const p = new THREE.Mesh(pg, m); p.position.set(x + Math.random() - .5, y + Math.random() - .5, z + Math.random() - .5); p.v = new THREE.Vector3((Math.random() - .5) * 4, Math.random() * 4 + 1, (Math.random() - .5) * 4); p.life = .7 + Math.random() * .5; scene.add(p); parts.push(p); }
}

// ---------- hand + hotbar ----------
const hand = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .3)); hand.material = []; camera.add(hand);
function select(i) {
  sel = i; const bt = BLK[HOT[i]], mk = (t, s) => new THREE.MeshBasicMaterial({ map: tileTex(t), color: new THREE.Color(s, s, s), depthTest: false });
  hand.material = [mk(bt[2], .8), mk(bt[2], .8), mk(bt[0], 1), mk(bt[1], .5), mk(bt[2], .7), mk(bt[2], .7)]; hand.renderOrder = 999; hand.traverse?.(() => { });
  document.querySelectorAll('.slot').forEach((s, k) => s.classList.toggle('on', k === i));
  $('name').textContent = NAMES[HOT[i]]; $('name').style.opacity = 1; clearTimeout(select.t); select.t = setTimeout(() => $('name').style.opacity = 0, 1500); swing = .6;
}
HOT.forEach((b, i) => { const s = document.createElement('div'); s.className = 'slot'; const c = tileCanvas(BLK[b][2]); s.appendChild(c); s.insertAdjacentHTML('beforeend', `<i>${i + 1}</i>`); $('hot').appendChild(s); });
const hl = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.003, 1.003, 1.003)), new THREE.LineBasicMaterial({ color: 0x000000 })); scene.add(hl);

// ---------- main loop ----------
function update(dt, time) {
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), r = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), sprint = keys.ShiftLeft && f > 0 && !P.fly;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw); let wx = -sy * f + cy * r, wz = -cy * f - sy * r; const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  P.water = getB(Math.floor(P.x), Math.floor(P.y + .9), Math.floor(P.z)) === 7;
  const sp = (P.fly ? 13 : sprint ? 6.4 : 4.3) * (P.water ? .6 : 1), k = 1 - Math.exp(-dt * (P.ground || P.fly || P.water ? 14 : 4));
  P.vx = lerp(P.vx, wx * sp, k); P.vz = lerp(P.vz, wz * sp, k);
  if (P.fly) P.vy = lerp(P.vy, ((keys.Space ? 1 : 0) - (keys.ShiftLeft ? 1 : 0)) * 9, .2);
  else if (P.water) { P.vy = Math.max(P.vy - 8 * dt, -3) * (1 - dt * 2); if (keys.Space) P.vy = lerp(P.vy, 3.6, .15); }
  else { P.vy = Math.max(P.vy - 26 * dt, -25); if (keys.Space && P.ground) { P.vy = 8.6; tone(200, 400, .12, .08); } }
  const wasW = P.water, pvy = P.vy;
  let n = P.x + P.vx * dt; if (!hits(n, P.y, P.z)) P.x = n; else P.vx = 0;
  n = P.z + P.vz * dt; if (!hits(P.x, P.y, n)) P.z = n; else P.vz = 0;
  n = P.y + P.vy * dt; if (!hits(P.x, n, P.z)) { P.y = n; P.ground = false; } else { if (P.vy < 0) { P.ground = true; if (pvy < -9) { burst(.2, 300, .7, .5, 'lowpass'); tone(90, 40, .15, .25); } } P.vy = 0; }
  if (P.water !== wasW) burst(.35, 900, .6, .35, 'lowpass');
  if (P.y < -20) { P.y = 70; P.vy = 0; }
  const spd = Math.hypot(P.vx, P.vz), moving = spd > 1 && (P.ground || P.water);
  if (moving) { bobT += dt * spd * 1.9; stepAcc += spd * dt; if (stepAcc > 2.3) { stepAcc = 0; P.water ? burst(.15, 700, .5, .2, 'lowpass') : sStep(getB(Math.floor(P.x), Math.floor(P.y - .2), Math.floor(P.z))); } }
  const bob = moving ? Math.sin(bobT) * .045 : 0;
  camera.position.set(P.x, P.y + 1.62 + bob, P.z); camera.rotation.set(P.pitch, P.yaw, lerp(camera.rotation.z, -r * .02, .1));
  fovT = sprint ? 80 : 72; camera.fov = lerp(camera.fov, fovT + (P.water ? -4 : 0), .1); camera.updateProjectionMatrix();
  swing = Math.max(0, swing - dt * 4.5); const sw = Math.sin(swing * Math.PI);
  hand.position.set(.42 - sw * .1, -.42 - sw * .12 + bob * .8, -.7 - sw * .1); hand.rotation.set(-sw * 1.1 + .15, .6 + sw * .3, 0);
  if (playing && mining) { mineCd -= dt; if (mineCd <= 0) { mine(); mineCd = .22; } }
  const rc = playing ? ray() : null; hl.visible = !!rc; if (rc) hl.position.set(rc.x + .5, rc.y + .5, rc.z + .5);
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.v.y -= 22 * dt; p.position.addScaledVector(p.v, dt); p.life -= dt; p.scale.setScalar(Math.max(.01, p.life * 1.5)); if (p.life <= 0) { scene.remove(p); parts.splice(i, 1); } }
  updateSky(dt, time);
  if (AC) { windG.gain.value = .04 + .03 * dayF; crG.gain.value = (1 - dayF) * .006; crL.gain.value = (1 - dayF) * .006; }
}
let last = performance.now(), fc = 0, ft = 0, fps = 0, spawned = false;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!spawned) { stream(true); if (chunks.has('0,0') && chunks.get('0,0').done) { let y = H - 1; while (y > 0 && getB(8, y, 8) === 0) y--; P.x = 8.5; P.z = 8.5; P.y = y + 2; spawned = true; select(0); } else { renderer.render(scene, camera); return; } }
  stream(false); update(dt, now / 1000); musicTick(); renderer.render(scene, camera);
  fc++; ft += dt; if (ft > .5) { fps = Math.round(fc / ft); fc = 0; ft = 0; const hrs = (dayT * 24 + 6) % 24; $('info').innerHTML = `${fps} FPS · ${Math.floor(hrs)}:${String(Math.floor(hrs % 1 * 60)).padStart(2, '0')}<br>XYZ ${P.x.toFixed(1)} ${P.y.toFixed(1)} ${P.z.toFixed(1)}${P.fly ? '<br>✈ Vuelo' : ''}`; }
}
requestAnimationFrame(frame);
