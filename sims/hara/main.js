import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {runSim} from '../kit/runtime.js';
import {createStage} from '../kit/stage3d.js';
import {clamp01, easeInOutCubic, easeOutBack, easeOutCubic, hash, keyed, lerp, prog, rng, smooth} from '../kit/util.js';
import TL from './timeline.json';
import WORDS from './words.json';

// "Hara": a Hijazi alley at golden hour, built in code, told as "how was this
// made?". A cartoon narrator walks up the alley, the world turns to grey clay
// and sinks into a grid ("it's code"), code panels type around him, then six
// layers rebuild it: world, colour, character, camera, light, finish. A review
// card ticks the shots and catches one dark lantern, which gets fixed. Ends on
// a comment bar typing the keyword. 9:16, word-by-word Arabic captions from
// words.json (sims/hara/voice.py places the voice-over on timeline.json).

const L = Object.fromEntries(TL.layers.map((l) => [l.id, l.at]));

const DEFAULTS = {
  duration: TL.duration,
  fps: TL.fps,
  theme: 'dark',
  hud: {enabled: false, title: 'hara', subtitle: ''},
  director: {enabled: false},
  watermark: '',
  seed: 1447,
};

// Palette: every colour in the piece.
const P = {
  stone: ['#ecd9b8', '#f3e8d4', '#e3c9a0', '#efdcc0'],
  band: '#d6b88c',
  wood: '#6b3f22',
  woodDark: '#4a2a16',
  roshan: ['#2e7f7b', '#3f6e3a', '#7a4a2a', '#3d6a8c', '#2e7f7b'],
  floor: '#d8c09a',
  ground: '#cdb38c',
  palmTrunk: '#8a6a45',
  palmLeaf: '#4f7d35',
  plant: '#5a8a3c',
  pot: '#b86a3c',
  minaret: '#f4ece0',
  thobe: '#f5f1e8',
  skin: '#fdfaf4',
  cap: '#f7f7f4',
  scarf: '#2f8f5b',
  sandal: '#7a4a2a',
  ink: '#1b1b1f',
  cheek: '#f4a9a0',
  lantern: '#ffb04a',
  clay: '#b8babd',
  clayFloor: '#a4a6a9',
  skyTop: '#5b88c6',
  skyBot: '#f7c98f',
  skyTopFlat: '#9cbde0',
  skyBotFlat: '#e4ecf1',
  skyTopGray: '#8f9296',
  skyBotGray: '#c7c9cc',
  sunGold: '#ffcf96',
  sunFlat: '#ffffff',
  gold: '#f2b632',
  red: '#ff4d4d',
  ok: '#3ddc84',
};

const CODE = [
  {
    file: 'world.js',
    at: [-190, -540],
    lines: ['const alley = street({ length: 40 })', 'for (const h of houses) {', "  h.roshan = lattice('teal')", '}'],
  },
  {
    file: 'hero.js',
    at: [200, -320],
    lines: ['const hero = character({', "  cap: 'white', scarf: 'green'", '})', 'hero.walk(3.2)'],
  },
  {
    file: 'light.js',
    at: [0, -760],
    lines: ['sun.set({ hour: 17.5 })', 'lanterns.forEach(l => l.on())', 'bloom(0.6)'],
  },
];

const REVIEW = ['الإطار الأول جاهز', 'النص واضح على الجوال', 'تركيز واحد بكل لقطة', 'الفوانيس كلها شغّالة'];

runSim(DEFAULTS, async ({cfg, canvas, capture}) => {
  await document.fonts.load('900 40px Cairo', 'حارة').catch(() => {});
  const hudStub = {viewport: () => ({top: 0, bottom: 0})};
  const st = createStage(canvas, hudStub, {
    bg: P.skyBot,
    fov: 46,
    bloom: {strength: 0.5, radius: 0.5, threshold: 0.82},
    capture,
  });
  const {scene, camera, renderer} = st;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  // soft image-based fill, ambient occlusion in the corners, shallow depth of field
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const gtao = new GTAOPass(scene, camera, 540, 960);
  gtao.updateGtaoMaterial({radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.4, samples: 12});
  gtao.blendIntensity = 1;
  st.composer.insertPass(gtao, 1);
  const bokeh = new BokehPass(scene, camera, {focus: 5, aperture: 0.0016, maxblur: 0.008});
  st.composer.insertPass(bokeh, 2);
  const R = rng(cfg.seed);

  // ---------- textures (greyscale; colour comes from the material) ----------
  const canvasTex = (size, draw, rep = true) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const tr = rng(7);
  const stoneTex = canvasTex(256, (g, s) => {
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const v = 222 + Math.floor(tr() * 30);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(tr() * s, tr() * s, 20 + tr() * 50, 10 + tr() * 18);
    }
    g.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < s; y += 32) g.fillRect(0, y, s, 2);
  });
  const latticeTex = canvasTex(128, (g, s) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 3;
    for (let i = -s; i < s * 2; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s, s);
      g.moveTo(i, s);
      g.lineTo(i + s, 0);
      g.stroke();
    }
    g.strokeStyle = 'rgba(0,0,0,0.7)';
    g.lineWidth = 8;
    g.strokeRect(0, 0, s, s);
  }, false);
  const tileTex = canvasTex(256, (g, s) => {
    g.fillStyle = '#eeeeee';
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const v = 215 + Math.floor(tr() * 35);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x * 64 + ((y % 2) * 32) % 64, y * 64, 62, 62);
      }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i <= 4; i++) g.fillRect(0, i * 64 - 1, s, 2);
  });

  // Box with UVs scaled to its size so textures tile at a constant density.
  const box = (w, h, d, tile = 1.6) => {
    // soft bevels catch the light like a toy model; UVs scaled by face axis
    const r = Math.min(0.08, Math.min(w, h, d) * 0.22);
    const geo = new RoundedBoxGeometry(w, h, d, 2, r);
    const uv = geo.attributes.uv;
    const n = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const ax = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
      const a = ax.indexOf(Math.max(...ax));
      const [du, dv] = a === 0 ? [d, h] : a === 1 ? [w, d] : [w, h];
      uv.setXY(i, (uv.getX(i) * du) / tile, (uv.getY(i) * dv) / tile);
    }
    return geo;
  };

  // ---------- paintable materials ----------
  const CLAY = new THREE.Color(P.clay);
  const paints = []; // {m, c, z, group}
  const mat = (hex, group, z, {clay, ...opts} = {}) => {
    const m = new THREE.MeshStandardMaterial({color: hex, roughness: 0.88, metalness: 0, ...opts});
    paints.push({m, c: new THREE.Color(hex), z, group, clay: clay ? new THREE.Color(clay) : CLAY});
    return m;
  };
  const mesh = (geo, m, parent, x = 0, y = 0, z = 0, shadow = true) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  // ---------- sky + fog ----------
  const skyU = {uTop: {value: new THREE.Color()}, uBot: {value: new THREE.Color()}};
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyU,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 uTop; uniform vec3 uBot; varying vec3 vP; void main(){ float h = clamp(normalize(vP).y * 2.2 + 0.08, 0.0, 1.0); gl_FragColor = vec4(mix(uBot, uTop, pow(h, 0.8)), 1.0); }',
    }),
  );
  scene.add(sky);
  scene.fog = new THREE.Fog(P.skyBot, 30, 95);

  // ---------- ground ----------
  const world = new THREE.Group();
  scene.add(world);
  const floorMat = mat(P.floor, 'world', 0, {map: tileTex, clay: P.clayFloor});
  tileTex.repeat.set(3, 40);
  const floor = mesh(new THREE.PlaneGeometry(5.6, 120), floorMat, scene, 0, 0, -30, false);
  floor.rotation.x = -Math.PI / 2;
  const groundMat = mat(P.ground, 'world', 0, {clay: P.clayFloor});
  const ground = mesh(new THREE.PlaneGeometry(300, 300), groundMat, scene, 0, -0.01, -40, false);
  ground.rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(80, 80, '#6d7074', '#8a8d91');
  grid.position.set(0, 0.012, -10);
  grid.material.transparent = true;
  scene.add(grid);

  // ---------- buildings ----------
  // Each piece of the world is a group that scales up from y = 0 (sink / rise)
  // and owns its materials, so the colour wave can sweep by z.
  const pieces = []; // {g, z}
  const ALLEY = 2.5; // half width to the facades
  const lanternAnchors = [];
  for (const side of [-1, 1]) {
    let z = 7;
    while (z > -38) {
      const len = 3 + R() * 1.8;
      const zc = z - len / 2;
      const h = 6.5 + R() * 5;
      const dep = 4;
      const g = new THREE.Group();
      g.position.set(side * ALLEY, 0, zc);
      world.add(g);
      pieces.push({g, z: zc});
      const sx = -side; // facade normal points into the alley
      const stone = mat(P.stone[Math.floor(R() * P.stone.length)], 'world', zc, {map: stoneTex});
      mesh(box(dep, h, len), stone, g, side * (dep / 2), h / 2, 0);
      const band = mat(P.band, 'world', zc);
      const floors = Math.max(2, Math.floor(h / 3));
      for (let f = 1; f <= floors; f++) {
        const y = Math.min(h - 0.1, f * 3);
        mesh(box(0.14, 0.14, len), band, g, sx * 0.07, y, 0, false);
      }
      for (let k = 0; k < Math.floor(len / 0.6); k += 2)
        mesh(box(0.25, 0.32, 0.3), band, g, sx * 0.12, h + 0.16, -len / 2 + 0.3 + k * 0.6, false);
      const wood = mat(P.wood, 'world', zc);
      const woodDark = mat(P.woodDark, 'world', zc);
      mesh(box(0.12, 2.2, 1.1), woodDark, g, sx * 0.02, 1.1, (R() - 0.5) * (len - 1.6), false);
      for (let f = 1; f < floors; f++) {
        const y0 = f * 3 + 0.45;
        if (R() < 0.78) {
          const rw = 1.2 + R() * 0.9;
          const rz = (R() - 0.5) * Math.max(0, len - rw - 0.4);
          const rc = mat(P.roshan[Math.floor(R() * P.roshan.length)], 'world', zc, {map: latticeTex});
          mesh(box(0.55, 2.1, rw), rc, g, sx * 0.3, y0 + 1.05, rz);
          mesh(box(0.7, 0.12, rw + 0.16), wood, g, sx * 0.36, y0 + 2.16, rz, false);
          mesh(box(0.62, 0.22, rw + 0.08), woodDark, g, sx * 0.32, y0 - 0.1, rz, false);
        } else {
          mesh(box(0.08, 0.9, 0.6), woodDark, g, sx * 0.03, y0 + 1, (R() - 0.5) * (len - 1), false);
        }
      }
      if (side === -1) lanternAnchors.push(zc);
      // potted plant by some doors
      if (R() < 0.45) {
        const pot = mat(P.pot, 'world', zc);
        const plant = mat(P.plant, 'world', zc);
        const pz = (R() - 0.5) * (len - 1);
        mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 12), pot, g, sx * 0.4, 0.2, pz);
        mesh(new THREE.SphereGeometry(0.34, 12, 8), plant, g, sx * 0.4, 0.62, pz);
      }
      z -= len + 0.02;
    }
  }
  // end of the alley: a low wall and a minaret beyond it
  {
    const g = new THREE.Group();
    g.position.set(0, 0, -40);
    world.add(g);
    pieces.push({g, z: -40});
    const s = mat(P.stone[1], 'world', -40, {map: stoneTex});
    mesh(box(10, 5, 2), s, g, 0, 2.5, 0);
    const m = new THREE.Group();
    m.position.set(0.6, 0, -50);
    world.add(m);
    pieces.push({g: m, z: -50});
    const mm = mat(P.minaret, 'world', -50);
    const md = mat(P.band, 'world', -50);
    mesh(new THREE.CylinderGeometry(1.1, 1.3, 14, 20), mm, m, 0, 7, 0);
    mesh(new THREE.CylinderGeometry(1.6, 1.4, 0.5, 20), md, m, 0, 14.2, 0);
    mesh(new THREE.CylinderGeometry(0.8, 0.95, 4, 20), mm, m, 0, 16.4, 0);
    mesh(new THREE.CylinderGeometry(1.15, 1.05, 0.35, 20), md, m, 0, 18.5, 0);
    mesh(new THREE.ConeGeometry(0.85, 2.6, 20), mm, m, 0, 20, 0);
    mesh(new THREE.SphereGeometry(0.16, 10, 8), mat(P.gold, 'world', -50), m, 0, 21.45, 0);
  }
  // palms behind the right-hand wall
  for (const [px, pz] of [[1.9, -14], [-1.95, -26]]) {
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    world.add(g);
    pieces.push({g, z: pz});
    const trunk = mat(P.palmTrunk, 'world', pz);
    const leaf = mat(P.palmLeaf, 'world', pz, {side: THREE.DoubleSide});
    for (let k = 0; k < 8; k++) mesh(new THREE.CylinderGeometry(0.17, 0.22, 1.05, 8), trunk, g, Math.sin(k * 0.3) * 0.08, 0.5 + k * 1.0, 0);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const f = mesh(new THREE.ConeGeometry(0.28, 2.6, 4), leaf, g, Math.cos(a) * 1.05, 8.2, Math.sin(a) * 1.05);
      f.scale.set(1, 1, 0.25);
      f.rotation.set(0, -a, 0);
      f.rotateZ(-Math.PI / 2 - 0.45);
    }
  }

  // ---------- lanterns on wires ----------
  const lanterns = []; // {m, wire group, z}
  const lanternZ = [-3.2, -9.5, -16, -22.5, -29];
  for (const lz of lanternZ) {
    const g = new THREE.Group();
    g.position.set(0, 0, lz);
    world.add(g);
    pieces.push({g, z: lz});
    const wireM = mat('#3a2a20', 'world', lz);
    const wire = mesh(new THREE.CylinderGeometry(0.012, 0.012, ALLEY * 2, 4), wireM, g, 0, 5.6, 0, false);
    wire.rotation.z = Math.PI / 2;
    for (const lx of [-1.3, 0, 1.3]) {
      const sag = 5.6 - 0.25 * (1 - (lx / ALLEY) ** 2);
      const frame = mat(P.woodDark, 'world', lz);
      mesh(box(0.03, 5.6 - sag + 0.12, 0.03), frame, g, lx, sag + 0.0, 0, false);
      const glow = new THREE.MeshStandardMaterial({color: '#7a5a3a', emissive: P.lantern, emissiveIntensity: 0, roughness: 0.6});
      const body = mesh(box(0.24, 0.34, 0.24), glow, g, lx, sag - 0.25, 0, false);
      mesh(box(0.3, 0.06, 0.3), frame, g, lx, sag - 0.05, 0, false);
      mesh(box(0.3, 0.06, 0.3), frame, g, lx, sag - 0.45, 0, false);
      lanterns.push({m: glow, body, z: lz, x: lx});
    }
  }
  const BROKEN = lanterns.findIndex((l) => l.z === -9.5 && l.x === 1.3);

  // ---------- the narrator ----------
  const hero = new THREE.Group();
  scene.add(hero);
  const hm = (hex) => mat(hex, 'hero', 0, {roughness: 0.75});
  const body = new THREE.Group();
  hero.add(body);
  const thobe = hm(P.thobe);
  mesh(new THREE.CylinderGeometry(0.25, 0.37, 0.8, 24), thobe, body, 0, 0.68, 0);
  mesh(new THREE.SphereGeometry(0.25, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), thobe, body, 0, 1.06, 0);
  const headG = new THREE.Group();
  headG.position.set(0, 1.44, 0);
  body.add(headG);
  const skin = hm(P.skin);
  mesh(new THREE.SphereGeometry(0.42, 32, 20), skin, headG, 0, 0, 0);
  const ink = hm(P.ink);
  const eyes = [-0.135, 0.135].map((x) => {
    const e = mesh(new THREE.SphereGeometry(0.052, 12, 10), ink, headG, x, 0.06, 0.385, false);
    e.scale.set(1, 1.45, 0.6);
    return e;
  });
  for (const x of [-0.14, 0.14]) {
    const b = mesh(box(0.11, 0.024, 0.03), ink, headG, x, 0.19, 0.38, false);
    b.rotation.z = x > 0 ? -0.12 : 0.12;
  }
  const smile = mesh(new THREE.TorusGeometry(0.085, 0.016, 8, 20, Math.PI), ink, headG, 0, -0.07, 0.395, false);
  smile.rotation.z = Math.PI;
  const cheekM = hm(P.cheek);
  for (const x of [-0.24, 0.24]) {
    const c = mesh(new THREE.SphereGeometry(0.055, 10, 8), cheekM, headG, x, -0.04, 0.33, false);
    c.scale.set(1, 0.6, 0.35);
    c.lookAt(x * 4, -0.04, 2);
  }
  const capM = hm(P.cap);
  mesh(new THREE.SphereGeometry(0.44, 28, 12, 0, Math.PI * 2, 0, 0.95), capM, headG, 0, 0.0, 0);
  const capBand = mesh(new THREE.TorusGeometry(0.36, 0.022, 8, 32), hm(P.scarf), headG, 0, 0.255, 0, false);
  capBand.rotation.x = Math.PI / 2;
  const scarf = hm(P.scarf);
  const ring = mesh(new THREE.TorusGeometry(0.2, 0.075, 10, 24), scarf, body, 0, 1.08, 0.02);
  ring.rotation.x = Math.PI / 2;
  const tail = mesh(box(0.13, 0.46, 0.05), scarf, body, -0.11, 0.82, 0.27);
  tail.rotation.z = 0.08;
  tail.rotation.x = -0.12;
  const tail2 = mesh(box(0.13, 0.36, 0.05), scarf, body, 0.08, 0.86, 0.29);
  tail2.rotation.z = -0.1;
  tail2.rotation.x = -0.14;
  const limb = (x, y, len, r, m) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    body.add(pivot);
    mesh(new THREE.CapsuleGeometry(r, len, 6, 12), m, pivot, 0, -len / 2 - r * 0.4, 0);
    return pivot;
  };
  const armL = limb(-0.3, 0.98, 0.36, 0.068, thobe);
  const armR = limb(0.3, 0.98, 0.36, 0.068, thobe);
  for (const a of [armL, armR]) mesh(new THREE.SphereGeometry(0.085, 14, 10), skin, a, 0, -0.52, 0);
  const sandal = hm(P.sandal);
  const legL = limb(-0.12, 0.32, 0.12, 0.075, skin);
  const legR = limb(0.12, 0.32, 0.12, 0.075, skin);
  for (const l of [legL, legR]) mesh(box(0.17, 0.05, 0.3), sandal, l, 0, -0.29, 0.05);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight('#cfe0ff', '#c9a27a', 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(P.sunGold, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120});
  sun.shadow.radius = 7;
  sun.shadow.blurSamples = 16;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, -10);
  scene.add(sun, sun.target);

  // ---------- dust in the light ----------
  const DUST = 260;
  const dustBase = new Float32Array(DUST * 3);
  const dr = rng(99);
  for (let i = 0; i < DUST; i++) dustBase.set([(dr() - 0.5) * 4.6, 0.3 + dr() * 5, 5 - dr() * 22], i * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustBase.slice(), 3));
  const dustMat = new THREE.PointsMaterial({color: '#ffe2b0', size: 0.035, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending});
  scene.add(new THREE.Points(dustGeo, dustMat));

  // ---------- overlay (CSS px on a 1080-wide layout) ----------
  const ov = document.createElement('div');
  ov.className = 'h-ov';
  document.getElementById('app').appendChild(ov);
  ov.innerHTML = `
    <div class="h-warm"></div><div class="h-vig"></div><canvas class="h-grain" width="360" height="640"></canvas>
    <div class="h-code"></div>
    <div class="h-badge"><div class="h-bt"><span class="h-bn"></span><span class="h-pips"></span></div><div class="h-bname"></div></div>
    <div class="h-ring"></div>
    <div class="h-review"><div class="h-rt">مراجعة اللقطات</div>${REVIEW.map((r) => `<div class="h-row"><i></i><span>${r}</span></div>`).join('')}</div>
    <div class="h-cap"><span></span></div>
    <div class="h-cmt"><div class="h-cin"><span class="h-ctx"></span><i class="h-caret"></i></div><div class="h-send">إرسال</div></div>
    ${cfg.watermark ? `<div class="h-wm">${cfg.watermark}</div>` : ''}`;
  const $ = (s) => ov.querySelector(s);
  const codeBox = $('.h-code');
  const panels = CODE.map((c) => {
    const el = document.createElement('div');
    el.className = 'h-panel';
    el.innerHTML = `<div class="h-ph"><i></i><i></i><i></i><b>${c.file}</b></div><pre></pre>`;
    codeBox.appendChild(el);
    return {el, pre: el.querySelector('pre'), c};
  });
  const capEl = $('.h-cap span');
  const badge = $('.h-badge');
  const pips = $('.h-pips');
  pips.innerHTML = TL.layers.map(() => '<i></i>').join('');
  const pipEls = [...pips.children];
  const rows = [...ov.querySelectorAll('.h-row')];
  const review = $('.h-review');
  const ringEl = $('.h-ring');
  const cmt = $('.h-cmt');
  const ctx = $('.h-ctx');
  const caret = $('.h-caret');
  const send = $('.h-send');
  const warm = $('.h-warm');
  const vig = $('.h-vig');
  const grainEl = $('.h-grain');
  const gctx = grainEl.getContext('2d');
  const grainFrames = [];
  const gr = rng(5);
  for (let f = 0; f < 6; f++) {
    const img = gctx.createImageData(360, 640);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(gr() * 255);
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    grainFrames.push(img);
  }
  let ovScale = 1;

  // ---------- state over time ----------
  const fadeOut = (t, t0, d) => 1 - prog(t, t0, t0 + d, smooth);
  // finished look: on at the open (frame 0 is the finished scene), off when it
  // turns to clay, back on with the last layer
  const finishK = (t) => (t < L.finish ? fadeOut(t, TL.gray, 0.5) : prog(t, L.finish, L.finish + 1.2, smooth));
  const lightK = (t) => (t < L.light ? fadeOut(t, TL.gray, 0.5) : prog(t, L.light, L.light + 1.6, easeInOutCubic));
  const worldPaint = (z, t) => {
    if (t < L.color) return fadeOut(t, TL.gray, 0.5);
    const front = lerp(-56, 12, prog(t, L.color, L.color + 1.6, clamp01));
    return clamp01((front - z) / 4);
  };
  const heroPaint = (t) => (t < L.hero ? fadeOut(t, TL.gray, 0.5) : prog(t, L.hero, L.hero + 0.3, smooth));
  const sorted = [...pieces].sort((a, b) => a.z - b.z); // far first
  const pieceScale = (i, t) => {
    if (t < L.world) {
      const k = prog(t, TL.sink + (pieces.length - 1 - i) * 0.012, TL.sink + (pieces.length - 1 - i) * 0.012 + 0.55, (x) => clamp01(x) ** 3);
      return 1 - k;
    }
    return prog(t, L.world + i * 0.035, L.world + i * 0.035 + 0.6, easeOutBack);
  };

  const CAM = [
    [0, [0.15, 1.55, 5.7], [0, 1.3, -2]],
    [4.8, [0.05, 1.5, 5.0], [0, 1.3, -2]],
    [6.2, [0, 2.7, 6.8], [0, 1.05, 0]],
    [9.4, [0.3, 2.55, 6.4], [0, 1.1, 0]],
    [11.6, [0.7, 2.2, 7.4], [0, 1.6, -4]],
    [13.8, [-0.4, 1.8, 6.4], [0, 1.5, -3]],
    [15.9, [0.1, 1.5, 3.7], [0, 1.2, 0]],
    [17.2, [0.4, 10.5, 6.5], [0, 0.2, -1.6]],
    [18.5, [1.25, 0.75, 4.2], [0, 1.9, -2]],
    [20.6, [0.3, 1.35, 5.1], [0, 1.6, -4]],
    [23.0, [0.1, 1.5, 5.5], [0, 1.9, -5]],
    [26.6, [0.0, 1.55, 5.2], [0, 1.9, -5]],
    [32, [0.0, 1.45, 3.9], [0, 1.35, -2]],
  ];
  const CAM_POS = CAM.map((k) => [k[0], k[1]]);
  const CAM_TGT = CAM.map((k) => [k[0], k[2]]);
  const camAt = (t) => [keyed(CAM_POS, t), keyed(CAM_TGT, t)];

  const heroPose = (t) => {
    const walk = prog(t, 0, TL.walkEnd, (x) => 1 - Math.pow(1 - clamp01(x), 1.6));
    const z = lerp(-3.4, 0, walk);
    const speed = t < TL.walkEnd ? 1 - prog(t, TL.walkEnd - 0.5, TL.walkEnd, smooth) : 0;
    const ph = z * 5.2;
    const sw = Math.sin(ph) * 0.55 * speed;
    let aL = {x: -sw * 0.8, z: -0.12};
    let aR = {x: sw * 0.8, z: 0.12};
    const blend = (pose, w) => {
      aL = {x: lerp(aL.x, pose[0], w), z: lerp(aL.z, pose[1], w)};
      aR = {x: lerp(aR.x, pose[2], w), z: lerp(aR.z, pose[3], w)};
    };
    const win = (t0, t1, a = 0.3) => prog(t, t0, t0 + a, smooth) * (1 - prog(t, t1 - a, t1, smooth));
    // "how did I make this?": open palms
    blend([-0.5, -0.75, -0.5, 0.75], win(0.6, 2.1));
    // typing in the air while the code writes itself
    const ty = Math.sin(t * 15) * 0.12;
    blend([-1.15 + ty, -0.25, -1.15 - ty, 0.25], win(TL.code, TL.codeOut));
    // hello on the character layer
    blend([0, -0.12, -0.2, 2.55 + Math.sin(t * 13) * 0.3], win(L.hero + 0.25, L.hero + 1.9));
    // point up at the dark lantern
    blend([0, -0.12, -2.5, 0.35], win(TL.flag + 0.1, TL.fix + 0.4));
    // "want one?": open arms, then point down to the comment bar
    blend([-0.6, -0.9, -0.6, 0.9], win(TL.ask, TL.comment - 0.1));
    blend([0, -0.12, -0.9, -0.25], win(TL.comment + 0.1, TL.duration + 1));
    // pop on the character layer
    const pk = (t - L.hero) / 0.5;
    const pop = pk > 0 && pk < 1 ? Math.sin(pk * Math.PI) * (1 - pk) * 0.45 : 0;
    const breathe = Math.sin(t * 2.4) * 0.012;
    const bob = Math.abs(Math.sin(ph)) * 0.05 * speed;
    const n = Math.floor(t / 2.7);
    const bt = t - n * 2.7 - 0.6 - hash(n) * 1.6;
    const blink = bt > 0 && bt < 0.12 ? 0.15 : 1;
    return {z, sw: sw * speed, aL, aR, pop, breathe, bob, blink};
  };

  const tmp = new THREE.Color();
  const mix3 = (a, b, k) => tmp.set(a).lerp(new THREE.Color(b), k);
  const sunLow = new THREE.Vector3(-11, 6.5, -19);
  const sunHigh = new THREE.Vector3(3, 22, -2);

  const currentWord = (t) => {
    let w = null;
    for (const x of WORDS) if (x.t0 - 0.05 <= t) w = x;
    if (!w) return null;
    const last = WORDS.filter((x) => x.p === w.p).at(-1);
    return t <= last.t1 + 0.45 ? w : null;
  };

  return {
    resize() {
      st.resize();
      ovScale = innerWidth / 1080;
      ov.style.transform = `scale(${ovScale})`;
      ov.style.height = `${innerHeight / ovScale}px`;
    },
    render(t) {
      // world pieces
      sorted.forEach((p, i) => {
        const s = Math.max(0.0001, pieceScale(i, t));
        p.g.scale.set(1, s, 1);
        p.g.visible = s > 0.002;
      });
      for (const p of paints) {
        const k = p.group === 'hero' ? heroPaint(t) : worldPaint(p.z, t);
        p.m.color.copy(p.clay).lerp(p.c, k);
      }
      const wp = worldPaint(-60, t);
      const lk = lightK(t);
      const fk = finishK(t);
      const gray = 1 - wp;
      const skyTop = mix3(P.skyTopFlat, P.skyTop, lk).clone().lerp(new THREE.Color(P.skyTopGray), gray);
      const skyBot = mix3(P.skyBotFlat, P.skyBot, lk).clone().lerp(new THREE.Color(P.skyBotGray), gray);
      skyU.uTop.value.copy(skyTop);
      skyU.uBot.value.copy(skyBot);
      scene.fog.color.copy(skyBot);
      const gridK = t < TL.gray ? 0 : t < L.color ? prog(t, TL.gray, TL.gray + 0.5, smooth) : fadeOut(t, L.color + 0.4, 0.8);
      grid.material.opacity = gridK * 0.9;
      grid.visible = gridK > 0.01;

      // light
      sun.position.copy(sunHigh).lerp(sunLow, lk).add(sun.target.position);
      sun.color.set(P.sunFlat).lerp(new THREE.Color(P.sunGold), lk);
      sun.intensity = lerp(0.9, 2.9, lk);
      hemi.intensity = lerp(1.9, 0.95, lk);
      hemi.color.set('#e8eef5').lerp(new THREE.Color('#bcd2ff'), lk);
      renderer.toneMappingExposure = lerp(1.0, 1.05, fk);
      lanterns.forEach((l, i) => {
        let on = t < L.light ? lk : prog(t, L.light + 0.3 + (i % 9) * 0.08, L.light + 0.6 + (i % 9) * 0.08, smooth);
        if (i === BROKEN && t >= L.light) {
          on = prog(t, TL.fix, TL.fix + 0.15, clamp01) * (0.75 + 0.25 * Math.sin(Math.min(1, (t - TL.fix) / 0.4) * 18));
          if (t > TL.fix + 0.4) on = 1;
        }
        l.m.emissiveIntensity = on * lerp(1.2, 2.2, fk);
      });
      st.bloomPass.strength = lerp(0.18, 0.55, fk);
      st.bloomPass.threshold = lerp(0.95, 0.8, fk);

      // dust
      dustMat.opacity = fk * 0.75;
      const dp = dustGeo.attributes.position.array;
      for (let i = 0; i < DUST; i++) {
        const b = i * 3;
        dp[b] = dustBase[b] + Math.sin(t * 0.35 + i) * 0.25;
        dp[b + 1] = dustBase[b + 1] + Math.sin(t * 0.27 + i * 1.7) * 0.3;
        dp[b + 2] = dustBase[b + 2] + Math.cos(t * 0.31 + i * 0.6) * 0.25;
      }
      dustGeo.attributes.position.needsUpdate = true;

      // narrator
      const h = heroPose(t);
      hero.position.set(0, h.bob, h.z);
      body.scale.set(1 + h.pop * 0.4, 1 - h.pop + h.breathe, 1 + h.pop * 0.4);
      armL.rotation.set(h.aL.x, 0, h.aL.z);
      armR.rotation.set(h.aR.x, 0, h.aR.z);
      legL.rotation.x = h.sw;
      legR.rotation.x = -h.sw;
      for (const e of eyes) e.scale.y = 1.45 * h.blink;
      const [cp, ct] = camAt(t);
      const shake = 0.012;
      camera.position.set(cp[0] + Math.sin(t * 0.9) * shake, cp[1] + Math.sin(t * 1.3) * shake, cp[2]);
      camera.lookAt(ct[0], ct[1], ct[2]);
      headG.rotation.y = Math.atan2(cp[0] - hero.position.x, cp[2] - hero.position.z) * 0.6 + Math.sin(t * 0.8) * 0.04;
      headG.rotation.x = -Math.atan2(cp[1] - 1.5, Math.max(1, cp[2] - h.z)) * 0.35;
      headG.rotation.z = Math.sin(t * 1.1) * 0.03;

      scene.environmentIntensity = lerp(0.55, 0.3, lk);
      bokeh.uniforms.focus.value = camera.position.distanceTo(new THREE.Vector3(0, 1.2, h.z));
      bokeh.uniforms.aperture.value = lerp(0.0004, 0.0016, fk);
      st.render();

      // ----- overlay -----
      warm.style.opacity = (fk * 0.12).toFixed(3);
      vig.style.opacity = (0.35 + fk * 0.65).toFixed(3);
      grainEl.style.opacity = (fk * 0.045).toFixed(3);
      gctx.putImageData(grainFrames[Math.floor(t * cfg.fps) % grainFrames.length], 0, 0);

      // code panels
      panels.forEach((p, i) => {
        const t0 = TL.code + i * 0.3;
        const a = prog(t, t0, t0 + 0.35, easeOutBack) * fadeOut(t, TL.codeOut + i * 0.06, 0.3);
        p.el.style.opacity = clamp01(a).toFixed(3);
        const s = st.project([0, 1.45, h.z]);
        const x = Math.min(1080 - 290, Math.max(290, s.x / ovScale + p.c.at[0]));
        const y = Math.max(110, s.y / ovScale + p.c.at[1]);
        p.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${0.7 + 0.3 * clamp01(a)})`;
        const text = p.c.lines.join('\n');
        const n = Math.floor(Math.max(0, t - t0 - 0.2) * 42);
        p.pre.textContent = text.slice(0, n) + (n < text.length && a > 0 ? '▍' : '');
      });

      // layer badge
      const li = TL.layers.reduce((acc, l, i) => (t >= l.at ? i : acc), -1);
      const ba = li < 0 ? 0 : prog(t, TL.layers[0].at, TL.layers[0].at + 0.3, smooth) * fadeOut(t, TL.review - 0.3, 0.3);
      badge.style.opacity = ba.toFixed(3);
      if (li >= 0) {
        const l = TL.layers[li];
        badge.querySelector('.h-bn').textContent = `طبقة ${String(li + 1).padStart(2, '0')}/${String(TL.layers.length).padStart(2, '0')}`;
        const nm = badge.querySelector('.h-bname');
        nm.textContent = l.name;
        const k = prog(t, l.at, l.at + 0.28, easeOutBack);
        nm.style.transform = `translateY(${(1 - k) * 18}px) scale(${0.85 + 0.15 * k})`;
        pipEls.forEach((e, j) => e.classList.toggle('on', j <= li));
      }

      // review card + lantern ring
      const ra = prog(t, TL.review, TL.review + 0.35, easeOutCubic) * fadeOut(t, TL.reviewOut, 0.35);
      review.style.opacity = ra.toFixed(3);
      review.style.transform = `translateY(${(1 - ra) * -30}px)`;
      rows.forEach((r, i) => {
        const tick = TL.review + 0.45 + i * 0.42;
        const isBad = i === rows.length - 1;
        let state = t >= tick ? 'ok' : '';
        if (isBad && t >= TL.flag) state = t >= TL.fix ? 'ok' : 'bad';
        else if (isBad) state = '';
        r.className = `h-row ${state}`;
        r.querySelector('i').textContent = state === 'ok' ? '✓' : state === 'bad' ? '✕' : '';
      });
      const bl = lanterns[BROKEN].body.getWorldPosition(new THREE.Vector3());
      const rp = st.project(bl);
      const rk = prog(t, TL.flag, TL.flag + 0.3, easeOutBack) * fadeOut(t, TL.reviewOut, 0.3);
      ringEl.style.opacity = clamp01(rk).toFixed(3);
      ringEl.style.transform = `translate(${rp.x / ovScale}px, ${rp.y / ovScale}px) translate(-50%, -50%) scale(${0.6 + 0.4 * rk})`;
      ringEl.classList.toggle('fixed', t >= TL.fix);

      // comment bar
      const ca = prog(t, TL.comment, TL.comment + 0.45, easeOutCubic);
      cmt.style.opacity = ca.toFixed(3);
      cmt.style.transform = `translateY(${(1 - ca) * 60}px)`;
      const typed = 'حارة';
      const tn = Math.floor(Math.max(0, t - TL.comment - 0.5) / 0.14);
      ctx.textContent = typed.slice(0, Math.min(typed.length, tn)) || '';
      ctx.classList.toggle('empty', tn <= 0);
      if (tn <= 0) ctx.textContent = 'أضف تعليقاً…';
      caret.style.opacity = Math.floor(t * 2.2) % 2 ? '0' : '1';
      const sk = tn >= typed.length ? 1 + 0.08 * Math.sin((t - TL.comment) * 7) : 1;
      send.classList.toggle('on', tn >= typed.length);
      send.style.transform = `scale(${sk})`;

      // caption: one word at a time
      let w = currentWord(t);
      if (w || t < WORDS[0].t0) {
        w = w || WORDS[0];
        capEl.textContent = w.w;
        capEl.className = w.hi ? 'hi' : '';
        const k = t < WORDS[0].t0 ? 1 : prog(t, w.t0 - 0.05, w.t0 + 0.12, easeOutBack);
        capEl.style.transform = `scale(${0.8 + 0.2 * k})`;
        capEl.style.opacity = clamp01(k * 1.5).toFixed(3);
      } else capEl.style.opacity = '0';
      return {};
    },
  };
});
