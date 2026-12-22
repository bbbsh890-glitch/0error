import * as THREE from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';
import { EffectComposer } from './addons/postprocessing/EffectComposer.js';
import { RenderPass } from './addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './addons/postprocessing/OutputPass.js';

const host = document.querySelector('.hx');
const canvas = document.getElementById('hx3d');
const label = document.querySelector('.hx-read');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { canvas.remove(); throw e; }
host.classList.add('gl');
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const BG = 0x0a0c0d;
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.FogExp2(BG, 0.032);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

const camera = new THREE.PerspectiveCamera(28, 1, 0.3, 200);

// ---------------- procedural textures (subtle wear so metal doesn't look like plastic) ----------------
function noiseTex(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); const img = x.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const v = fn(i % size, (i / size) | 0); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const brushedRough = noiseTex(256, (x, y) => 110 + ((Math.sin(y * 0.9 + rnd() * 2) * 18) | 0) + ((rnd() * 30) | 0));
brushedRough.repeat.set(1, 6);
const floorRough = noiseTex(512, () => 70 + ((rnd() * 60) | 0));
floorRough.repeat.set(10, 10);

// ---------------- materials ----------------
const M = {
  steel: new THREE.MeshStandardMaterial({ color: 0xb9c2c6, metalness: 1, roughness: 0.42, roughnessMap: brushedRough }),
  steelD: new THREE.MeshStandardMaterial({ color: 0x737d82, metalness: 1, roughness: 0.5, roughnessMap: brushedRough }),
  clad: new THREE.MeshStandardMaterial({ color: 0xc8ccce, metalness: 0.75, roughness: 0.35 }),
  paintGrey: new THREE.MeshStandardMaterial({ color: 0x8d9497, metalness: 0.2, roughness: 0.55 }),
  paintDark: new THREE.MeshStandardMaterial({ color: 0x2a2f32, metalness: 0.3, roughness: 0.6 }),
  motor: new THREE.MeshStandardMaterial({ color: 0x2f4a63, metalness: 0.35, roughness: 0.45 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x2c5c8c, metalness: 0.2, roughness: 0.5 }),
  green: new THREE.MeshStandardMaterial({ color: 0x3d7350, metalness: 0.2, roughness: 0.5 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0x8f7424, metalness: 0.2, roughness: 0.65 }),
  black: new THREE.MeshStandardMaterial({ color: 0x111416, metalness: 0.4, roughness: 0.5 }),
  floor: new THREE.MeshStandardMaterial({ color: 0x3a4043, metalness: 0.05, roughness: 0.32, roughnessMap: floorRough }),
  line: new THREE.MeshStandardMaterial({ color: 0xc99a1a, roughness: 0.7 }),
  screen: new THREE.MeshBasicMaterial({ color: 0x38e0cf }),
};
const MINT = new THREE.Color(0x38e0cf), RED = new THREE.Color(0xff3b2f);

const plant = new THREE.Group(); scene.add(plant);
const shadowy = m => { m.castShadow = true; m.receiveShadow = true; return m; };
const add = (geo, mat, x = 0, y = 0, z = 0, parent = plant) => { const m = shadowy(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); parent.add(m); return m; };
const cyl = (r, h, s = 32) => new THREE.CylinderGeometry(r, r, h, s);

// ---------------- floor / building ----------------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), M.floor);
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
// painted safety lines around equipment zones
function zone(x, z, w, d) {
  const t = 0.09;
  [[x, z - d / 2, w, t], [x, z + d / 2, w, t], [x - w / 2, z, t, d], [x + w / 2, z, t, d]].forEach(([px, pz, sw, sd]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), M.line); m.rotation.x = -Math.PI / 2; m.position.set(px, 0.005, pz); plant.add(m);
  });
}
// building columns
for (let i = -3; i <= 3; i++) {
  add(new THREE.BoxGeometry(0.45, 11, 0.45), M.paintGrey, i * 6, 5.5, -8.5);
}

// ---------------- equipment builders ----------------
function vesselGeo(R, H, dome = 0.36) {
  const p = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI / 2; p.push(new THREE.Vector2(Math.sin(a) * R, -R * dome * Math.cos(a))); }
  p.push(new THREE.Vector2(R, H));
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI / 2; p.push(new THREE.Vector2(Math.cos(a) * R, H + R * dome * Math.sin(a))); }
  return new THREE.LatheGeometry(p, 96);
}
const sensors = []; // {pos: Vector3, name}
function sensorAt(parent, x, y, z, name) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  const box = shadowy(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), M.black)); g.add(box);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), new THREE.MeshBasicMaterial({ color: MINT.clone().multiplyScalar(3) }));
  led.position.set(0, 0.04, 0.045); g.add(led);
  const s = { g, led, name, flash: 0, hot: false }; sensors.push(s); return s;
}

function bioreactor(x, z, R, H, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  const y0 = 0.9;
  add(vesselGeo(R, H), M.steel, 0, y0, 0, g);
  [0.3, H * 0.4, H * 0.75].forEach(y => { const b = add(new THREE.TorusGeometry(R + 0.015, 0.03, 8, 96), M.steelD, 0, y0 + y, 0, g); b.rotation.x = Math.PI / 2; });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.6; add(cyl(0.05, y0 + 0.2, 12), M.steelD, Math.cos(a) * (R - 0.1), (y0 + 0.2) / 2, Math.sin(a) * (R - 0.1), g); }
  const top = y0 + H + R * 0.36;
  add(cyl(0.22, 0.55), M.motor, 0, top + 0.3, 0, g);
  add(cyl(0.16, 0.14), M.steelD, 0, top + 0.63, 0, g);
  [[R * 0.5, 0.2], [-R * 0.4, R * 0.4], [0, -R * 0.55]].forEach(([nx, nz]) => { add(cyl(0.06, 0.35, 16), M.steel, nx, top - 0.05, nz, g); add(cyl(0.11, 0.04, 20), M.steelD, nx, top + 0.13, nz, g); });
  const port = add(cyl(0.15, 0.08, 24), M.steelD, 0, y0 + H * 0.6, R + 0.02, g); port.rotation.x = Math.PI / 2;
  sensorAt(g, R * 0.7, y0 + H * 0.5, R * 0.75, name);
  zone(x, z, R * 2 + 1.2, R * 2 + 1.2);
  return g;
}

function horizontalTank(x, z, L, R, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  const body = add(new THREE.CapsuleGeometry(R, L, 12, 48), M.clad, 0, R + 0.7, 0, g); body.rotation.z = Math.PI / 2;
  for (let i = -2; i <= 2; i++) { const r = add(new THREE.TorusGeometry(R + 0.012, 0.018, 6, 64), M.steelD, i * L / 5, R + 0.7, 0, g); r.rotation.y = Math.PI / 2; }
  [-L / 3, L / 3].forEach(sx => add(new THREE.BoxGeometry(0.25, R + 0.7, R * 1.5), M.paintDark, sx, (R + 0.7) / 2, 0, g));
  add(cyl(0.07, 0.5, 16), M.steel, L * 0.2, 2 * R + 0.95, 0, g);
  sensorAt(g, -L * 0.25, R + 0.7, R + 0.04, name);
  zone(x, z, L + 2 * R + 1, 2 * R + 1);
}

function filterCluster(x, z, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  add(new THREE.BoxGeometry(1.8, 0.08, 0.8), M.steelD, 0, 0.5, 0, g);
  for (let i = 0; i < 4; i++) add(cyl(0.035, 0.5, 8), M.steelD, (i % 2 ? 0.8 : -0.8), 0.25, (i < 2 ? 0.35 : -0.35), g);
  for (let i = 0; i < 3; i++) {
    const fx = -0.55 + i * 0.55;
    add(cyl(0.17, 1.1, 28), M.steel, fx, 1.1, 0, g);
    add(cyl(0.2, 0.06, 28), M.steelD, fx, 1.68, 0, g);
    add(new THREE.SphereGeometry(0.17, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.steel, fx, 1.71, 0, g);
    add(cyl(0.03, 0.25, 8), M.black, fx + 0.1, 1.95, 0, g);
  }
  add(cyl(0.05, 1.6, 16), M.steel, 0, 1.2, 0.3, g).rotation.z = Math.PI / 2;
  sensorAt(g, 0.55, 1.2, 0.2, name);
  zone(x, z, 2.6, 1.6);
}

const spinners = []; // {obj, speed, target}
function pumpSkid(x, z, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  add(new THREE.BoxGeometry(2.8, 0.18, 1.6), M.paintDark, 0, 0.09, 0, g);
  [-0.4, 0.4].forEach((pz, k) => {
    add(cyl(0.22, 0.6, 28), M.motor, -0.55, 0.45, pz, g).rotation.z = Math.PI / 2;
    for (let f = 0; f < 10; f++) add(new THREE.BoxGeometry(0.5, 0.02, 0.48), M.motor, -0.55, 0.45, pz, g).rotation.x = f * Math.PI / 10;
    const coupling = add(cyl(0.08, 0.22, 16), M.yellow, -0.1, 0.45, pz, g); coupling.rotation.z = Math.PI / 2;
    const shaft = new THREE.Group(); shaft.position.set(-0.1, 0.45, pz); g.add(shaft);
    const key = add(new THREE.BoxGeometry(0.24, 0.03, 0.17), M.black, 0, 0, 0, shaft);
    spinners.push({ obj: shaft, axis: 'x', speed: 14, base: 14 });
    add(cyl(0.24, 0.2, 32), M.steel, 0.2, 0.45, pz, g).rotation.z = Math.PI / 2;
    add(new THREE.TorusGeometry(0.2, 0.06, 12, 32), M.steel, 0.32, 0.45, pz, g).rotation.y = Math.PI / 2;
    add(cyl(0.07, 0.9, 16), M.steel, 0.32, 0.95, pz, g);
    const hw = add(new THREE.TorusGeometry(0.13, 0.018, 8, 24), M.blue, 0.32, 1.15, pz, g); hw.rotation.x = Math.PI / 2;
  });
  add(cyl(0.08, 2.4, 16), M.steel, 0.32, 1.4, 0, g).rotation.x = Math.PI / 2;
  sensorAt(g, -0.55, 0.72, 0.4, name);
  zone(x, z, 3.4, 2.2);
}

let hotFan = null;
function chiller(x, z, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  const W = 3.4, D = 1.7, H = 1.6;
  add(new THREE.BoxGeometry(W, H, D), M.paintGrey, 0, H / 2 + 0.1, 0, g);
  add(new THREE.BoxGeometry(W + 0.1, 0.1, D + 0.1), M.paintDark, 0, 0.05, 0, g);
  for (let i = 0; i < 22; i++) add(new THREE.BoxGeometry(W * 0.86, 0.025, 0.03), M.paintDark, 0, 0.3 + i * 0.055, D / 2 + 0.01, g).rotation.x = -0.5;
  for (let i = 0; i < 2; i++) {
    const fx = -W / 4 + i * W / 2;
    add(cyl(0.62, 0.35, 40), M.paintDark, fx, H + 0.28, 0, g);
    const grille = add(new THREE.TorusGeometry(0.58, 0.015, 6, 48), M.steelD, fx, H + 0.47, 0, g); grille.rotation.x = Math.PI / 2;
    const fan = new THREE.Group(); fan.position.set(fx, H + 0.4, 0); g.add(fan);
    for (let b = 0; b < 5; b++) { const bl = add(new THREE.BoxGeometry(0.5, 0.02, 0.16), M.steelD, 0, 0, 0, fan); bl.geometry.translate(0.28, 0, 0); bl.rotation.y = b * Math.PI * 2 / 5; bl.rotation.x = 0.3; }
    add(cyl(0.08, 0.1, 16), M.black, 0, 0, 0, fan);
    const sp = { obj: fan, axis: 'y', speed: 9, base: 9 }; spinners.push(sp);
    if (i === 1) hotFan = sp;
  }
  const s = sensorAt(g, W / 2 - 0.2, H + 0.1, D / 2 + 0.05, name);
  s.hot = true;
  zone(x, z, W + 1, D + 1);
}

function ahu(x, z, name) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  const L = 4.6, W = 1.6, H = 1.9;
  add(new THREE.BoxGeometry(L, H, W), M.clad, 0, H / 2 + 0.15, 0, g);
  add(new THREE.BoxGeometry(L + 0.1, 0.15, W + 0.1), M.paintDark, 0, 0.075, 0, g);
  for (let i = 1; i < 5; i++) add(new THREE.BoxGeometry(0.04, H, 0.02), M.steelD, -L / 2 + i * L / 5, H / 2 + 0.15, W / 2 + 0.01, g);
  for (let i = 0; i < 5; i++) { add(new THREE.BoxGeometry(0.05, 0.22, 0.04), M.black, -L / 2 + (i + 0.85) * L / 5, H / 2 + 0.15, W / 2 + 0.03, g); }
  add(new THREE.BoxGeometry(0.9, 3.4, 0.9), M.clad, L / 2 - 0.6, H + 1.85, 0, g);
  add(new THREE.BoxGeometry(0.95, 0.05, 0.95), M.steelD, L / 2 - 0.6, H + 0.3, 0, g);
  sensorAt(g, -L / 2 + 0.6, H * 0.6, W / 2 + 0.05, name);
  zone(x, z, L + 1, W + 1.2);
}

function cabinet(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); plant.add(g);
  add(new THREE.BoxGeometry(1.2, 2.0, 0.5), M.paintGrey, 0, 1.0, 0, g);
  add(new THREE.PlaneGeometry(0.5, 0.32), M.screen, -0.2, 1.45, 0.252, g).castShadow = false;
  for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x2fd08f : 0xffb020 }), 0.3, 1.5 - i * 0.1, 0.26, g);
}

// ---------------- layout of the plant ----------------
bioreactor(-8.5, -2.2, 1.15, 3.0, '바이오리액터 BR-01');
bioreactor(-5.6, 0.6, 0.75, 2.1, '시드 반응기 BR-02');
horizontalTank(-1.8, -4.0, 3.2, 0.85, '주사용수 탱크 WFI-01');
filterCluster(-2.2, 1.4, '필터 하우징 FH-03');
pumpSkid(1.6, 0.2, '이송 펌프 P-04');
chiller(6.2, 1.9, '칠러 CH-02');
ahu(7.0, -4.4, '공조기 AHU-01');
cabinet(2.4, -4.6);

// ---------------- pipe rack ----------------
const rackY = 5.2;
for (let i = -2; i <= 2; i++) {
  const rx = i * 5;
  [-0.9, 0.9].forEach(dz => add(new THREE.BoxGeometry(0.22, rackY + 0.4, 0.22), M.yellow, rx, (rackY + 0.4) / 2, -1.2 + dz));
  add(new THREE.BoxGeometry(0.2, 0.22, 2.2), M.yellow, rx, rackY, -1.2);
}
const rackPipes = [
  { r: 0.16, m: M.steel, z: -1.9, y: 0.25 },
  { r: 0.22, m: M.clad, z: -1.35, y: 0.3 },
  { r: 0.12, m: M.blue, z: -0.85, y: 0.2 },
  { r: 0.12, m: M.green, z: -0.5, y: 0.2 },
];
rackPipes.forEach(p => add(cyl(p.r, 24, 24), p.m, 0, rackY + p.y, p.z).rotation.z = Math.PI / 2);
// cable tray
add(new THREE.BoxGeometry(24, 0.08, 0.6), M.steelD, 0, rackY + 0.75, -0.6);
// drops from rack to equipment
function drop(x, z, yTop, yBot, mat = M.steel, r = 0.08) {
  add(cyl(r, yTop - yBot, 16), mat, x, (yTop + yBot) / 2, z);
}
drop(-8.5, -1.9, rackY + 0.25, 4.6); drop(-5.6, -0.5, rackY + 0.2, 3.3, M.blue, 0.1);
drop(-1.8, -1.9, rackY + 0.25, 2.6); drop(1.9, -0.5, rackY + 0.2, 1.6, M.green, 0.1);
drop(6.2, -0.5, rackY + 0.2, 1.8, M.clad, 0.14); drop(7.0, -1.9, rackY + 0.25, 4.0);

// ---------------- sensing visuals ----------------
// hub above the plant
const HUB = new THREE.Vector3(-1, 8.2, -1);
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
})();
const hubCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: MINT.clone().multiplyScalar(2.5), wireframe: true }));
hubCore.position.copy(HUB); scene.add(hubCore);
const hubGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x38e0cf, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
hubGlow.scale.setScalar(2.2); hubGlow.position.copy(HUB); scene.add(hubGlow);

plant.updateMatrixWorld(true);
const tmp = new THREE.Vector3();
sensors.forEach(s => {
  s.g.getWorldPosition(tmp); s.pos = tmp.clone();
  const mid = s.pos.clone().lerp(HUB, 0.5); mid.y += 2.2;
  s.curve = new THREE.QuadraticBezierCurve3(s.pos.clone().add(new THREE.Vector3(0, 0.1, 0)), mid, HUB.clone());
  const geo = new THREE.BufferGeometry().setFromPoints(s.curve.getPoints(64));
  s.lineMat = new THREE.LineBasicMaterial({ color: 0x38e0cf, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Line(geo, s.lineMat));
  s.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x38e0cf, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.halo.position.copy(s.pos); s.halo.scale.setScalar(0.6); scene.add(s.halo);
  s.packets = [];
  for (let k = 0; k < 4; k++) {
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9ffaf0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    p.scale.setScalar(0.28); scene.add(p); s.packets.push({ p, u: -1 });
  }
});
let SCAN_O;

// scan wave on the floor (shader ring sweeping the whole plant)
const scanMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uR: { value: 0 }, uC: { value: MINT } },
  vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vP; uniform float uR; uniform vec3 uC;
    void main(){ float d = length(vP); float w = 0.45;
      float ring = smoothstep(uR - w, uR, d) * (1.0 - smoothstep(uR, uR + 0.06, d));
      float grid = (step(0.97, fract(vP.x*0.5)) + step(0.97, fract(vP.y*0.5))) * smoothstep(uR - 3.5, uR, d) * (1.0 - step(uR, d)) * 0.35;
      float fade = 1.0 - smoothstep(10.0, 17.0, uR);
      gl_FragColor = vec4(uC*0.8, (ring*0.55 + grid*0.35) * fade); }`
});
const scan = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), scanMat);
scan.rotation.x = -Math.PI / 2; scan.position.set(0, 0.02, -1); scene.add(scan);
SCAN_O = scan.position;
sensors.forEach(s => s.dist = Math.hypot(s.pos.x - SCAN_O.x, s.pos.z - SCAN_O.z));

// alarm ring at the chiller
const alarmRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), new THREE.MeshBasicMaterial({ color: RED.clone().multiplyScalar(2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
alarmRing.rotation.x = -Math.PI / 2; scene.add(alarmRing);
const hotS = sensors.find(s => s.hot);
alarmRing.position.set(6.2, 0.03, 1.9);

// ---------------- lights ----------------
const sun = new THREE.DirectionalLight(0xfff4e6, 2.2);
sun.position.set(-10, 18, 10); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 50 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
scene.add(sun);
const cool = new THREE.DirectionalLight(0xbfe7ff, 0.7); cool.position.set(12, 8, -10); scene.add(cool);
scene.add(new THREE.HemisphereLight(0xcfd8dc, 0x1a1d1f, 0.35));
// overhead high-bay lamps
for (let i = -2; i <= 2; i++) {
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.12, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const pl = new THREE.PointLight(0xfff1dc, 18, 14, 2); pl.position.set(i * 5 + 2.5, 9.2, 1.5); scene.add(pl);
}
const warn = new THREE.PointLight(0xff3b2f, 0, 7, 2); warn.position.set(6.2, 2.8, 3.2); scene.add(warn);

// ---------------- post ----------------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------- layout ----------------
let mobile = false;
function resize() {
  const w = host.clientWidth, h = host.clientHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
  camera.aspect = w / h; mobile = w < 860;
  camera.fov = mobile ? 42 : 28;
  if (!mobile) camera.setViewOffset(w, h, -w * 0.2, 0, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
let mx = 0, my = 0, tx = 0, ty = 0;
addEventListener('pointermove', e => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; });

// ---------------- loop ----------------
const clock = new THREE.Clock();
const v3 = new THREE.Vector3();
let visible = true, last = 0;
new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(host);
const CYCLE = 9;

function frame() {
  requestAnimationFrame(frame);
  if (!visible) return;
  const t = reduce ? 7 : clock.getElapsedTime();
  const dt = Math.min(0.05, t - last); last = t;
  mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;

  // camera: slow continuous flight around the plant
  const a = 0.55 + t * 0.045;
  const rad = mobile ? 36 : 31 - Math.sin(t * 0.09) * 3;
  camera.position.set(Math.sin(a + mx * 0.3) * rad, 11 + Math.sin(t * 0.13) * 1.5 - my * 2, Math.cos(a + mx * 0.3) * rad);
  camera.lookAt(0, 2.2, -1);

  // scan sweep + sensor flashes
  const phase = t % CYCLE;
  const R = phase * 2.4;
  scanMat.uniforms.uR.value = R;
  const alarm = t > 4 && phase > 2.5;

  sensors.forEach(s => {
    if (Math.abs(R - s.dist) < 0.15 && s.flash < 0.5) { s.flash = 1; s.packets.forEach((pk, k) => pk.u = -k * 0.12); }
    s.flash = Math.max(0, s.flash - dt * 1.2);
    const isHot = s.hot && alarm;
    const col = isHot ? RED : MINT;
    s.led.material.color.copy(col).multiplyScalar(3 + s.flash * 4);
    s.halo.material.color.copy(col);
    s.halo.scale.setScalar(0.6 + s.flash * 1.6 + (isHot ? 0.5 + Math.sin(t * 8) * 0.3 : 0));
    s.halo.material.opacity = 0.45 + s.flash * 0.5;
    s.lineMat.color.copy(col);
    s.lineMat.opacity = 0.12 + s.flash * 0.5 + (isHot ? 0.35 : 0);
    s.packets.forEach(pk => {
      if (pk.u > 1) { pk.p.material.opacity = 0; return; }
      pk.u += dt * 0.65;
      if (pk.u < 0) { pk.p.material.opacity = 0; return; }
      s.curve.getPointAt(Math.min(pk.u, 1), pk.p.position);
      pk.p.material.color.copy(isHot ? RED : MINT).lerp(new THREE.Color(0xffffff), 0.4);
      pk.p.material.opacity = Math.sin(Math.min(pk.u, 1) * Math.PI);
    });
  });
  // hot sensor keeps streaming
  if (alarm) hotS.packets.forEach((pk, k) => { if (pk.u > 1 || pk.u < -1) pk.u = -k * 0.25; });

  // machines
  spinners.forEach(sp => {
    const target = sp === hotFan && alarm ? 1.2 : sp.base;
    sp.speed += (target - sp.speed) * 0.02;
    sp.obj.rotation[sp.axis] += sp.speed * dt;
  });
  hubCore.rotation.y += dt * 0.6; hubCore.rotation.x += dt * 0.25;
  hubGlow.material.opacity = 0.45 + Math.sin(t * 2) * 0.1;

  const ak = (t * 0.8) % 1;
  alarmRing.visible = alarm;
  alarmRing.scale.setScalar(1 + ak * 1.8);
  alarmRing.material.opacity = (1 - ak) * 0.9;
  warn.intensity = alarm ? 22 + Math.sin(t * 8) * 8 : 0;

  composer.render();

  if (label) {
    hotS.g.getWorldPosition(v3); v3.project(camera);
    const x = (v3.x * 0.5 + 0.5) * host.clientWidth, y = (-v3.y * 0.5 + 0.5) * host.clientHeight;
    const lw = label.offsetWidth || 180;
    const lx = x + 18 + lw > host.clientWidth - 16 ? x - lw - 18 : x + 18;
    label.style.transform = `translate(${lx}px, ${y - 92}px)`;
    label.classList.toggle('on', alarm && !mobile && v3.z < 1);
  }
}
frame();
