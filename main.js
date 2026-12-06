import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { EPISODES, SOCIALS, SUBSCRIBE, PLAYLIST, SHORTS } from './data.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('touch');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------------- classic (HTML) view ---------------- */
$('c-sub').href = SUBSCRIBE;
$('c-playlist').href = PLAYLIST;
const ytUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
$('c-eps').innerHTML = EPISODES.map((e) =>
  `<li><a href="${ytUrl(e.id)}" target="_blank" rel="noopener"><img src="${e.thumb}" alt="" loading="lazy"><span>Ep ${e.ep} · ${e.title}</span></a></li>`).join('');
$('c-socials').innerHTML = SOCIALS.map((s) =>
  `<li><a href="${s.url}" target="_blank" rel="noopener" style="border-color:${s.color}">${s.name} <small>${s.handle}</small></a></li>`).join('');
const classic = $('classic');
const openClassic = () => { classic.hidden = false; };
$('btn-classic').onclick = openClassic;
$('classic-close').onclick = () => { classic.hidden = true; };
$('skip').onclick = () => { hideIntro(); openClassic(); };

/* ---------------- renderer / scene ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('world'), antialias: !isTouch, powerPreference: 'high-performance' });
} catch (e) {
  $('intro').remove(); openClassic(); throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color('#d0507f');
scene.background = HORIZON.clone();
scene.fog = new THREE.Fog(HORIZON, 75, 250);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 1500);
camera.position.set(0, 40, 80);

let composer = null;
if (!isTouch) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.82));
  composer.addPass(new OutputPass());
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer?.setSize(innerWidth, innerHeight);
});

/* loading */
const manager = THREE.DefaultLoadingManager;
let loaded = false;
manager.onLoad = () => { loaded = true; const b = $('start'); b.disabled = false; b.textContent = 'Start engine'; };
setTimeout(() => manager.onLoad(), 8000); // never block the visitor on a slow CDN
await Promise.race([document.fonts.load('48px Bungee'), new Promise((r) => setTimeout(r, 2500))]);

/* ---------------- helpers ---------------- */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
const glow = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function fitText(g, text, maxW, size, font = 'Bungee') {
  let s = size; g.font = `${s}px ${font}`;
  while (g.measureText(text).width > maxW && s > 8) { s -= 2; g.font = `${s}px ${font}`; }
  return s;
}
function shadowed(m) { m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return m; }
/** flat text on the ground; lines = [{t, size, color, font}] */
function floorDecal(x, z, w, h, lines, { rot = 0, bg = null } = {}) {
  const px = 64;
  const tex = canvasTex(w * px, h * px, (g, W, H) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const total = lines.reduce((a, l) => a + l.size * 1.35, 0);
    let y = H / 2 - total / 2;
    for (const l of lines) {
      fitText(g, l.t, W * 0.94, l.size, l.font || 'Bungee');
      y += l.size * 0.675;
      g.fillStyle = l.color || '#fff';
      g.fillText(l.t, W / 2, y);
      y += l.size * 0.675;
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.set(-Math.PI / 2, 0, rot); m.position.set(x, 0.03, z); m.receiveShadow = true;
  scene.add(m); return m;
}

/* ---------------- sky, sun, sea ---------------- */
const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color('#12062e') }, mid: { value: new THREE.Color('#5b1e8f') }, hor: { value: HORIZON } },
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `uniform vec3 top, mid, hor; varying vec3 vP;
    void main(){ float h = vP.y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.2, h)); c = mix(c, top, smoothstep(0.2, 0.65, h));
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
}));
scene.add(sky);
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(110, 64), new THREE.ShaderMaterial({
  fog: false, depthWrite: false, transparent: true,
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 vU; void main(){
      vec3 c = mix(vec3(1.0,0.25,0.55), vec3(1.0,0.85,0.35), vU.y);
      float band = step(0.5, fract(vU.y * 14.0 + 0.2)) + step(0.55, vU.y);
      if (band < 0.5) discard;
      gl_FragColor = vec4(c * 0.9, 1.);
      #include <colorspace_fragment>
    }`,
}));
scene.add(sunDisc);

const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 180, 180), new THREE.ShaderMaterial({
  fog: true,
  uniforms: { uTime: { value: 0 }, ...THREE.UniformsLib.fog },
  vertexShader: `#include <fog_pars_vertex>
    uniform float uTime; varying vec2 vW; varying float vH;
    void main(){ vec4 wp = modelMatrix * vec4(position, 1.);
      float h = sin(wp.x * .12 + uTime * 1.1) * .22 + cos(wp.z * .1 + uTime * .8) * .22; wp.y += h; vH = h; vW = wp.xz;
      vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `#include <common>
    #include <fog_pars_fragment>
    uniform float uTime; varying vec2 vW; varying float vH;
    void main(){ float r = length(vW);
      vec3 c = mix(vec3(.03,.08,.2), vec3(.05,.45,.55), smoothstep(150., 104., r));
      float foam = smoothstep(.9, 1., sin(r * .8 - uTime * 1.8) * .5 + .5) * smoothstep(125., 106., r);
      c += foam * .5 + vH * .12;
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
}));
water.rotation.x = -Math.PI / 2; water.position.y = -0.7;
scene.add(water);

/* ---------------- lights ---------------- */
scene.add(new THREE.HemisphereLight('#9d86ff', '#ffa070', 1.15));
const sun = new THREE.DirectionalLight('#ffd6b0', 2.3);
const SUN_DIR = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

/* ---------------- ground ---------------- */
const ISLAND_R = 100;
const ramps = [];
const colliders = []; // {type:'c', x,z,r,top} | {type:'b', x,z,hw,hd,top}
function groundH(x, z) {
  const r = Math.hypot(x, z);
  let h = r > ISLAND_R ? Math.max(-(r - ISLAND_R) * 0.33, -6) : 0;
  for (const rp of ramps) {
    const dx = x - rp.x, dz = z - rp.z;
    const u = dx * rp.s + dz * rp.c; if (u < 0 || u > rp.L) continue;
    const w = dx * rp.c - dz * rp.s; if (Math.abs(w) > rp.W / 2) continue;
    h = Math.max(h, (rp.H * u) / rp.L);
  }
  return h;
}
const island = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND_R, ISLAND_R + 6, 2, 128), std('#f0c088', { roughness: 1 }));
island.position.y = -1; island.receiveShadow = true; scene.add(island);
const grass = new THREE.Mesh(new THREE.CircleGeometry(ISLAND_R - 14, 96), std('#3fae7a', { roughness: 1 }));
grass.rotation.x = -Math.PI / 2; grass.position.y = 0.005; grass.receiveShadow = true; scene.add(grass);

const asphalt = std('#3b3260', { roughness: 0.9 });
const plaza = new THREE.Mesh(new THREE.CircleGeometry(24, 72), asphalt);
plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.015; plaza.receiveShadow = true; scene.add(plaza);
const ring = new THREE.Mesh(new THREE.RingGeometry(23.4, 24, 72), glow('#ff2d95'));
ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025; scene.add(ring);
function road(x1, z1, x2, z2, w = 9) {
  const len = Math.hypot(x2 - x1, z2 - z1), ang = Math.atan2(x2 - x1, z2 - z1);
  const g = new THREE.Group(); g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); g.rotation.y = ang;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), asphalt); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m);
  for (let d = -len / 2 + 1.5; d < len / 2 - 1; d += 4) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 2), std('#ffe9a8')); dash.rotation.x = -Math.PI / 2; dash.position.set(0, 0.02, d); g.add(dash);
  }
  scene.add(g);
}
road(0, -23, 0, -48, 10); road(23, 0, 34, 0); road(-23, 0, -34, 0); road(0, 23, 0, 30);
road(-34, 0, -100 + 18, 0, 9);

/* ---------------- title ---------------- */
const pedestal = shadowed(new THREE.Mesh(new RoundedBoxGeometry(26, 0.8, 4, 2, 0.2), std('#22183d')));
pedestal.position.set(0, 0.4, -14); scene.add(pedestal);
const pedGlow = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.12, 4.2), glow('#2ef2ff'));
pedGlow.position.set(0, 0.06, -14); scene.add(pedGlow);
colliders.push({ type: 'b', x: 0, z: -14, hw: 13, hd: 2, top: 6 });
new FontLoader().load('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json', (font) => {
  const geo = new TextGeometry('NBP GAMES', { font, size: 3.4, depth: 1.3, curveSegments: 5, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.08, bevelSegments: 2 });
  geo.computeBoundingBox(); geo.center();
  const text = shadowed(new THREE.Mesh(geo, [std('#fff6fb', { roughness: 0.35 }), std('#ff2d95', { roughness: 0.4, emissive: '#5a0030' })]));
  text.position.set(0, 0.8 + 1.75, -14); scene.add(text);
});
floorDecal(0, -9.6, 22, 2.4, [{ t: 'GTA 6 HINDI GAMEPLAY · FULL STORY', size: 64, color: '#ffe9f4' }]);
floorDecal(0, 8, 30, 22, [
  { t: '▲ EPISODES', size: 72, color: '#ff5fa8' }, { t: ' ', size: 220 },
  { t: '◀ STUNTS        FOLLOW ▶', size: 72, color: '#2ef2ff' }, { t: ' ', size: 220 },
  { t: '▼ SUBSCRIBE', size: 72, color: '#ffd166' },
]);

/* ---------------- pads (drive onto to open a link) ---------------- */
const pads = [];
function addPad({ x, z, r = 3, color, label, kicker, title, url }) {
  const tex = canvasTex(512, 512, (g, W) => {
    g.fillStyle = color + '44'; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 18, 0, 7); g.fill();
    g.strokeStyle = color; g.lineWidth = 16; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 18, 0, 7); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = fitText(g, label, W * 0.72, 92); g.fillText(label, W / 2, W / 2 + s * 0.05);
  });
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.05, z); scene.add(disc);
  const halo = new THREE.Mesh(new THREE.RingGeometry(r * 0.98, r * 1.08, 48), new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0 }));
  halo.rotation.x = -Math.PI / 2; halo.position.set(x, 0.06, z); scene.add(halo);
  pads.push({ x, z, r, kicker, title, url, halo, color });
}
const clickables = [];

/* ---------------- episodes drive-in (north) ---------------- */
floorDecal(0, -44, 9, 6, [{ t: 'DRIVE-IN', size: 90, color: '#ff5fa8' }, { t: 'LATEST EPISODES', size: 54, color: '#fff' }], { rot: 0 });
const texLoader = new THREE.TextureLoader();
const frameMat = std('#1d1435', { roughness: 0.5 });
EPISODES.slice(0, 6).forEach((e, i) => {
  const x = -30 + i * 12, z = -66;
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  for (const sx of [-3.6, 3.6]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 4.4, 10), frameMat); post.position.set(sx, 2.2, 0); g.add(post);
    colliders.push({ type: 'c', x: x + sx, z, r: 0.5, top: 4 });
  }
  const frame = new THREE.Mesh(new RoundedBoxGeometry(10.8, 6.4, 0.5, 2, 0.15), frameMat); frame.position.y = 7.2; g.add(frame);
  const tex = texLoader.load(e.thumb); tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(10, 5.625), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.set(0, 7.35, 0.26); screen.userData.url = ytUrl(e.id); g.add(screen); clickables.push(screen);
  const neon = new THREE.Mesh(new THREE.BoxGeometry(10.9, 0.12, 0.12), glow(i === 0 ? '#ffd166' : '#ff2d95')); neon.position.set(0, 3.95, 0.3); g.add(neon);
  const lbl = canvasTex(1024, 96, (gg, W, H) => {
    gg.fillStyle = '#fff'; gg.textBaseline = 'middle'; gg.textAlign = 'center';
    const t = `EP ${e.ep}${i === 0 ? ' · NEW' : ''}`; fitText(gg, t, W - 40, 72); gg.fillText(t, W / 2, H / 2);
  });
  const lab = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.47), new THREE.MeshBasicMaterial({ map: lbl, transparent: true, toneMapped: false }));
  lab.position.set(0, 3.55, 0.3); g.add(lab);
  shadowed(g);
  addPad({ x, z: -56, r: 3, color: i === 0 ? '#ffd166' : '#ff2d95', label: `EP ${e.ep}`, kicker: `Episode ${e.ep}${i === 0 ? ' · newest' : ''}`, title: e.title, url: ytUrl(e.id) });
});
addPad({ x: -44, z: -52, r: 3.4, color: '#2ef2ff', label: 'ALL EPS', kicker: 'Playlist', title: 'GTA 6 Full Story Walkthrough', url: PLAYLIST });
addPad({ x: 44, z: -52, r: 3.4, color: '#2ef2ff', label: 'SHORTS', kicker: 'YouTube Shorts', title: 'Best GTA 6 moments, vertical', url: SHORTS });

/* ---------------- socials (east) ---------------- */
floorDecal(55, 12.5, 40, 3.4, [{ t: 'FOLLOW NBP GAMES', size: 120, color: '#2ef2ff' }]);
SOCIALS.forEach((s, i) => {
  const x = 36 + i * 6.4, z = -3;
  const face = canvasTex(256, 512, (g, W, H) => {
    g.fillStyle = '#140a2e'; g.fillRect(0, 0, W, H);
    g.fillStyle = s.color; g.fillRect(0, 0, W, 150); g.fillRect(0, H - 18, W, 18);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = s.name === 'X' || s.name === 'Kick' ? '#000' : '#fff';
    fitText(g, s.name.toUpperCase(), W - 30, 60); g.fillText(s.name.toUpperCase(), W / 2, 78);
    g.fillStyle = '#fff'; fitText(g, s.handle, W - 30, 36, 'Inter'); g.font = g.font.replace(/^/, '800 '); g.fillText(s.handle, W / 2, 230);
    g.fillStyle = s.color; g.font = '120px Bungee'; g.fillText('▼', W / 2, 380);
  });
  const side = std('#1d1435');
  const totem = shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 0.8), [side, side, side, side, new THREE.MeshBasicMaterial({ map: face, toneMapped: false }), side]));
  totem.position.set(x, 2.6, z); totem.userData.url = s.url; scene.add(totem); clickables.push(totem);
  colliders.push({ type: 'b', x, z, hw: 1.3, hd: 0.4, top: 5.2 });
  addPad({ x, z: 4.5, r: 2.7, color: s.color, label: s.name.toUpperCase(), kicker: s.name, title: s.handle, url: s.url });
});

/* ---------------- about + subscribe (south) ---------------- */
floorDecal(0, 50, 38, 15, [
  { t: 'NBP GAMES', size: 150, color: '#fff' },
  { t: 'GTA 6 HINDI GAMEPLAY · FULL STORY WALKTHROUGH', size: 52, color: '#ffd166' },
  { t: 'PS5 · FACECAM · HINGLISH COMMENTARY', size: 52, color: '#2ef2ff' },
  { t: 'NEW EPISODE EVERY DAY · 6 PM IST', size: 52, color: '#ff8fc4' },
], { bg: 'rgba(20,10,46,0.55)' });
addPad({ x: -6, z: 35, r: 3.4, color: '#ff2b2b', label: 'SUBSCRIBE', kicker: 'YouTube', title: 'Subscribe to NBP Games', url: SUBSCRIBE });
addPad({ x: 6, z: 35, r: 3.4, color: '#ffd166', label: 'EP 1', kicker: 'Start from the beginning', title: EPISODES[EPISODES.length - 1].title, url: ytUrl(EPISODES[EPISODES.length - 1].id) });

/* ---------------- stunt park (west) ---------------- */
floorDecal(-56, -13, 26, 3.4, [{ t: 'STUNT PARK', size: 120, color: '#ffd166' }]);
const rampMat = std('#ffd166', { roughness: 0.6 });
function addRamp(x, z, yaw, L = 9, W = 6, H = 2.4) {
  const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(L, 0), new THREE.Vector2(L, H)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }); geo.translate(0, 0, -W / 2);
  const m = shadowed(new THREE.Mesh(geo, rampMat)); m.position.set(x, 0, z); m.rotation.y = yaw - Math.PI / 2; scene.add(m);
  // chevrons
  const chev = canvasTex(256, 256, (g, Wd) => { g.fillStyle = '#140a2e'; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(40, 40 + k * 70); g.lineTo(Wd / 2, 90 + k * 70); g.lineTo(Wd - 40, 40 + k * 70); g.lineTo(Wd - 40, 70 + k * 70); g.lineTo(Wd / 2, 120 + k * 70); g.lineTo(40, 70 + k * 70); g.fill(); } });
  const deco = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.6, Math.hypot(L, H) * 0.6), new THREE.MeshStandardMaterial({ map: chev, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
  const s = Math.sin(yaw), c = Math.cos(yaw);
  deco.position.set(x + s * L / 2, H / 2 + 0.02, z + c * L / 2);
  deco.rotation.order = 'YXZ'; deco.rotation.set(-Math.PI / 2 + Math.atan2(H, L), yaw + Math.PI, 0);
  scene.add(deco);
  ramps.push({ x, z, s, c, L, W, H });
}
addRamp(-36, 0, -Math.PI / 2);
addRamp(-84, 4, Math.PI / 2, 8, 6, 2.2);
addRamp(-30, 22, -Math.PI / 2 - 0.5, 8, 5, 2);

/* ---------------- props (knockable) ---------------- */
const props = [];
const crateTex = canvasTex(256, 256, (g, W) => {
  g.fillStyle = '#c98a4b'; g.fillRect(0, 0, W, W); g.strokeStyle = '#7a4a22'; g.lineWidth = 18; g.strokeRect(9, 9, W - 18, W - 18);
  g.beginPath(); g.moveTo(9, 9); g.lineTo(W - 9, W - 9); g.stroke();
  g.fillStyle = '#ff2d95'; g.font = '64px Bungee'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NBP', W / 2, W / 2);
});
const crateGeo = new THREE.BoxGeometry(1.4, 1.4, 1.4), crateMat = std('#ffffff', { map: crateTex });
const coneGeo = mergeGeometries([new THREE.ConeGeometry(0.45, 1.2, 16), new THREE.BoxGeometry(0.9, 0.1, 0.9).translate(0, -0.55, 0)]);
const coneMat = std('#ff7a1a', { roughness: 0.5 });
const pinPts = [[0, 0], [0.3, 0], [0.42, 0.35], [0.45, 0.7], [0.36, 1.15], [0.2, 1.45], [0.22, 1.7], [0.24, 1.9], [0.17, 2.1], [0, 2.2]].map(([a, b]) => new THREE.Vector2(a, b - 1.1));
const pinGeo = new THREE.LatheGeometry(pinPts, 16), pinMat = std('#fafafa', { roughness: 0.3 });
const pinBand = new THREE.TorusGeometry(0.215, 0.05, 6, 16).rotateX(Math.PI / 2).translate(0, 0.45, 0);
const bandMat = std('#ff2d95');
function addProp(kind, x, y, z, yaw = 0) {
  let mesh, p;
  if (kind === 'crate') { mesh = new THREE.Mesh(crateGeo, crateMat); p = { r: 0.8, mass: 1.2, half: 0.7, rad: 0.7, cube: true }; }
  else if (kind === 'cone') { mesh = new THREE.Mesh(coneGeo, coneMat); p = { r: 0.5, mass: 0.4, half: 0.6, rad: 0.45 }; }
  else { mesh = new THREE.Mesh(pinGeo, pinMat); mesh.add(new THREE.Mesh(pinBand, bandMat)); p = { r: 0.45, mass: 0.6, half: 1.1, rad: 0.42 }; }
  shadowed(mesh); mesh.rotation.y = yaw; scene.add(mesh);
  Object.assign(p, { kind, mesh, x, y: y ?? p.half, z, home: [x, y ?? p.half, z, yaw], v: new THREE.Vector3(), w: new THREE.Vector3(), asleep: true, still: 0, gone: false });
  mesh.position.set(p.x, p.y, p.z);
  props.push(p); return p;
}
// crate wall
for (let row = 0; row < 5; row++) for (let j = 0; j < 5 - row; j++) addProp('crate', -60, 0.7 + row * 1.4, (j - (4 - row) / 2) * 1.45);
// bowling
floorDecal(-52, -24, 5, 16, [], { bg: 'rgba(255,209,102,0.18)' });
const pins = [];
for (let row = 0; row < 4; row++) for (let j = 0; j <= row; j++) pins.push(addProp('pin', -52 + (j - row / 2) * 1.35, null, -32 - row * 1.2));
floorDecal(-52, -18, 12, 2.4, [{ t: 'BOWLING ▲', size: 90, color: '#ffd166' }]);
// cone slalom + scattered
for (let k = 0; k < 8; k++) addProp('cone', -44 - k * 5, null, 12 + (k % 2 ? 2 : -2));
for (let k = 0; k < 6; k++) addProp('cone', 30 + k * 7, null, -12);
for (let k = 0; k < 4; k++) addProp('crate', 14 + (k % 2) * 1.5, 0.7 + Math.floor(k / 2) * 1.4, 32);

/* ---------------- palms, lamps, rocks ---------------- */
{
  const trunkParts = [], leafParts = [];
  let px = 0, py = 0;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.CylinderGeometry(0.22 - i * 0.015, 0.28 - i * 0.015, 1.25, 7);
    seg.rotateZ(-0.06 * i); seg.translate(px, py + 0.62, 0); trunkParts.push(seg);
    px += Math.sin(0.06 * i) * 1.25 * 0.9; py += 1.2;
  }
  for (let k = 0; k < 7; k++) {
    const leaf = new THREE.ConeGeometry(0.55, 3.6, 4); leaf.scale(1, 1, 0.18);
    leaf.translate(0, 1.8, 0); leaf.rotateZ(-1.15 - (k % 2) * 0.2); leaf.rotateY((k / 7) * Math.PI * 2);
    leaf.translate(px, py, 0); leafParts.push(leaf);
  }
  const trunkGeo = mergeGeometries(trunkParts), leafGeo = mergeGeometries(leafParts);
  const spots = [];
  for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + rand(-0.05, 0.05), r = rand(84, 95); spots.push([Math.cos(a) * r, Math.sin(a) * r]); }
  [[-26, -28], [26, -28], [-27, 27], [27, 27], [-18, 60], [18, 60], [70, 20], [70, -30], [-75, -30], [-75, 30], [40, 45], [-40, 45], [50, -60], [-50, -60]].forEach((p) => spots.push(p));
  const trunks = new THREE.InstancedMesh(trunkGeo, std('#8a5a3c'), spots.length);
  const leaves = new THREE.InstancedMesh(leafGeo, std('#2fbf71', { side: THREE.DoubleSide, roughness: 0.6 }), spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  spots.forEach(([x, z], i) => {
    q.setFromEuler(new THREE.Euler(0, rand(0, 6.28), 0)); const s = rand(0.9, 1.35); sc.set(s, s, s);
    m4.compose(new THREE.Vector3(x, 0, z), q, sc); trunks.setMatrixAt(i, m4); leaves.setMatrixAt(i, m4);
    colliders.push({ type: 'c', x, z, r: 0.45, top: 6 });
  });
  for (const im of [trunks, leaves]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }

  const poleGeo = new THREE.CylinderGeometry(0.12, 0.16, 5, 8), bulbGeo = new THREE.SphereGeometry(0.35, 12, 8);
  const poleMat = std('#1d1435'), bulbMat = glow('#9ff8ff');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8, x = Math.cos(a) * 25.5, z = Math.sin(a) * 25.5;
    const pole = shadowed(new THREE.Mesh(poleGeo, poleMat)); pole.position.set(x, 2.5, z);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(x, 5.1, z);
    scene.add(pole, bulb); colliders.push({ type: 'c', x, z, r: 0.35, top: 5 });
  }
  const rockGeo = new THREE.DodecahedronGeometry(1, 0), rockMat = std('#7d6b8f', { flatShading: true });
  for (let i = 0; i < 18; i++) {
    const a = rand(0, 6.28), r = rand(97, 101), s = rand(0.8, 2);
    const rock = shadowed(new THREE.Mesh(rockGeo, rockMat)); rock.position.set(Math.cos(a) * r, groundH(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r);
    rock.scale.set(s, s * 0.7, s); rock.rotation.set(rand(0, 3), rand(0, 3), 0); scene.add(rock);
  }
}

/* ---------------- car ---------------- */
const car = new THREE.Group(); scene.add(car);
const body = new THREE.Group(); car.add(body);
const paint = new THREE.MeshStandardMaterial({ color: '#ff2d95', metalness: 0.45, roughness: 0.28 });
const dark = std('#15102a', { roughness: 0.6 });
{
  const lower = new THREE.Mesh(new RoundedBoxGeometry(2.1, 0.6, 4.4, 3, 0.2), paint); lower.position.y = 0.66; body.add(lower);
  const nose = new THREE.Mesh(new RoundedBoxGeometry(2.0, 0.3, 1.2, 2, 0.12), paint); nose.position.set(0, 0.98, 1.4); nose.rotation.x = 0.12; body.add(nose);
  const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.62, 2.0, 3, 0.22),
    new THREE.MeshStandardMaterial({ color: '#1a2a4a', metalness: 0.9, roughness: 0.08, emissive: '#06303a' }));
  cabin.position.set(0, 1.18, -0.35); body.add(cabin);
  const roof = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.12, 1.3, 2, 0.05), paint); roof.position.set(0, 1.5, -0.45); body.add(roof);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 4.42), std('#ffffff')); stripe.position.set(0, 0.97, 0); body.add(stripe);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.55), dark); wing.position.set(0, 1.3, -2.0); body.add(wing);
  for (const sx of [-0.7, 0.7]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.2), dark); st.position.set(sx, 1.1, -2.0); body.add(st); }
  for (const sx of [-0.68, 0.68]) { const hl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.06), glow('#fff6e0')); hl.position.set(sx, 0.78, 2.21); body.add(hl); }
  const tl = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.06), glow('#ff1744')); tl.position.set(0, 0.82, -2.21); body.add(tl);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), new THREE.MeshBasicMaterial({ color: '#2ef2ff', transparent: true, opacity: 0.35, toneMapped: false, depthWrite: false }));
  under.rotation.x = -Math.PI / 2; under.position.y = 0.06; car.add(under);
  shadowed(body);
  if (!isTouch) {
    const head = new THREE.SpotLight('#fff1d6', 22, 30, 0.55, 0.6, 1.2); head.position.set(0, 1, 2.2);
    head.target.position.set(0, 0, 12); body.add(head, head.target);
    const ug = new THREE.PointLight('#2ef2ff', 6, 7, 1.5); ug.position.y = 0.3; car.add(ug);
  }
}
const wheels = [];
{
  const tireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.38, 18), hubGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.4, 10);
  const hubMat = std('#d9d9e8', { metalness: 0.8, roughness: 0.3 });
  for (const [x, z] of [[-1.05, 1.4], [1.05, 1.4], [-1.05, -1.4], [1.05, -1.4]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.44, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const tire = new THREE.Mesh(tireGeo, dark); tire.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(hubGeo, hubMat); hub.rotation.z = Math.PI / 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.5), hubMat);
    spin.add(tire, hub, spoke); shadowed(pivot); car.add(pivot);
    wheels.push({ pivot, spin, front: z > 0 });
  }
}

const SPAWN = { x: 0, z: 12, h: Math.PI };
const C = { accel: 26, brake: 42, maxF: 31, maxR: 11, turn: 2.4, grip: 9, drift: 1.4, r: 1.35, G: 32 };
const st = { x: SPAWN.x, y: 0, z: SPAWN.z, vx: 0, vz: 0, vy: 0, h: SPAWN.h, steer: 0, spin: 0, grounded: true, air: 0, sinking: 0, pitch: 0, roll: 0, vf: 0 };
function resetCar() { Object.assign(st, { x: SPAWN.x, y: 0, z: SPAWN.z, vx: 0, vz: 0, vy: 0, h: SPAWN.h, sinking: 0, grounded: true }); }

/* ---------------- input ---------------- */
const keys = { fwd: false, back: false, left: false, right: false, brake: false };
const KEYMAP = { ArrowUp: 'fwd', KeyW: 'fwd', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'brake', ShiftLeft: 'brake', ShiftRight: 'brake' };
let started = false;
addEventListener('keydown', (e) => {
  if (!classic.hidden) { if (e.code === 'Escape') classic.hidden = true; return; }
  if (!started) { if (e.code === 'Enter' && loaded) start(); return; }
  const k = KEYMAP[e.code]; if (k) { keys[k] = true; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'Enter' && activePad) openUrl(activePad.url);
  if (e.code === 'KeyR') { resetCar(); toast('Reset'); }
  if (e.code === 'KeyH') horn();
  if (e.code === 'KeyM') toggleSound();
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.querySelectorAll('#touch button').forEach((b) => {
  const k = b.dataset.k;
  const on = (e) => { e.preventDefault(); keys[k] = true; b.classList.add('on'); b.setPointerCapture?.(e.pointerId); };
  const off = () => { keys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
});
let zoom = 1;
addEventListener('wheel', (e) => { zoom = clamp(zoom * (1 + e.deltaY * 0.001), 0.6, 1.9); }, { passive: true });
// click a billboard / totem
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downAt = null;
$('world').addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
$('world').addEventListener('pointerup', (e) => {
  if (!started || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(clickables, false)[0];
  if (hit) openUrl(hit.object.userData.url);
});
$('world').addEventListener('pointermove', (e) => {
  if (!started || isTouch) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  $('world').style.cursor = ray.intersectObjects(clickables, false).length ? 'pointer' : '';
});
function openUrl(url) { window.open(url, '_blank', 'noopener'); }
$('brand').onclick = (e) => { e.preventDefault(); resetCar(); };

/* ---------------- audio ---------------- */
let actx = null, master, eng1, eng2, engGain, engFilt, muted = false;
function initAudio() {
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    master = actx.createGain(); master.gain.value = 0.45; master.connect(actx.destination);
    engFilt = actx.createBiquadFilter(); engFilt.type = 'lowpass'; engFilt.frequency.value = 380;
    engGain = actx.createGain(); engGain.gain.value = 0.0;
    eng1 = actx.createOscillator(); eng1.type = 'sawtooth';
    eng2 = actx.createOscillator(); eng2.type = 'square';
    eng1.connect(engFilt); eng2.connect(engFilt); engFilt.connect(engGain).connect(master);
    eng1.start(); eng2.start();
  } catch { actx = null; }
}
function toggleSound() { muted = !muted; $('btn-sound').textContent = muted ? '🔇' : '🔊'; if (master) master.gain.value = muted ? 0 : 0.45; }
$('btn-sound').onclick = toggleSound;
function noise(dur = 0.3, freq = 800, vol = 0.4) {
  if (!actx || muted) return;
  const len = Math.floor(actx.sampleRate * dur), buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = actx.createGain(); g.gain.value = vol; src.connect(f).connect(g).connect(master); src.start();
}
function tone(freq, dur, type = 'sine', vol = 0.15, when = 0) {
  if (!actx || muted) return;
  const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}
function horn() { tone(370, 0.4, 'square', 0.08); tone(466, 0.4, 'square', 0.08); }

/* ---------------- UI bits ---------------- */
let toastT = 0;
function toast(text, ms = 1600) { const t = $('toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }
let activePad = null;
function setActivePad(p) {
  if (p === activePad) return;
  activePad = p;
  const card = $('card');
  if (!p) { card.hidden = true; return; }
  $('card-kicker').textContent = p.kicker; $('card-title').textContent = p.title; $('card-go').href = p.url;
  card.hidden = false; card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
  tone(880, 0.18, 'sine', 0.12); tone(1320, 0.25, 'sine', 0.1, 0.08);
}
function hideIntro() { const i = $('intro'); i.classList.add('gone'); setTimeout(() => i.remove(), 900); }
function start() {
  if (started) return; started = true; hideIntro(); initAudio();
  if (isTouch) $('touch').hidden = false;
  setTimeout(() => toast(`EP ${EPISODES[0].ep} IS LIVE ▲`, 2400), 900);
}
$('start').onclick = start;

/* minimap */
const mm = $('minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, s = (W / 2 - 6) / (ISLAND_R + 4), cx = W / 2;
  mg.clearRect(0, 0, W, W);
  mg.fillStyle = '#f0c088'; mg.beginPath(); mg.arc(cx, cx, ISLAND_R * s, 0, 7); mg.fill();
  mg.fillStyle = '#3fae7a'; mg.beginPath(); mg.arc(cx, cx, (ISLAND_R - 14) * s, 0, 7); mg.fill();
  mg.fillStyle = '#2a2340'; mg.beginPath(); mg.arc(cx, cx, 24 * s, 0, 7); mg.fill();
  for (const p of pads) { mg.fillStyle = p.color; mg.beginPath(); mg.arc(cx + p.x * s, cx + p.z * s, 2.4, 0, 7); mg.fill(); }
  mg.save(); mg.translate(cx + st.x * s, cx + st.z * s); mg.rotate(-st.h + Math.PI);
  mg.fillStyle = '#2ef2ff'; mg.strokeStyle = '#000'; mg.lineWidth = 1.5;
  mg.beginPath(); mg.moveTo(0, -7); mg.lineTo(5, 5); mg.lineTo(-5, 5); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}

/* ---------------- physics ---------------- */
const UP = new THREE.Vector3(0, 1, 0), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), idQ = new THREE.Quaternion();
let shake = 0;
function resolveStatic(o, r, y) {
  let hit = 0;
  for (const c of colliders) {
    if (y > c.top) continue;
    let nx, nz, d;
    if (c.type === 'c') { nx = o.x - c.x; nz = o.z - c.z; d = Math.hypot(nx, nz); if (d >= r + c.r || d === 0) continue; nx /= d; nz /= d; const pen = r + c.r - d; o.x += nx * pen; o.z += nz * pen; }
    else {
      const px = clamp(o.x, c.x - c.hw, c.x + c.hw), pz = clamp(o.z, c.z - c.hd, c.z + c.hd);
      nx = o.x - px; nz = o.z - pz; d = Math.hypot(nx, nz);
      if (d >= r) continue;
      if (d === 0) { // centre inside the box: push out along the shallow axis
        const ox = c.hw - Math.abs(o.x - c.x), oz = c.hd - Math.abs(o.z - c.z);
        if (ox < oz) { nx = Math.sign(o.x - c.x) || 1; nz = 0; o.x += nx * (ox + r); } else { nz = Math.sign(o.z - c.z) || 1; nx = 0; o.z += nz * (oz + r); }
      } else { nx /= d; nz /= d; o.x += nx * (r - d); o.z += nz * (r - d); }
    }
    const vn = o.vx * nx + o.vz * nz;
    if (vn < 0) { o.vx -= 1.35 * vn * nx; o.vz -= 1.35 * vn * nz; hit = Math.max(hit, -vn); }
  }
  return hit;
}
function wake(p) {
  if (!p.asleep) return; p.asleep = false; p.still = 0;
  for (const o of props) if (o.asleep && !o.gone && Math.hypot(o.x - p.x, o.z - p.z) < 2.2 && o.y > p.y + 0.3) wake(o);
}
function restHeight(p) {
  if (p.cube) return p.half;
  tmpV.set(0, 1, 0).applyQuaternion(p.mesh.quaternion);
  const uy = Math.abs(tmpV.y); return uy * p.half + Math.sqrt(Math.max(0, 1 - uy * uy)) * p.rad;
}
function settle(p, k) {
  // ease the prop toward a resting orientation (flat face / upright / on its side)
  let axis, target;
  if (p.cube) {
    let best = -1;
    for (const a of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      const v = new THREE.Vector3(...a).applyQuaternion(p.mesh.quaternion);
      if (Math.abs(v.y) > best) { best = Math.abs(v.y); axis = v.multiplyScalar(Math.sign(v.y) || 1); }
    }
    target = UP;
  } else {
    axis = new THREE.Vector3(0, 1, 0).applyQuaternion(p.mesh.quaternion);
    target = Math.abs(axis.y) > 0.75 ? new THREE.Vector3(0, Math.sign(axis.y), 0) : new THREE.Vector3(axis.x, 0, axis.z).normalize();
    if (!isFinite(target.x)) return;
  }
  tmpQ.setFromUnitVectors(axis.normalize(), target);
  p.mesh.quaternion.premultiply(idQ.clone().slerp(tmpQ, k));
}
function stepProps(dt) {
  for (const p of props) {
    if (p.asleep || p.gone) continue;
    p.v.y -= C.G * dt;
    p.x += p.v.x * dt; p.y += p.v.y * dt; p.z += p.v.z * dt;
    const o = { x: p.x, z: p.z, vx: p.v.x, vz: p.v.z };
    resolveStatic(o, p.r, p.y); p.x = o.x; p.z = o.z; p.v.x = o.vx * 0.7; p.v.z = o.vz * 0.7;
    const floor = groundH(p.x, p.z) + restHeight(p);
    let onGround = false;
    if (p.y <= floor) {
      p.y = floor; onGround = true;
      if (p.v.y < 0) p.v.y = p.v.y < -3 ? -p.v.y * 0.25 : 0;
      const f = Math.exp(-3.2 * dt); p.v.x *= f; p.v.z *= f; p.w.multiplyScalar(Math.exp(-3.5 * dt));
    }
    const wl = p.w.length();
    if (wl > 1e-3) { tmpQ.setFromAxisAngle(tmpV.copy(p.w).divideScalar(wl), wl * dt); p.mesh.quaternion.premultiply(tmpQ); }
    if (onGround && wl < 3) settle(p, Math.min(1, dt * 6));
    if (onGround && p.v.lengthSq() < 0.05 && wl < 0.2) { p.still += dt; if (p.still > 1) p.asleep = true; } else p.still = 0;
    if (p.y < -1.5) { p.gone = true; p.mesh.visible = false; }
    p.mesh.position.set(p.x, p.y, p.z);
  }
  // prop vs prop
  for (let i = 0; i < props.length; i++) {
    const a = props[i]; if (a.gone) continue;
    for (let j = i + 1; j < props.length; j++) {
      const b = props[j]; if (b.gone || (a.asleep && b.asleep)) continue;
      if (Math.abs(a.y - b.y) > (a.half + b.half) * 0.8) continue;
      let nx = b.x - a.x, nz = b.z - a.z; const d = Math.hypot(nx, nz), min = a.r + b.r;
      if (d >= min || d === 0) continue;
      nx /= d; nz /= d; const pen = (min - d) / 2;
      wake(a); wake(b);
      a.x -= nx * pen; a.z -= nz * pen; b.x += nx * pen; b.z += nz * pen;
      const rel = (a.v.x - b.v.x) * nx + (a.v.z - b.v.z) * nz;
      if (rel > 0) {
        const J = (1.4 * rel) / (1 / a.mass + 1 / b.mass);
        a.v.x -= (J / a.mass) * nx; a.v.z -= (J / a.mass) * nz; b.v.x += (J / b.mass) * nx; b.v.z += (J / b.mass) * nz;
        b.w.x += nz * rel * 1.5; b.w.z -= nx * rel * 1.5;
      }
    }
  }
}
function carHitsProps() {
  for (const p of props) {
    if (p.gone || p.y - restHeight(p) > st.y + 1.4) continue;
    let nx = p.x - st.x, nz = p.z - st.z; const d = Math.hypot(nx, nz), min = C.r + p.r;
    if (d >= min || d === 0) continue;
    nx /= d; nz /= d;
    p.x += nx * (min - d); p.z += nz * (min - d);
    const rel = (st.vx - p.v.x) * nx + (st.vz - p.v.z) * nz;
    if (rel <= 0) continue;
    wake(p);
    const mc = 8, J = (1.5 * rel) / (1 / mc + 1 / p.mass);
    p.v.x += (J / p.mass) * nx; p.v.z += (J / p.mass) * nz; p.v.y += Math.min(rel * 0.45, 9);
    st.vx -= (J / mc) * nx * 0.6; st.vz -= (J / mc) * nz * 0.6;
    p.w.set(nz * rel * 1.2 + rand(-2, 2), rand(-3, 3), -nx * rel * 1.2 + rand(-2, 2));
    if (rel > 3) noise(0.15, p.kind === 'crate' ? 500 : 1400, Math.min(0.5, rel * 0.03));
    if (p.kind === 'pin') bowlingHit();
  }
}
let bowlT = null;
function bowlingHit() {
  if (bowlT) return;
  bowlT = setTimeout(() => {
    const down = pins.filter((p) => { tmpV.set(0, 1, 0).applyQuaternion(p.mesh.quaternion); return p.gone || tmpV.y < 0.6 || Math.hypot(p.x - p.home[0], p.z - p.home[2]) > 1.2; }).length;
    toast(down === 10 ? 'STRIKE! 🎳' : `${down} PIN${down === 1 ? '' : 'S'}!`, 2000);
    if (down === 10) { tone(523, 0.15, 'square', 0.08); tone(659, 0.15, 'square', 0.08, 0.12); tone(784, 0.3, 'square', 0.08, 0.24); }
    setTimeout(() => { bowlT = null; resetPinsWhenClear(); }, 4000);
  }, 2500);
}
function resetPinsWhenClear() {
  if (Math.hypot(st.x + 52, st.z + 34) < 14) { setTimeout(resetPinsWhenClear, 1500); return; }
  for (const p of pins) {
    Object.assign(p, { x: p.home[0], y: p.home[1], z: p.home[2], asleep: true, gone: false });
    p.v.set(0, 0, 0); p.w.set(0, 0, 0); p.mesh.visible = true; p.mesh.quaternion.identity(); p.mesh.position.set(p.x, p.y, p.z);
  }
}

function stepCar(dt) {
  const fx = Math.sin(st.h), fz = Math.cos(st.h), lx = fz, lz = -fx;
  let vf = st.vx * fx + st.vz * fz, vl = st.vx * lx + st.vz * lz;
  const ctl = started && !st.sinking;
  const thr = ctl ? (keys.fwd ? 1 : 0) - (keys.back ? 1 : 0) : 0;
  const steerT = ctl ? (keys.left ? 1 : 0) - (keys.right ? 1 : 0) : 0;
  st.steer += (steerT - st.steer) * Math.min(1, dt * 7);
  const drifting = ctl && keys.brake;
  if (st.grounded) {
    if (thr > 0) vf += (vf < -0.5 ? C.brake : C.accel * (1 - Math.max(0, vf) / (C.maxF * 1.15))) * dt;
    else if (thr < 0) vf -= (vf > 0.5 ? C.brake : C.accel * 0.7) * dt;
    else vf -= Math.sign(vf) * Math.min(Math.abs(vf), 5 * dt);
    if (drifting) vf -= vf * 0.9 * dt;
    vf = clamp(vf, -C.maxR, C.maxF);
    vl *= Math.exp(-(drifting ? C.drift : C.grip) * dt);
    st.h += st.steer * C.turn * clamp(vf / 7, -1, 1) * (drifting ? 1.45 : 1) * dt * (1 - Math.min(0.35, Math.abs(vf) / 90));
  } else {
    st.h += st.steer * 0.8 * dt;
  }
  if (st.sinking) { vf *= Math.exp(-4 * dt); vl *= Math.exp(-4 * dt); }
  st.vx = fx * vf + lx * vl; st.vz = fz * vf + lz * vl; st.vf = vf;

  const px = st.x, pz = st.z, py = st.y;
  st.x += st.vx * dt; st.z += st.vz * dt;
  // ramp sides act as walls
  const gNew = groundH(st.x, st.z);
  if (st.grounded && gNew - st.y > 0.6) { st.x = px; st.z = pz; st.vx *= -0.3; st.vz *= -0.3; }
  const impact = resolveStatic(st, C.r, st.y);
  if (impact > 5) { shake = Math.min(1, impact / 25); noise(0.25, 300, Math.min(0.6, impact * 0.03)); }
  carHitsProps();

  const g = groundH(st.x, st.z);
  if (st.grounded) {
    if (g < st.y - 0.25) { st.grounded = false; st.air = 0; }
    else { st.vy = (g - py) / dt; st.y = g; }
  }
  if (!st.grounded) {
    st.air += dt; st.vy -= C.G * dt; st.y += st.vy * dt;
    if (st.y <= g) {
      if (st.air > 0.9 && !st.sinking) toast(st.air > 1.4 ? 'MEGA AIR! 🚀' : 'BIG AIR!', 1200);
      if (st.vy < -10) { shake = Math.min(1, -st.vy / 30); noise(0.2, 250, 0.4); }
      st.y = g; st.vy = 0; st.grounded = true;
    }
  }
  // the sea
  if (!st.sinking && st.y < -0.9) { st.sinking = 1; toast('SPLASH! 🌊', 1400); noise(0.9, 1800, 0.5); setTimeout(() => { resetCar(); toast('Back on the island'); }, 1400); }

  // visuals
  let tp = 0, tr = 0;
  if (st.grounded) {
    tp = Math.atan2(groundH(st.x + fx * 1.6, st.z + fz * 1.6) - groundH(st.x - fx * 1.6, st.z - fz * 1.6), 3.2);
    tr = Math.atan2(groundH(st.x + lx, st.z + lz) - groundH(st.x - lx, st.z - lz), 2);
    tp -= thr * 0.03 * (Math.abs(vf) < C.maxF - 1 ? 1 : 0);
    tr += st.steer * clamp(vf / C.maxF, -1, 1) * 0.07;
  } else tp = clamp(st.vy * 0.03, -0.5, 0.4);
  st.pitch += (tp - st.pitch) * Math.min(1, dt * 10); st.roll += (tr - st.roll) * Math.min(1, dt * 8);
  car.position.set(st.x, st.y, st.z); car.rotation.y = st.h;
  body.rotation.set(-st.pitch, 0, -st.roll);
  st.spin += (vf * dt) / 0.44;
  for (const w of wheels) { w.spin.rotation.x = st.spin; if (w.front) w.pivot.rotation.y = st.steer * 0.45; }

  if (actx && eng1) {
    const t = actx.currentTime, f = 42 + Math.abs(vf) * 4.2 + (thr ? 8 : 0);
    eng1.frequency.setTargetAtTime(f, t, 0.06); eng2.frequency.setTargetAtTime(f * 0.5, t, 0.06);
    engFilt.frequency.setTargetAtTime(300 + Math.abs(vf) * 30, t, 0.1);
    engGain.gain.setTargetAtTime(started ? 0.03 + Math.abs(thr) * 0.03 : 0, t, 0.1);
  }
}

/* ---------------- camera + loop ---------------- */
const camOffset = new THREE.Vector3(0, 10.5, 17), camLook = new THREE.Vector3(0, 0, 0), camTmp = new THREE.Vector3();
const clock = new THREE.Clock();
let idleA = 0, minimapT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 30);
  const t = clock.elapsedTime;
  // fixed sub-steps keep collisions stable
  const n = Math.ceil(dt / (1 / 120));
  for (let i = 0; i < n; i++) { stepCar(dt / n); stepProps(dt / n); }

  if (started) {
    camTmp.set(st.x + st.vx * 0.22, st.y, st.z + st.vz * 0.22);
    camLook.lerp(camTmp, 1 - Math.exp(-dt * 5));
    camTmp.copy(camOffset).multiplyScalar(zoom * (camera.aspect < 1 ? 1.45 : 1)).add(camLook);
    camera.position.lerp(camTmp, 1 - Math.exp(-dt * 4));
  } else {
    idleA += dt * 0.06;
    camLook.set(0, 0, -12);
    camera.position.set(Math.sin(idleA) * 70, 34, Math.cos(idleA) * 70 - 12);
  }
  camera.lookAt(camLook.x, camLook.y + 1.2, camLook.z);
  if (shake > 0) { camera.position.x += rand(-1, 1) * shake * 0.5; camera.position.y += rand(-1, 1) * shake * 0.5; shake = Math.max(0, shake - dt * 3); }

  sky.position.copy(camera.position);
  sunDisc.position.set(camera.position.x - 260, 40, camera.position.z - 720); sunDisc.lookAt(camera.position);
  water.material.uniforms.uTime.value = t;
  sun.position.set(car.position.x + SUN_DIR.x * 70, SUN_DIR.y * 70, car.position.z + SUN_DIR.z * 70);
  sun.target.position.copy(car.position);

  // pads
  let near = null, best = 1e9;
  for (const p of pads) {
    const d = Math.hypot(st.x - p.x, st.z - p.z), inside = d < p.r + 0.5;
    p.halo.material.opacity += ((inside ? 1 : 0.25 + 0.15 * Math.sin(t * 3 + p.x)) - p.halo.material.opacity) * Math.min(1, dt * 8);
    const s = inside ? 1 + 0.08 * Math.sin(t * 8) : 1; p.halo.scale.set(s, s, 1);
    if (inside && d < best) { best = d; near = p; }
  }
  setActivePad(started ? near : null);

  const kmh = Math.round(Math.abs(st.vf) * 3.6);
  $('speed').firstElementChild.textContent = kmh;
  if ((minimapT += dt) > 1 / 20) { minimapT = 0; drawMinimap(); }

  composer ? composer.render() : renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// debugging helpers for the console: __nbp.sim(2, {fwd:true}) advances physics 2 s
window.__nbp = { st, props, pads, keys, sim(sec, k = {}) { Object.assign(keys, k); for (let i = 0; i < sec * 120; i++) { stepCar(1 / 120); stepProps(1 / 120); } for (const q in k) keys[q] = false; return { x: +st.x.toFixed(1), y: +st.y.toFixed(2), z: +st.z.toFixed(1), v: +st.vf.toFixed(1), air: st.grounded ? 0 : 1 }; } };
