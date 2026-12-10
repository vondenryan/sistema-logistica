import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/* ============================================================
   Utilidades
   ============================================================ */
let seed = 7;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = (a, b) => a + rand() * (b - a);
const pick = (a) => a[Math.floor(rand() * a.length)];
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb = true, rep) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
};
const mat = (color, rough = 0.6, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const B = (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d));
function add(parent, geo, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function rod(parent, a, b, r, material, seg = 12) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  const len = A.distanceTo(Bv);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), material);
  m.position.copy(A).add(Bv).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv.clone().sub(A).normalize());
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const grp = (x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; return g; };

/* ============================================================
   Cena, câmera, renderer
   ============================================================ */
const W = 5, D = 4.2, H = 2.7;
const X0 = -W / 2, X1 = W / 2, Z0 = -D / 2, Z1 = D / 2;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050507);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.28;

const camera = new THREE.PerspectiveCamera(52, 1, 0.05, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.4;
controls.maxDistance = 9;
controls.maxPolarAngle = Math.PI * 0.62;

/* ============================================================
   Texturas procedurais
   ============================================================ */
function foamTexture() {
  const s = 512, c = cv(s, s), g = c.getContext('2d'), t = s / 2, n = 6, w = t / n;
  for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
    const horiz = (tx + ty) % 2 === 0;
    for (let i = 0; i < n; i++) {
      const x = tx * t + (horiz ? 0 : i * w), y = ty * t + (horiz ? i * w : 0);
      const gr = horiz ? g.createLinearGradient(0, y, 0, y + w) : g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, '#45464d'); gr.addColorStop(0.45, '#202125'); gr.addColorStop(1, '#070709');
      g.fillStyle = gr; g.fillRect(x, y, horiz ? t : w, horiz ? w : t);
    }
    g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; g.strokeRect(tx * t, ty * t, t, t);
  }
  const id = g.getImageData(0, 0, s, s), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const k = (rand() - 0.5) * 14; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(id, 0, 0);
  return tex(c, true, [1 / 0.6, 1 / 0.6]);
}
function concreteTexture() {
  const s = 1024, c = cv(s, s), g = c.getContext('2d');
  g.fillStyle = '#8b8a86'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    const x = rnd(0, s), y = rnd(0, s), r = rnd(30, 190), v = Math.floor(rnd(110, 165));
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${v},${v - 2},${v - 6},.20)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const id = g.getImageData(0, 0, s, s), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const k = (rand() - 0.5) * 20; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(id, 0, 0);
  return tex(c, true, [W / 2.2, D / 2.2]);
}
function noiseTexture(rep = [4, 4], base = 128, amp = 80) {
  const s = 256, c = cv(s, s), g = c.getContext('2d'), id = g.createImageData(s, s);
  for (let i = 0; i < id.data.length; i += 4) { const v = base + (rand() - 0.5) * amp; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  return tex(c, false, rep);
}
function galaxyTexture() {
  const w = 1920, h = 540, c = cv(w, h), g = c.getContext('2d');
  g.fillStyle = '#03020a'; g.fillRect(0, 0, w, h);
  const pal = [[70, 50, 190], [200, 60, 120], [40, 110, 210], [230, 130, 60], [90, 40, 150]];
  for (let i = 0; i < 46; i++) {
    const x = rnd(0, w), y = rnd(0, h), r = rnd(120, 380), col = pick(pal);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${col},0.24)`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.save(); g.translate(640, 300); g.rotate(-0.42); g.scale(1, 0.3);
  let gr = g.createRadialGradient(0, 0, 0, 0, 0, 520);
  gr.addColorStop(0, '#fff6dc'); gr.addColorStop(0.07, 'rgba(255,214,140,.95)'); gr.addColorStop(0.22, 'rgba(235,130,100,.55)');
  gr.addColorStop(0.55, 'rgba(90,100,220,.30)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 520, 0, 7); g.fill();
  for (let i = 0; i < 9000; i++) {
    const a = rnd(0, 6.283), rr = Math.pow(rand(), 0.7) * 480, arm = Math.floor(rand() * 2) * Math.PI;
    const th = a * 0 + arm + rr * 0.012 + rnd(-0.28, 0.28);
    const x = Math.cos(th) * rr, y = Math.sin(th) * rr;
    g.fillStyle = `rgba(${pick(['255,220,190', '190,210,255', '255,170,150'])},${rnd(0.15, 0.7)})`;
    g.fillRect(x, y, rnd(1, 2.5), rnd(1, 4));
  }
  g.strokeStyle = 'rgba(15,6,10,.55)'; g.lineWidth = 16;
  for (let k = 0; k < 2; k++) { g.beginPath(); for (let a = 0; a < 7; a += 0.2) { const rr = 60 + a * 55, th = a * 0.7 + k * Math.PI + 0.5; g.lineTo(Math.cos(th) * rr, Math.sin(th) * rr); } g.stroke(); }
  g.restore();
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0.15, 1)})`; const s = rand() < 0.04 ? 3 : 1.4; g.fillRect(rnd(0, w), rnd(0, h), s, s); }
  const t = tex(c); t.repeat.x = -1; t.wrapS = THREE.RepeatWrapping; return t;
}
function nebulaTexture() {
  const w = 1280, h = 720, c = cv(w, h), g = c.getContext('2d');
  g.fillStyle = '#0a1226'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  const pal = ['255,106,31', '255,176,59', '232,56,31', '26,127,143', '13,59,102', '70,30,120', '194,24,91', '20,90,120'];
  if ('filter' in g) g.filter = 'blur(14px)';
  for (let i = 0; i < 150; i++) {
    g.strokeStyle = `rgba(${pick(pal)},${rnd(0.08, 0.3)})`; g.lineWidth = rnd(20, 110); g.lineCap = 'round';
    g.beginPath(); const x = rnd(-100, w), y = rnd(0, h); g.moveTo(x, y);
    g.bezierCurveTo(x + rnd(-250, 450), y + rnd(-250, 250), x + rnd(-250, 450), y + rnd(-250, 250), x + rnd(100, 500), y + rnd(-250, 250)); g.stroke();
  }
  if ('filter' in g) g.filter = 'blur(3px)';
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${pick(pal)},${rnd(0.1, 0.4)})`; g.lineWidth = rnd(2, 10);
    g.beginPath(); const x = rnd(-100, w), y = rnd(0, h); g.moveTo(x, y);
    g.bezierCurveTo(x + rnd(-100, 300), y + rnd(-150, 150), x + rnd(-100, 300), y + rnd(-150, 150), x + rnd(100, 400), y + rnd(-150, 150)); g.stroke();
  }
  if ('filter' in g) g.filter = 'none';
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}
function skyTexture() {
  const w = 1024, h = 512, c = cv(w, h), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#79afe6'); gr.addColorStop(0.7, '#cfe3f5'); gr.addColorStop(1, '#eef4f8');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.7)';
  if ('filter' in g) g.filter = 'blur(12px)';
  for (let i = 0; i < 14; i++) { g.beginPath(); g.ellipse(rnd(0, w), rnd(20, 260), rnd(60, 160), rnd(14, 34), 0, 0, 7); g.fill(); }
  if ('filter' in g) g.filter = 'blur(1px)';
  for (let i = 0; i < 16; i++) { const bw = rnd(40, 110), bh = rnd(80, 260); g.fillStyle = `rgb(${150 + rnd(0, 40)},${165 + rnd(0, 35)},${185 + rnd(0, 25)})`; g.fillRect(rnd(0, w), h - bh, bw, bh); }
  return tex(c);
}
function dashboardTexture() {
  const w = 720, h = 210, c = cv(w, h), g = c.getContext('2d');
  g.fillStyle = '#0a0b12'; g.fillRect(0, 0, w, h);
  const cols = ['#ff3d7f', '#35e0ff', '#7dff6a', '#ffb02e', '#a06bff'];
  for (let i = 0; i < 5; i++) {
    const cx = 70 + i * 140, cy = 105;
    g.lineWidth = 12; g.strokeStyle = '#1c1f2e'; g.beginPath(); g.arc(cx, cy, 48, 0, 7); g.stroke();
    g.strokeStyle = cols[i]; g.beginPath(); g.arc(cx, cy, 48, -1.57, -1.57 + rnd(2, 5)); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText(`${Math.floor(rnd(20, 90))}`, cx, cy + 9);
    g.fillStyle = '#8a90a8'; g.font = '14px sans-serif'; g.fillText(['CPU', 'GPU', 'RAM', 'SSD', 'NET'][i], cx, cy + 78);
  }
  return tex(c);
}
function echoTexture() {
  const w = 440, h = 300, c = cv(w, h), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0f6b7a'); gr.addColorStop(1, '#0a2f4a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3;
  for (let i = 0; i < 9; i++) { g.beginPath(); for (let x = 0; x <= w; x += 10) g.lineTo(x, 130 + i * 16 + Math.sin(x * 0.02 + i) * 18); g.stroke(); }
  g.fillStyle = '#fff'; g.font = 'bold 62px sans-serif'; g.fillText('7:20', 22, 80);
  return tex(c);
}
function rigScreenTexture() {
  const c = cv(512, 128), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 512, 128); gr.addColorStop(0, '#3a3e44'); gr.addColorStop(0.5, '#1b1d21'); gr.addColorStop(1, '#2b2e33');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
  const t = tex(c); t.repeat.x = -1; t.wrapS = THREE.RepeatWrapping; return t;
}
function blobTexture() {
  const c = cv(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c);
}
const blobTex = blobTexture();
function blob(x, z, w, d, op = 0.9, ry = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, 0.004, z); scene.add(m); return m;
}

/* ============================================================
   Inventário (dados do PDF)
   ============================================================ */
const inventory = [];
function reg(obj, rows, over) {
  obj.userData.rows = rows; obj.userData.over = over || rows[0];
  rows.forEach((r) => inventory.push({ ...r, obj }));
  return obj;
}
const rgbMats = []; // materiais animados em RGB
const rgbLights = [];
const rgb = (m, off = 0) => { rgbMats.push({ m, off }); return m; };

/* ============================================================
   Sala: paredes, piso, teto, janela
   ============================================================ */
const room = new THREE.Group(); scene.add(room);
const foam = foamTexture();
const foamMat = new THREE.MeshStandardMaterial({ map: foam, bumpMap: foam, bumpScale: 2.2, roughness: 0.95, metalness: 0, side: THREE.FrontSide });
function wallGeo(w, h, hole) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  if (hole) { const p = new THREE.Path(); p.moveTo(hole.x0, hole.y0); p.lineTo(hole.x1, hole.y0); p.lineTo(hole.x1, hole.y1); p.lineTo(hole.x0, hole.y1); p.closePath(); s.holes.push(p); }
  return new THREE.ShapeGeometry(s);
}
const WIN = { x0: -1.75, x1: -0.2, y0: 0.95, y1: 2.3 };
{
  const back = new THREE.Mesh(wallGeo(W, H), foamMat); back.position.set(0, 0, Z0); back.receiveShadow = true; back.castShadow = true; room.add(back);
  const left = new THREE.Mesh(wallGeo(D, H), foamMat); left.position.set(X0, 0, 0); left.rotation.y = Math.PI / 2; left.receiveShadow = left.castShadow = true; room.add(left);
  const right = new THREE.Mesh(wallGeo(D, H, WIN), foamMat); right.position.set(X1, 0, 0); right.rotation.y = -Math.PI / 2; right.receiveShadow = right.castShadow = true; room.add(right);
  // piso
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0xffffff, 0.8, 0, { map: concreteTexture(), bumpMap: noiseTexture([W / 1.5, D / 1.5], 128, 60), bumpScale: 0.4 }));
  fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; room.add(fl);
  // teto
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(0x5c5c62, 0.95)); ce.rotation.x = Math.PI / 2; ce.position.y = H; ce.castShadow = true; room.add(ce);
  // rodapé
  const bb = mat(0xe9e9ea, 0.6);
  add(room, B(W, 0.1, 0.02), bb, 0, 0.05, Z0 + 0.01);
  add(room, B(0.02, 0.1, D), bb, X0 + 0.01, 0.05, 0);
  add(room, B(0.02, 0.1, D), bb, X1 - 0.01, 0.05, 0);
  // janela: moldura + folhas de correr
  const wf = mat(0xc8c8ca, 0.5), ww = WIN.x1 - WIN.x0, wh = WIN.y1 - WIN.y0, cz = (WIN.x0 + WIN.x1) / 2, cy = (WIN.y0 + WIN.y1) / 2;
  const wg = grp(X1 - 0.03, 0, 0); room.add(wg);
  add(wg, B(0.07, 0.06, ww + 0.04), wf, 0, WIN.y0 - 0.0, cz);
  add(wg, B(0.07, 0.06, ww + 0.04), wf, 0, WIN.y1, cz);
  add(wg, B(0.07, wh, 0.06), wf, 0, cy, WIN.x0);
  add(wg, B(0.07, wh, 0.06), wf, 0, cy, WIN.x1);
  add(wg, B(0.05, wh, 0.045), wf, -0.01, cy, cz);
  add(wg, B(0.045, 0.045, ww / 2), wf, -0.02, WIN.y0 + 0.05, cz - ww / 4);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: 0xaecde8, transparent: true, opacity: 0.12, depthWrite: false }));
  glass.rotation.y = -Math.PI / 2; glass.position.set(0.0, cy, cz); wg.add(glass);
  // paisagem externa
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ map: skyTexture(), toneMapped: false }));
  sky.rotation.y = -Math.PI / 2; sky.position.set(X1 + 3, 1.7, -0.9); sky.material.color.setScalar(0.8); room.add(sky);
}

// espuma tomada pela porta de tomadas
{
  const pl = mat(0xf0f0f0, 0.5);
  [-0.58, -0.44, -0.3].forEach((x) => { add(room, B(0.07, 0.07, 0.012), pl, x, 0.32, Z0 + 0.006); add(room, B(0.03, 0.03, 0.006), mat(0x222222, 0.8), x, 0.32, Z0 + 0.014); });
}

/* ============================================================
   Luzes
   ============================================================ */
scene.add(new THREE.HemisphereLight(0x8fa3c4, 0x15151a, 0.55));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
sun.position.set(9, 4.8, -1.2); sun.target.position.set(-0.3, 0.2, -0.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 20 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const winLight = new THREE.PointLight(0xcfe3ff, 6, 6, 2); winLight.position.set(2.1, 1.7, -0.95); scene.add(winLight);
const fill = new THREE.PointLight(0xffe9d2, 3.2, 7, 2); fill.position.set(0, 1.9, 1.0); scene.add(fill);
const lightRoom = { sun, winLight, fill };

/* ============================================================
   Mesa em L + itens
   ============================================================ */
function buildDesk() {
  const g = new THREE.Group();
  const top = mat(0x383b40, 0.5, 0.05), leg = mat(0x16171a, 0.45, 0.5);
  add(g, B(2.3, 0.04, 0.8, 0.008), top, -1.35, 0.74, -1.7);
  add(g, B(0.8, 0.04, 2.25, 0.008), top, -2.1, 0.74, -0.175);
  add(g, B(2.1, 0.05, 0.05), leg, -1.4, 0.7, -1.95);
  add(g, B(0.05, 0.05, 2.1), leg, -2.35, 0.7, -0.3);
  [[-0.3, -1.7, 'z'], [-2.1, 0.85, 'x'], [-2.4, -1.95, 'x']].forEach(([x, z, ax]) => {
    add(g, B(0.07, 0.7, 0.07), leg, x, 0.35, z);
    add(g, ax === 'z' ? B(0.07, 0.04, 0.72) : B(0.72, 0.04, 0.07), leg, x, 0.02, z);
  });
  add(g, B(0.4, 0.02, 0.13), leg, -0.3, 0.7, -1.7);
  reg(g, [{ cat: 'Quarto', name: 'Mesa com regulagem de altura', model: 'Mesa em L, motorizada', price: 2534.31 }]);
  return g;
}
function buildMonitor({ width = 1.2, height = 0.36, R = 1.0, texture, glow = true, screenMat }) {
  const g = new THREE.Group();
  const arc = width / R, ts = Math.PI - arc / 2;
  const sm = screenMat || new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, toneMapped: true });
  const scr = new THREE.Mesh(new THREE.CylinderGeometry(R, R, height, 64, 1, true, ts, arc), sm);
  scr.position.set(0, 0, R); scr.position.y = 0.2 + height / 2 + 0.06; g.add(scr);
  const bz = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.004, R + 0.004, height + 0.016, 64, 1, true, ts - 0.012, arc + 0.024), basic(0x050506, { side: THREE.BackSide }));
  bz.position.copy(scr.position); g.add(bz);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.035, R + 0.035, height + 0.016, 64, 1, true, ts - 0.012, arc + 0.024), mat(0x1a1b1e, 0.35, 0.4));
  back.position.copy(scr.position); back.castShadow = true; g.add(back);
  // topo / base inferior
  const cy = scr.position.y;
  add(g, B(0.08, 0.34 + (height - 0.36) / 2, 0.035, 0.008), mat(0x1c1d20, 0.4, 0.5), 0, 0.18, -0.085 - 0.0);
  add(g, B(0.34, 0.012, 0.22, 0.004), mat(0x1c1d20, 0.4, 0.5), 0, 0.006, -0.02);
  g.userData.center = new THREE.Vector3(0, cy, 0);
  return g;
}
function buildKeyboard() {
  const g = new THREE.Group();
  add(g, B(0.43, 0.026, 0.15, 0.006), mat(0x111214, 0.5, 0.3), 0, 0.013, 0);
  add(g, B(0.43, 0.018, 0.07, 0.008), mat(0x0c0c0e, 0.9), 0, 0.009, 0.108);
  const rgbStrip = rgb(basic(0xff00ff), 0);
  add(g, B(0.43, 0.006, 0.004), rgbStrip, 0, 0.012, 0.152, false);
  const rows = 5, cols = 15, pitch = 0.0265, cap = B(0.021, 0.012, 0.021, 0.003), glow = new THREE.PlaneGeometry(0.014, 0.014);
  glow.rotateX(-Math.PI / 2);
  const caps = new THREE.InstancedMesh(cap, mat(0x0d0d10, 0.55, 0.1), rows * cols);
  const gl = new THREE.InstancedMesh(glow, basic(0xffffff), rows * cols);
  const m4 = new THREE.Matrix4();
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, x = (c - (cols - 1) / 2) * pitch, z = (r - (rows - 1) / 2) * pitch;
    m4.makeTranslation(x, 0.034, z); caps.setMatrixAt(i, m4);
    m4.makeTranslation(x, 0.0405, z); gl.setMatrixAt(i, m4);
    gl.setColorAt(i, new THREE.Color(1, 1, 1));
  }
  caps.castShadow = true; g.add(caps, gl);
  g.userData.keyGlow = gl; g.userData.cols = cols; g.userData.rows = rows;
  reg(g, [{ cat: 'Periféricos', name: 'Teclado', model: 'Razer BlackWidow V4 Pro Switch Green', price: 1818.57 }]);
  return g;
}
function buildMouse() {
  const g = new THREE.Group();
  const m = add(g, B(0.064, 0.036, 0.12, 0.016), mat(0xf4f4f4, 0.35, 0.05), 0, 0.02, 0);
  add(g, B(0.002, 0.002, 0.04), mat(0x222222), 0, 0.039, -0.035);
  add(g, B(0.02, 0.003, 0.02, 0.001), mat(0x222222), 0, 0.039, 0.02);
  reg(g, [{ cat: 'Periféricos', name: 'Mouse', model: 'Logitech G Pro X2 Superstrike', price: 2380.5 }]);
  return g;
}
function buildHeadset() {
  const g = new THREE.Group(); const dk = mat(0x161618, 0.55, 0.2);
  add(g, B(0.15, 0.02, 0.15, 0.01), mat(0x1a1b1f, 0.4, 0.4), 0, 0.01, 0);
  add(g, new THREE.CylinderGeometry(0.014, 0.014, 0.17, 12), dk, 0, 0.1, 0);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.012, 10, 28, Math.PI), dk); band.position.set(0, 0.2, 0); band.rotation.z = 0; band.castShadow = true; g.add(band);
  [-1, 1].forEach((s) => {
    const cup = add(g, new THREE.CylinderGeometry(0.052, 0.052, 0.05, 24), dk, s * 0.098, 0.2, 0); cup.rotation.z = Math.PI / 2;
    const pad = add(g, new THREE.CylinderGeometry(0.048, 0.048, 0.018, 24), mat(0x0c0c0e, 0.9), s * 0.125, 0.2, 0); pad.rotation.z = Math.PI / 2;
  });
  add(g, B(0.14, 0.004, 0.003), rgb(basic(0x00ffaa), 0.3), 0, 0.012, 0.075, false);
  reg(g, [{ cat: 'Periféricos', name: 'Fone', model: 'Astro A50', price: 2299.99 }]);
  return g;
}
function buildMic() {
  const g = new THREE.Group(); const dk = mat(0x141416, 0.4, 0.6);
  const body = add(g, new THREE.CapsuleGeometry(0.03, 0.1, 6, 16), mat(0x101012, 0.35, 0.5), 0, 0, 0);
  add(g, new THREE.CylinderGeometry(0.0305, 0.0305, 0.045, 16), mat(0xd11a1a, 0.3, 0.3, { emissive: 0x500000, emissiveIntensity: 1.4 }), 0, 0.075, 0);
  add(g, new THREE.TorusGeometry(0.042, 0.004, 8, 24, Math.PI * 1.25), dk, 0, 0.0, 0).rotation.set(0, 0, Math.PI * 0.9);
  reg(g, [{ cat: 'Periféricos', name: 'Microfone', model: 'HyperX QuadCast', price: 648.99 }]);
  return g;
}
function buildMicArm() {
  const g = new THREE.Group(); const dk = mat(0x161618, 0.45, 0.5);
  add(g, B(0.05, 0.05, 0.035), dk, -0.3, 0.77, -1.36);
  rod(g, [-0.3, 0.76, -1.36], [-0.3, 1.36, -1.36], 0.013, dk);
  rod(g, [-0.3, 1.36, -1.36], [-0.6, 1.3, -1.28], 0.011, dk);
  rod(g, [-0.6, 1.3, -1.28], [-0.74, 1.22, -1.18], 0.009, dk);
  const mic = buildMic(); mic.position.set(-0.78, 1.14, -1.15); mic.rotation.set(0.08, 0, 0.04); g.add(mic);
  return g;
}
function buildInterface() {
  const g = new THREE.Group();
  add(g, B(0.17, 0.045, 0.11, 0.008), mat(0xb3151c, 0.4, 0.4), 0, 0.0225, 0);
  add(g, B(0.15, 0.002, 0.04), mat(0x101012, 0.6), 0, 0.046, 0.035);
  [-0.05, 0.0, 0.05].forEach((x) => add(g, new THREE.CylinderGeometry(0.01, 0.01, 0.01, 12), mat(0x0c0c0c, 0.4, 0.6), x, 0.048, 0.025));
  add(g, B(0.1, 0.003, 0.003), basic(0x7aff7a), 0, 0.046, -0.01, false);
  reg(g, [{ cat: 'Periféricos', name: 'Interface de áudio', model: 'Focusrite Scarlett 2i2 4ª Geração', price: 2878.86 }]);
  return g;
}
function buildXeneon() {
  const g = new THREE.Group();
  const dk = mat(0x15161a, 0.45, 0.4);
  add(g, B(0.38, 0.012, 0.1, 0.004), dk, 0, 0.006, 0);
  const sc = grp(0, 0.06, 0.0); sc.rotation.x = -0.3; g.add(sc);
  add(sc, B(0.36, 0.1, 0.014, 0.006), dk, 0, 0, 0);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.345, 0.092), basic(0xffffff, { map: dashboardTexture() })); p.position.z = 0.0076; sc.add(p);
  add(g, B(0.3, 0.05, 0.01), dk, 0, 0.03, -0.035).rotation.x = 0.1;
  reg(g, [{ cat: 'Periféricos', name: 'Tela Touch', model: 'LCD XENEON EDGE 14,5"', price: 1289.22 }]);
  return g;
}
function buildEcho() {
  const g = new THREE.Group();
  add(g, new THREE.CylinderGeometry(0.05, 0.06, 0.04, 24), mat(0x1c1d21, 0.8), 0, 0.02, -0.01);
  const sc = grp(0, 0.1, 0.0); sc.rotation.x = -0.1; g.add(sc);
  add(sc, B(0.24, 0.15, 0.022, 0.012), mat(0x0d0e10, 0.4, 0.2), 0, 0, 0);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.13), basic(0xffffff, { map: echoTexture() })); p.position.z = 0.0115; sc.add(p);
  reg(g, [{ cat: 'Quarto', name: 'Alexa', model: 'Amazon Echo Show 11 (smart display Full HD 11")', price: 2199.0 }]);
  return g;
}
function buildLaptop() {
  const g = new THREE.Group();
  add(g, B(0.31, 0.016, 0.22, 0.008), mat(0x2c2d30, 0.3, 0.9), 0, 0.008, 0);
  add(g, new THREE.CircleGeometry(0.018, 24).rotateX(-Math.PI / 2), mat(0x777a80, 0.25, 0.9), 0, 0.0165, 0, false);
  reg(g, [{ cat: 'Máquinas', name: 'Notebook', model: 'MacBook Pro M5 Pro', price: 39797.8 }]);
  return g;
}
function buildQuest() {
  const g = new THREE.Group(); const wh = mat(0xf2f2f4, 0.35, 0.05);
  add(g, B(0.2, 0.1, 0.11, 0.035), wh, 0, 0.075, 0);
  add(g, B(0.17, 0.07, 0.015, 0.02), mat(0x0b0b0d, 0.2, 0.3), 0, 0.075, 0.056);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 28), wh); strap.position.set(0, 0.075, -0.1); strap.scale.set(1, 1, 1.2); strap.rotation.x = 0; strap.castShadow = true; g.add(strap);
  [-0.05, 0, 0.05].forEach((x) => add(g, new THREE.CylinderGeometry(0.006, 0.006, 0.004, 10), mat(0x111111), x, 0.075, 0.063).rotation.x = Math.PI / 2);
  add(g, B(0.2, 0.02, 0.1, 0.01), wh, 0, 0.01, 0);
  reg(g, [{ cat: 'Periféricos', name: 'VR', model: 'Oculus Quest 3', price: 4229.1 }]);
  return g;
}
function buildAirpods() {
  const g = new THREE.Group();
  add(g, B(0.06, 0.045, 0.05, 0.02), mat(0xfafafa, 0.3), 0, 0.0225, 0);
  reg(g, [{ cat: 'Periféricos', name: 'Fone de ouvido para o Mac', model: 'AirPods Pro 3', price: 2699.0 }]);
  return g;
}
function buildDeskMat() {
  const g = new THREE.Group();
  add(g, B(0.95, 0.004, 0.42, 0.001), mat(0x0d0d10, 0.85), 0, 0.002, 0, false);
  add(g, B(0.95, 0.0045, 0.002), rgb(basic(0xff0000), 0.5), 0, 0.002, 0.209, false);
  reg(g, [{ cat: 'Periféricos', name: 'Mousepad', model: 'Asus ROG NH04 ROG Moonstone', price: 1134.95 }]);
  return g;
}

/* ============================================================
   PC gamer (case com vidro)
   ============================================================ */
function buildPC() {
  const g = new THREE.Group(); const fans = [];
  const frame = mat(0x0d0d0f, 0.45, 0.6), dark = mat(0x08080a, 0.6, 0.3);
  const CW = 0.44, CH = 0.48, CD = 0.3;
  add(g, B(CW, 0.014, CD), frame, 0, 0.007, 0);                  // base
  add(g, B(CW, 0.014, CD), frame, 0, CH - 0.007, 0);             // topo
  add(g, B(0.014, CH, CD), frame, -CW / 2 + 0.007, CH / 2, 0);   // lateral esq
  add(g, B(0.014, CH, CD), frame, CW / 2 - 0.007, CH / 2, 0);    // lateral dir
  add(g, B(CW, CH, 0.012), dark, 0, CH / 2, -CD / 2 + 0.006);    // fundo
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => add(g, B(0.016, CH, 0.016), frame, sx * (CW / 2 - 0.004), CH / 2, sz * (CD / 2 - 0.004)));
  // placa-mãe
  add(g, B(0.28, 0.3, 0.008), mat(0x15161a, 0.4, 0.5), -0.06, 0.28, -CD / 2 + 0.016);
  add(g, B(0.1, 0.1, 0.01), mat(0x2a2c33, 0.35, 0.8), -0.06, 0.34, -CD / 2 + 0.024);                   // bloco do CPU
  const pump = add(g, new THREE.CylinderGeometry(0.036, 0.036, 0.02, 24), mat(0x0f1013, 0.4, 0.6), -0.06, 0.34, -CD / 2 + 0.04); pump.rotation.x = Math.PI / 2;
  const pr = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), rgb(basic(0x00e5ff), 0.2)); pr.position.set(-0.06, 0.34, -CD / 2 + 0.0505); g.add(pr);
  [0, 1, 2, 3].forEach((i) => add(g, B(0.008, 0.12, 0.014), rgb(basic(0xff2d95), 0.1 + i * 0.05), 0.01 + i * 0.011, 0.34, -CD / 2 + 0.026, false));  // RAM
  // GPU
  const gpu = add(g, B(0.32, 0.065, 0.13, 0.01), mat(0x0a0a0c, 0.35, 0.7), -0.03, 0.14, -0.015);
  add(g, B(0.3, 0.004, 0.003), rgb(basic(0xffffff), 0.4), -0.03, 0.1725, 0.056, false);
  [-0.1, -0.03, 0.04].forEach((x) => { const f = add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.004, 24), mat(0x16171a, 0.5, 0.5), x, 0.1725, -0.015); });
  // fonte
  add(g, B(0.4, 0.07, 0.26), mat(0x050506, 0.5, 0.4), 0, 0.055, 0);
  add(g, B(0.2, 0.006, 0.004), basic(0xb0b0b0), -0.1, 0.075, 0.131, false);
  // ventoinhas laterais (3)
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); f.position.set(0.16, 0.12 + i * 0.13, 0.02);
    const ringM = rgb(basic(0xffffff), i * 0.12);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.0045, 8, 40), ringM); f.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.003, 8, 32), ringM); f.add(ring2);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 16), dark); hub.rotation.x = Math.PI / 2; f.add(hub);
    const blades = new THREE.Group();
    for (let b = 0; b < 9; b++) { const bl = new THREE.Mesh(B(0.048, 0.016, 0.002), mat(0x101114, 0.5)); const a = (b / 9) * Math.PI * 2; bl.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0); bl.rotation.z = a + 0.5; blades.add(bl); }
    f.add(blades); fans.push(blades);
    const sq = add(f, B(0.12, 0.12, 0.006), mat(0x0a0a0c, 0.6), 0, 0, -0.004, false);
    g.add(f);
  }
  // radiador (topo)
  add(g, B(0.38, 0.026, 0.12), mat(0x0e0e10, 0.5, 0.4), -0.0, CH - 0.04, -0.0);
  // vidro frontal
  const gl = add(g, B(CW - 0.01, CH - 0.01, 0.004), mat(0x141820, 0.05, 0.6, { transparent: true, opacity: 0.14, depthWrite: false }), 0, CH / 2, CD / 2 - 0.002, false);
  gl.castShadow = false;
  // luzes
  const l1 = new THREE.PointLight(0x00e5ff, 2.2, 2.2, 2); l1.position.set(-0.05, 0.3, 0.1); g.add(l1);
  const l2 = new THREE.PointLight(0xff2d95, 1.8, 2.2, 2); l2.position.set(0.15, 0.2, 0.15); g.add(l2);
  rgbLights.push({ l: l1, off: 0 }, { l: l2, off: 0.5 });
  g.userData.fans = fans;
  const rows = [
    { cat: 'Hardware', name: 'Processador', model: 'Ryzen 9 9950X3D · 16 cores / 4.3GHz / 170W', price: 4299.99 },
    { cat: 'Hardware', name: 'Water Cooler', model: 'Nautilus 360 · 360mm', price: 705.99 },
    { cat: 'Hardware', name: 'Cooler', model: 'Acegeek Chain · kit com 5 unidades', price: 219.99 },
    { cat: 'Hardware', name: 'Memória RAM', model: 'Fury Beast · 2 × 32GB DDR5 5200MHz', price: 5799.98 },
    { cat: 'Hardware', name: 'Placa-mãe', model: 'ROG STRIX X870E-E GAMING WIFI', price: 4649.99 },
    { cat: 'Hardware', name: 'Armazenamento', model: 'SSD Kingston NV3 · 3 × 2TB NVMe 6000MB/s', price: 5264.67 },
    { cat: 'Hardware', name: 'Placa de vídeo', model: 'ASUS RTX 5090 ROG Astral · 32GB GDDR7', price: 32999.99 },
    { cat: 'Hardware', name: 'Gabinete', model: 'Rise Mode Galaxy Full Glass · Mid-Tower vidro preto', price: 554.99 },
    { cat: 'Hardware', name: 'Fonte', model: 'Seasonic Prime 1600W', price: 4999.99 },
  ];
  reg(g, rows, { cat: 'Hardware', name: 'PC Gamer', model: 'Ryzen 9 9950X3D · RTX 5090 · 64GB DDR5 · 6TB NVMe', price: rows.reduce((s, r) => s + r.price, 0) });
  return g;
}

/* ============================================================
   Cadeira Herman Miller (Embody)
   ============================================================ */
function buildChair() {
  const g = new THREE.Group();
  const frame = mat(0x2a2d30, 0.45, 0.35), seatM = mat(0x25282b, 0.8, 0.0), base = mat(0x3a3d41, 0.35, 0.7);
  add(g, B(0.5, 0.07, 0.48, 0.03), seatM, 0, 0.5, 0.04);
  add(g, B(0.22, 0.05, 0.2, 0.01), base, 0, 0.44, -0.02);
  add(g, new THREE.CylinderGeometry(0.03, 0.03, 0.32, 14), base, 0, 0.27, -0.02);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, ex = Math.cos(a) * 0.3, ez = Math.sin(a) * 0.3 - 0.02;
    rod(g, [0, 0.1, -0.02], [ex, 0.065, ez], 0.02, base);
    add(g, new THREE.SphereGeometry(0.03, 12, 10), mat(0x111111, 0.5), ex, 0.04, ez);
  }
  // encosto estilo coluna
  add(g, B(0.035, 0.75, 0.045, 0.01), frame, 0, 0.9, -0.25).rotation.x = -0.12;
  for (let i = 0; i < 30; i++) {
    const t = i / 29, y = 0.6 + t * 0.7, w = 0.46 - Math.abs(t - 0.45) * 0.1, zz = -0.25 - t * 0.09;
    const b = add(g, B(w, 0.014, 0.02, 0.006), frame, 0, y - 0.05, zz + 0.04); b.rotation.x = -0.12;
  }
  [-0.235, 0.235].forEach((x) => { const r = add(g, B(0.022, 0.72, 0.02, 0.008), frame, x, 0.9, -0.29); r.rotation.x = -0.12; });
  add(g, B(0.13, 0.5, 0.035, 0.012), mat(0x34373a, 0.6), 0, 0.88, -0.23).rotation.x = -0.12;
  // braços
  [-0.29, 0.29].forEach((x) => { add(g, B(0.025, 0.2, 0.03), frame, x, 0.62, 0.04); add(g, B(0.055, 0.03, 0.28, 0.012), mat(0x1c1d20, 0.7), x, 0.73, 0.04); });
  reg(g, [{ cat: 'Quarto', name: 'Cadeira', model: 'Herman Miller (Embody)', price: 16790.05 }]);
  return g;
}

/* ============================================================
   Console, TV, geladeira etc.
   ============================================================ */
function buildBench() {
  const g = new THREE.Group(); const bk = mat(0x0c0c0e, 0.4, 0.5);
  add(g, B(1.15, 0.04, 0.38, 0.008), bk, 0, 0.4, 0);
  add(g, B(1.1, 0.2, 0.36, 0.008), mat(0x111114, 0.55, 0.3), 0, 0.28, 0);
  [[-0.5, -0.15], [0.5, -0.15], [-0.5, 0.15], [0.5, 0.15]].forEach(([x, z]) => add(g, B(0.04, 0.16, 0.04), bk, x, 0.08, z));
  const strip = add(g, B(1.0, 0.008, 0.02), rgbWarm, 0, 0.175, 0.18, false);
  const l = new THREE.PointLight(0xff7a1a, 2.0, 2.5, 2); l.position.set(0, 0.12, 0.25); g.add(l);
  g.userData.warm = l;
  return g;
}
const rgbWarm = basic(0xff8a22);
function buildPS5() {
  const g = new THREE.Group();
  const wh = mat(0xf2f3f5, 0.3, 0.05), bk = mat(0x0a0a0c, 0.3, 0.2);
  add(g, B(0.1, 0.4, 0.26, 0.03), wh, 0, 0.2, 0);
  add(g, B(0.1, 0.4, 0.26, 0.03), wh, 0, 0.2, 0);
  add(g, B(0.062, 0.37, 0.24, 0.02), bk, 0, 0.2, 0);
  add(g, B(0.002, 0.3, 0.001), basic(0x66aaff), 0.052, 0.2, 0.1, false);
  add(g, B(0.16, 0.012, 0.22, 0.004), mat(0xe8e8ea, 0.4), 0, 0.006, 0);
  reg(g, [{ cat: 'Máquinas', name: 'Console', model: 'PS5 Pro 2TB', price: 6786.6 }]);
  return g;
}
function buildXbox() {
  const g = new THREE.Group();
  add(g, B(0.155, 0.3, 0.155, 0.006), mat(0x0a0a0b, 0.45, 0.2), 0, 0.15, 0);
  add(g, new THREE.CircleGeometry(0.06, 32).rotateX(-Math.PI / 2), mat(0x060606, 0.5, 0.3), 0, 0.3005, 0, false);
  add(g, B(0.1, 0.002, 0.04), mat(0x030303, 0.8), 0, 0.3, 0.03, false);
  reg(g, [{ cat: 'Máquinas', name: 'Console', model: 'Xbox Series X', price: 4599.0 }]);
  return g;
}
function buildController(white = true) {
  const g = new THREE.Group();
  const c = white ? 0xf4f4f6 : 0x0d0d0f;
  add(g, B(0.15, 0.04, 0.095, 0.02), mat(c, 0.4, 0.05), 0, 0.02, 0);
  [-1, 1].forEach((s) => { add(g, B(0.045, 0.04, 0.085, 0.02), mat(c, 0.4, 0.05), s * 0.052, 0.018, 0.03); add(g, new THREE.CylinderGeometry(0.011, 0.011, 0.01, 12), mat(0x111, 0.6), s * 0.025, 0.045, 0.008); });
  if (white) add(g, B(0.06, 0.002, 0.012), basic(0x3d7bff), 0, 0.041, -0.03, false);
  return g;
}
function buildTV() {
  const g = new THREE.Group();
  const w = 1.43, h = 0.805;
  add(g, B(w + 0.016, h + 0.016, 0.03, 0.004), mat(0x050506, 0.3, 0.5), 0, 0, 0);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: nebulaTexture() })); scr.position.z = 0.0155; g.add(scr);
  const l = new THREE.PointLight(0xff8a3a, 4.5, 4.5, 2); l.position.set(0, -0.1, 0.55); g.add(l);
  g.userData.tvLight = l;
  reg(g, [{ cat: 'Quarto', name: 'Televisão', model: 'Samsung Neo QLED 65"', price: 5034.05 }]);
  return g;
}
function buildFridge() {
  const g = new THREE.Group();
  const bk = mat(0x08080a, 0.12, 0.55);
  add(g, B(0.5, 0.62, 0.5, 0.045), bk, 0, 0.5, 0);
  add(g, B(0.46, 0.002, 0.002), mat(0x000000, 0.6), 0, 0.64, 0.251, false);
  add(g, B(0.012, 0.26, 0.016, 0.005), mat(0xcfd3d8, 0.25, 0.9), -0.18, 0.62, 0.262);
  add(g, B(0.08, 0.012, 0.002), mat(0xaaaaaa, 0.3, 0.8), 0.12, 0.74, 0.252, false);
  [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(([x, z]) => {
    const t = Math.sign(x), u = Math.sign(z);
    rod(g, [x * 0.9, 0.2, z * 0.9], [x * 1.25, 0.0, z * 1.25], 0.011, mat(0xb0b4b8, 0.3, 0.9));
  });
  reg(g, [{ cat: 'Quarto', name: 'FrigoBar', model: 'Frigobar Brastemp Retrô 76 Litros Classic Black 110V', price: 1609.3 }]);
  return g;
}
function buildAC() {
  const g = new THREE.Group();
  add(g, B(0.82, 0.26, 0.2, 0.05), mat(0xb9b9bd, 0.4, 0.05), 0, 0, 0);
  add(g, B(0.72, 0.012, 0.05), mat(0x8c8c90, 0.6), 0, -0.1, 0.095, false);
  add(g, B(0.14, 0.012, 0.002), basic(0x4cff9a), 0.3, 0.02, 0.1, false);
  reg(g, [{ cat: 'Quarto', name: 'Ar condicionado', model: 'Prime Air Inverter 9000 BTUs Frio 9FC 220V', price: 1749.9 }]);
  return g;
}
function buildBeanbag() {
  const pts = [[0.0, 0.0], [0.3, 0.0], [0.48, 0.07], [0.56, 0.2], [0.52, 0.34], [0.38, 0.43], [0.2, 0.42], [0.08, 0.34], [0.0, 0.31]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 48);
  const m = new THREE.Mesh(geo, mat(0x1b1b1e, 1, 0, { bumpMap: noiseTexture([8, 4], 128, 120), bumpScale: 1.2, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m);
  reg(g, [{ cat: 'Quarto', name: 'Puff', model: 'Puff Redondo Gigante Suede', price: 79.9 }]);
  return g;
}
function buildFoamInfo() {
  const g = new THREE.Group(); g.position.set(0, 1.3, Z0 + 0.04);
  reg(g, [{ cat: 'Quarto', name: 'Espuma Acústica', model: '50 unidades de espuma acústica à prova de som', price: 299.91 }]);
  return g;
}

/* ============================================================
   Rig de sim racing + pedalboard
   ============================================================ */
function buildRig() {
  const g = new THREE.Group();
  const alu = mat(0x141517, 0.5, 0.75), blk = mat(0x0b0b0d, 0.7, 0.2);
  [-0.3, 0.3].forEach((x) => add(g, B(0.045, 0.045, 2.2), alu, x, 0.03, -0.15));
  [-1.2, -0.55, 0.0, 0.8].forEach((z) => add(g, B(0.66, 0.045, 0.045), alu, 0, 0.03, z));
  [-0.2, 0.2].forEach((x) => { add(g, B(0.045, 0.045, 0.7), alu, x, 0.1, 0.45); [0.15, 0.75].forEach((z) => add(g, B(0.045, 0.08, 0.045), alu, x, 0.065, z)); });
  // suporte do volante
  [-0.26, 0.26].forEach((x) => add(g, B(0.045, 0.92, 0.045), alu, x, 0.46, -0.6));
  add(g, B(0.6, 0.045, 0.045), alu, 0, 0.92, -0.6);
  add(g, B(0.2, 0.17, 0.16, 0.02), blk, 0, 0.99, -0.52);
  rod(g, [0, 0.99, -0.5], [0, 1.05, -0.4], 0.035, blk);
  // volante (formula)
  const w = grp(0, 1.06, -0.37); w.rotation.x = -0.42; g.add(w);
  const rub = mat(0x0a0a0b, 0.9);
  add(w, B(0.26, 0.12, 0.04, 0.02), mat(0x141417, 0.3, 0.6), 0, 0, 0);
  [-1, 1].forEach((s) => add(w, B(0.07, 0.17, 0.05, 0.03), rub, s * 0.16, -0.01, 0));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), basic(0x46ff9a)); scr.position.set(0, 0.015, 0.0205); w.add(scr);
  [-0.07, 0.07].forEach((x) => [-0.035].forEach((y) => add(w, new THREE.SphereGeometry(0.008, 8, 8), basic(pick([0xff3b3b, 0x3bbfff, 0xffd23b])), x, y, 0.022, false)));
  add(w, B(0.14, 0.006, 0.004), rgb(basic(0xffffff), 0.2), 0, 0.055, 0.021, false);
  // pedais
  const pd = grp(0, 0.1, -0.95); pd.rotation.x = 0.7; g.add(pd);
  add(pd, B(0.5, 0.014, 0.34), blk, 0, 0, 0);
  [-0.14, 0, 0.14].forEach((x, i) => { const p = add(pd, B(0.065, 0.012, i === 1 ? 0.1 : 0.14, 0.003), mat(0x2c2f34, 0.35, 0.8), x, 0.06, 0.02); p.rotation.x = -0.35; add(pd, B(0.02, 0.06, 0.02), blk, x, 0.03, -0.06); });
  // assento tipo concha
  const seat = grp(0, 0, 0.5); g.add(seat);
  const sd = mat(0x111114, 1, 0, { bumpMap: noiseTexture([4, 4], 128, 140), bumpScale: 0.8 });
  add(seat, B(0.56, 0.08, 0.5, 0.04), sd, 0, 0.27, 0);
  const bk = add(seat, B(0.5, 0.74, 0.1, 0.05), sd, 0, 0.66, 0.28); bk.rotation.x = 0.22;
  [-1, 1].forEach((s) => { const sb = add(seat, B(0.09, 0.6, 0.26, 0.04), sd, s * 0.28, 0.64, 0.17); sb.rotation.x = 0.22; sb.rotation.z = s * -0.12; add(seat, B(0.1, 0.14, 0.4, 0.04), sd, s * 0.3, 0.33, -0.0); });
  add(seat, B(0.3, 0.2, 0.1, 0.05), sd, 0, 1.08, 0.37).rotation.x = 0.22;
  add(seat, B(0.5, 0.18, 0.5), alu, 0, 0.17, 0);
  [-0.12, 0.12].forEach((x) => { const s = add(seat, B(0.055, 0.02, 0.012, 0.005), mat(0x000000, 1), x, 0.9, 0.32); s.rotation.x = 0.22; });
  // monitor ultrawide desligado
  const mon = buildMonitor({ width: 1.05, height: 0.34, R: 1.4, screenMat: new THREE.MeshStandardMaterial({ map: rigScreenTexture(), side: THREE.BackSide, roughness: 0.15, metalness: 0.4, color: 0x555a60 }) });
  mon.position.set(0, 0.8, -1.1); g.add(mon);
  [-0.4, 0.4].forEach((x) => add(g, B(0.045, 0.8, 0.045), alu, x, 0.4, -1.2));
  add(g, B(0.9, 0.045, 0.045), alu, 0, 0.78, -1.2);
  reg(g, [{ cat: 'Quarto', name: 'Cockpit de simulador', model: 'Rig de alumínio · banco concha, volante, pedais e monitor (item da imagem de referência, fora da lista)', price: null }]);
  return g;
}
function buildPedalboard() {
  const g = new THREE.Group();
  const board = grp(0, 0.0, 0); g.add(board);
  add(board, B(0.78, 0.03, 0.44, 0.006), mat(0x0e0e10, 0.6, 0.3), 0, 0.015, 0);
  const tilt = grp(0, 0.03, 0); tilt.rotation.x = 0.22; g.add(tilt);
  add(tilt, B(0.78, 0.012, 0.44, 0.004), mat(0x151518, 0.5, 0.4), 0, 0.006, 0);
  const cols = [0x1fa89a, 0x47b34a, 0x2b78d6, 0xd13a8a, 0xe8872a, 0x7a49c9, 0xd9d9d9, 0xdf3b3b, 0x16807a, 0x333333];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) {
    const w = rnd(0.07, 0.09), d = rnd(0.09, 0.12), col = pick(cols);
    const x = -0.31 + c * 0.125 + rnd(-0.01, 0.01), z = r === 0 ? -0.11 : 0.1;
    add(tilt, B(w, 0.04, d, 0.006), mat(col, 0.45, 0.35), x, 0.03, z);
    add(tilt, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), mat(0xeeeeee, 0.4, 0.8), x - 0.02, 0.056, z - 0.03);
    add(tilt, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), mat(0xeeeeee, 0.4, 0.8), x + 0.02, 0.056, z - 0.03);
    add(tilt, new THREE.CylinderGeometry(0.014, 0.014, 0.008, 12), mat(0x222222, 0.5, 0.6), x, 0.054, z + 0.02);
    add(tilt, new THREE.SphereGeometry(0.005, 8, 8), basic(0xff3030), x, 0.052, z + 0.043, false);
  }
  reg(g, [{ cat: 'Periféricos', name: 'Pedal Board', model: 'Felipe Eubank', price: 25000.0 }]);
  return g;
}
function cable(points, r = 0.006, color = 0x0a0a0a) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, r, 6), mat(color, 0.7));
  m.castShadow = true; scene.add(m); return m;
}

/* ============================================================
   Montagem da cena
   ============================================================ */
const items = {};
const desk = buildDesk(); scene.add(desk); items.desk = desk;
const dk = 0.76;
// monitor ultrawide principal
const mon = buildMonitor({ width: 1.2, height: 0.36, R: 1.0, texture: galaxyTexture() });
mon.position.set(-1.7, dk, -1.88); mon.rotation.y = 0.32; scene.add(mon);
reg(mon, [{ cat: 'Periféricos', name: 'Monitor', model: 'Samsung Odyssey OLED G9 49" DQHD 240Hz', price: 11999.99 }]);
const monLight = new THREE.PointLight(0x7f7bff, 3.5, 3.5, 2); monLight.position.set(-1.55, 1.1, -1.1); scene.add(monLight);
const deskMat = buildDeskMat(); deskMat.position.set(-1.45, dk, -1.45); deskMat.rotation.y = 0.32; scene.add(deskMat);
const kb = buildKeyboard(); kb.position.set(-1.5, dk + 0.004, -1.5); kb.rotation.y = 0.32; scene.add(kb);
const mouse = buildMouse(); mouse.position.set(-1.12, dk + 0.004, -1.4); mouse.rotation.y = 0.5; scene.add(mouse);
const hs = buildHeadset(); hs.position.set(-2.38, dk, -1.5); hs.rotation.y = 0.9; scene.add(hs);
const xe = buildXeneon(); xe.position.set(-2.0, dk, -1.55); xe.rotation.y = 0.45; scene.add(xe);
const echo = buildEcho(); echo.position.set(-0.95, dk, -1.62); echo.rotation.y = -0.3; scene.add(echo);
const iface = buildInterface(); iface.position.set(-1.1, dk, -1.85); iface.rotation.y = -0.25; scene.add(iface);
const pc = buildPC(); pc.position.set(-0.55, dk, -1.78); scene.add(pc);
scene.add(buildMicArm());
const lap = buildLaptop(); lap.position.set(-2.12, dk, 0.35); lap.rotation.y = 0.12; scene.add(lap);
const quest = buildQuest(); quest.position.set(-2.2, dk, -0.4); quest.rotation.y = Math.PI / 2 - 0.15; scene.add(quest);
const pods = buildAirpods(); pods.position.set(-2.15, dk, 0.7); pods.rotation.y = 0.3; scene.add(pods);

const chair = buildChair(); chair.position.set(-1.35, 0, -0.75); chair.rotation.y = Math.PI + 0.35 + 0.0; scene.add(chair);
// (a cadeira foi modelada com a frente em +z: gira para olhar a mesa)
chair.rotation.y = Math.PI * 0 + 0.0; // ajustada abaixo
chair.rotation.y = Math.PI + 0.0 + 0.35;
chair.scale.setScalar(1);

const bench = buildBench(); bench.position.set(0.3, 0, -1.9); scene.add(bench);
const ps5 = buildPS5(); ps5.position.set(-0.05, 0.42, -1.9); scene.add(ps5);
const xbox = buildXbox(); xbox.position.set(0.42, 0.42, -1.9); scene.add(xbox);
const ctrl1 = buildController(true); ctrl1.position.set(0.1, 0.42, -1.82); ctrl1.rotation.y = 0.5; scene.add(ctrl1);
reg(ctrl1, [{ cat: 'Periféricos', name: 'Controle', model: 'DualSense Edge PS5 sem fio', price: 1249.0 }]);
const ctrl2 = buildController(false); ctrl2.position.set(0.7, 0.42, -1.82); ctrl2.rotation.y = -0.4; scene.add(ctrl2);
const tv = buildTV(); tv.position.set(0.58, 1.3, Z0 + 0.02); scene.add(tv);
const fridge = buildFridge(); fridge.position.set(1.28, 0.0, -1.82); fridge.scale.setScalar(1); scene.add(fridge);
const ac = buildAC(); ac.position.set(1.7, 2.35, Z0 + 0.1); scene.add(ac);
const bean = buildBeanbag(); bean.position.set(0.62, 0, -0.55); bean.rotation.y = 0.8; scene.add(bean);
const rig = buildRig(); rig.position.set(1.85, 0, -0.15); rig.rotation.y = 0.0; scene.add(rig);
const pb = buildPedalboard(); pb.position.set(1.0, 0, 0.75); pb.rotation.y = 0.55; scene.add(pb);
cable([[1.2, 0.03, 0.62], [1.4, 0.0, 0.5], [1.55, 0.0, 0.7], [1.7, 0.01, 0.4], [1.85, 0.0, 0.5], [1.85, 0.12, 0.7]], 0.007);
cable([[1.28, 0.02, -1.5], [1.4, 0.0, -1.2], [1.6, 0.0, -0.9], [1.85, 0.0, -1.0]], 0.006);
// espuma acústica (item de inventário ancorado na parede)
{ const f = buildFoamInfo(); f.position.set(-2.4, 1.6, -2.0); scene.add(f); items.foam = f; }

// sombras de contato
blob(-1.35, -0.75, 0.9, 0.9, 0.7); blob(0.62, -0.55, 1.4, 1.4, 0.9); blob(1.28, -1.82, 0.8, 0.8, 0.8);
blob(0.3, -1.9, 1.5, 0.7, 0.8); blob(1.85, -0.15, 1.1, 2.4, 0.55); blob(1.0, 0.75, 1.0, 0.7, 0.6, 0.55);
blob(-0.3, -1.7, 0.4, 0.9, 0.6); blob(-2.1, 0.85, 0.9, 0.4, 0.6); blob(-1.4, -1.0, 2.8, 2.2, 0.35);

/* ============================================================
   Pós-processamento
   ============================================================ */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.45, 0.5, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ============================================================
   Câmera / presets / UI
   ============================================================ */
const PRESETS = {
  geral: { p: [0.2, 1.45, 3.4], t: [0.15, 1.05, -1.6] },
  setup: { p: [-0.7, 1.4, 0.0], t: [-1.55, 0.95, -1.8] },
  tv: { p: [0.6, 1.2, 0.9], t: [0.55, 0.95, -2.0] },
  rig: { p: [0.5, 1.35, 1.5], t: [1.85, 0.7, -0.3] },
  topo: { p: [0.0, 7.2, 1.0], t: [0, 0, -0.35] },
};
let fly = null;
function flyTo(p, t, dur = 1.3) {
  fly = { t0: performance.now(), dur: dur * 1000, p0: camera.position.clone(), t0v: controls.target.clone(), p1: new THREE.Vector3(...p), t1: new THREE.Vector3(...t) };
}
function setPreset(name, instant) {
  const pr = PRESETS[name]; if (!pr) return;
  if (instant) { camera.position.set(...pr.p); controls.target.set(...pr.t); controls.update(); } else flyTo(pr.p, pr.t);
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === name));
}
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const brl = (v) => (v == null ? 'fora da lista' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));

// painel de inventário
const cats = ['Hardware', 'Máquinas', 'Periféricos', 'Quarto'];
const listEl = document.getElementById('list');
const seen = new Set();
let grandTotal = 0;
cats.forEach((cat) => {
  const rows = inventory.filter((r) => r.cat === cat);
  const total = rows.reduce((s, r) => s + (r.price || 0), 0); grandTotal += total;
  const h = document.createElement('div'); h.className = 'cat'; h.innerHTML = `<span>${cat === 'Hardware' ? 'Hardware (dentro do PC)' : cat === 'Máquinas' ? 'Máquinas separadas' : cat === 'Quarto' ? 'Quarto em si' : cat}</span><b>${brl(total)}</b>`;
  listEl.appendChild(h);
  rows.forEach((r) => {
    const d = document.createElement('button'); d.className = 'row';
    d.innerHTML = `<span class="n">${r.name}<small>${r.model}</small></span><span class="p">${r.price == null ? '—' : brl(r.price)}</span>`;
    d.onclick = () => { focusObject(r.obj); select(r.obj); if (innerWidth < 760) document.body.classList.remove('panel'); };
    listEl.appendChild(d);
  });
});
document.getElementById('total').textContent = brl(grandTotal);

const hl = new THREE.BoxHelper(new THREE.Object3D(), 0xffd24a); hl.visible = false; hl.material.depthTest = false; hl.renderOrder = 999; scene.add(hl);
let selected = null;
const card = document.getElementById('card');
function select(obj) {
  selected = obj;
  if (!obj) { hl.visible = false; card.classList.remove('show'); return; }
  hl.setFromObject(obj); hl.visible = true;
  const o = obj.userData.over;
  card.innerHTML = `<i>${o.cat}</i><h3>${o.name}</h3><p>${o.model}</p><b>${brl(o.price)}</b>`;
  card.classList.add('show');
}
function focusObject(obj) {
  const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const dist = Math.max(0.9, Math.max(s.x, s.y, s.z) * 2.1 + 0.5);
  const dir = camera.position.clone().sub(c); dir.y = Math.max(dir.y, 0.15 * dir.length()); dir.normalize();
  const target = c.clone(); const pos = c.clone().addScaledVector(dir, dist);
  pos.x = THREE.MathUtils.clamp(pos.x, X0 + 0.2, X1 - 0.2); pos.z = Math.min(pos.z, Z1 + 3); pos.y = THREE.MathUtils.clamp(pos.y, 0.3, H - 0.1);
  flyTo(pos.toArray(), target.toArray(), 1.1);
}
document.querySelectorAll('[data-cam]').forEach((b) => (b.onclick = () => setPreset(b.dataset.cam)));
document.getElementById('toggle').onclick = () => document.body.classList.toggle('panel');
let rgbOn = true, dayOn = true;
document.getElementById('rgb').onclick = (e) => { rgbOn = !rgbOn; e.currentTarget.classList.toggle('on', rgbOn); };
document.getElementById('day').onclick = (e) => {
  dayOn = !dayOn; e.currentTarget.classList.toggle('on', dayOn);
  sun.intensity = dayOn ? 2.6 : 0; winLight.intensity = dayOn ? 6 : 0; fill.intensity = dayOn ? 3.2 : 1.0;
  scene.environmentIntensity = dayOn ? 0.28 : 0.08;
};

// picking
const ray = new THREE.Raycaster(), mouseV = new THREE.Vector2();
const tip = document.getElementById('tip');
function pickAt(ev) {
  const r = renderer.domElement.getBoundingClientRect();
  mouseV.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouseV, camera);
  const hits = ray.intersectObjects(scene.children, true);
  for (const h of hits) {
    if (h.object.isInstancedMesh && false) continue;
    let o = h.object; while (o && !o.userData.rows) o = o.parent;
    if (o) return o;
    if (h.object.material && h.object.material.transparent && h.object.material.opacity < 0.5) continue;
    break;
  }
  return null;
}
let moved = 0, downPos = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downPos = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downPos || Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]) > 5) return;
  const o = pickAt(e); select(o);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) { tip.style.opacity = 0; return; }
  const o = pickAt(e);
  renderer.domElement.style.cursor = o ? 'pointer' : 'grab';
  if (o) { const d = o.userData.over; tip.textContent = d.name + (d.price != null ? ' · ' + brl(d.price) : ''); tip.style.opacity = 1; tip.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 14}px)`; } else tip.style.opacity = 0;
});

/* ============================================================
   Loop
   ============================================================ */
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
  bloom.resolution.set(w, h);
  if (w / h < 1) camera.fov = 70; else camera.fov = 52; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const tmpC = new THREE.Color();
const clock = new THREE.Clock();
function animate() {
  const t = clock.getElapsedTime(), dt = Math.min(clock.getDelta(), 0.05);
  if (fly) {
    const k = Math.min(1, (performance.now() - fly.t0) / fly.dur), e = ease(k);
    camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0v, fly.t1, e);
    if (k >= 1) fly = null;
  }
  controls.update();
  // RGB
  rgbMats.forEach(({ m, off }) => { if (rgbOn) m.color.setHSL((t * 0.12 + off) % 1, 1, 0.55); else m.color.setHSL(0, 0, 0.12); });
  rgbLights.forEach(({ l, off }) => { if (rgbOn) { l.color.setHSL((t * 0.12 + off) % 1, 1, 0.55); l.intensity = 2.0; } else l.intensity = 0.2; });
  pc.userData.fans.forEach((f, i) => { f.rotation.z = t * (2.2 + i * 0.2); });
  // teclado
  const gl = kb.userData.keyGlow, cols = kb.userData.cols, rows = kb.userData.rows;
  for (let i = 0; i < rows * cols; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    if (rgbOn) tmpC.setHSL((t * 0.2 + c * 0.045 + r * 0.02) % 1, 1, 0.5); else tmpC.setHSL(0, 0, 0.1);
    gl.setColorAt(i, tmpC);
  }
  gl.instanceColor.needsUpdate = true;
  // TV pulsa levemente
  tv.userData.tvLight.intensity = 4.2 + Math.sin(t * 1.3) * 0.5;
  monLight.intensity = 3.3 + Math.sin(t * 0.9) * 0.3;
  if (selected && hl.visible) { hl.setFromObject(selected); hl.material.opacity = 1; }
  composer.render();
  requestAnimationFrame(animate);
  if (!window.__ready) window.__ready = true;
}
const q = new URLSearchParams(location.search);
setPreset(q.get('cam') || 'geral', true);
if (q.get('night')) document.getElementById('day').click();
animate();
