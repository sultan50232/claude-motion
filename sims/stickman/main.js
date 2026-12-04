import {runSim} from '../kit/runtime.js';
import {clamp01, easeInOutCubic, easeOutBack, easeOutCubic, hash, lerp, prog, rng} from '../kit/util.js';
import TL from './timeline.json';

// "Getting food: 10,000 BC vs 2026". A non-verbal stickman short, 9:16.
// Ancient: hunt a mammoth, feast by the fire. Modern: melt into the couch,
// order on the phone, army-crawl to the door, snatch the bag, no sauce, collapse.
// Every pose is a function of t; times come from timeline.json.

const DEFAULTS = {
  duration: TL.duration,
  fps: TL.fps,
  hud: {enabled: false, title: 'stickman', subtitle: ''},
  director: {enabled: false},
  watermark: '',
  seed: 7,
};

const W = 1080;
const H = 1920;
const P = {
  ink: '#17130f',
  head: '#f6f1e7',
  sand: ['#e2c08a', '#c98f55'],
  night: ['#1d2333', '#2c2a2e'],
  wall: ['#a9b4bc', '#8e99a3'],
  floor: '#6e6964',
  couch: '#5f7488',
  fur: '#6b4f3a',
  meat: '#b5553a',
  fire: ['#ff6a1f', '#ffae35', '#fff0b3'],
  door: '#7a5a43',
  bag: '#c69a63',
  screen: '#7fd3ff',
  tear: '#5fb7ff',
  green: '#3fbf6a',
  red: '#e0463b',
};
const FONT = '"Inter", system-ui, sans-serif';

const V = (a) => [Math.sin(a), Math.cos(a)];
const add = (p, v, l) => [p[0] + v[0] * l, p[1] + v[1] * l];
const pulse = (t, t0, d) => clamp01((t - t0) / d) * (1 - clamp01((t - t0 - d) / d));
const shake = (t, t0, amp, dur = 0.35) => {
  const k = 1 - clamp01((t - t0) / dur);
  if (t < t0 || k <= 0) return [0, 0];
  const n = Math.floor(t * 60);
  return [(hash(n) - 0.5) * 2 * amp * k, (hash(n + 77) - 0.5) * 2 * amp * k];
};

/* ---------- the stickman ---------- */

const LEN = {torso: 100, up: 55, fore: 52, thigh: 60, shin: 60, r: 30};

/** Draws a stickman. Angles: 0 = straight down in the body frame, + = forward.
 *  p.hold(ctx, joints) draws props in the same local frame. */
function man(ctx, p) {
  const s = p.s ?? 1;
  const tilt = p.tilt ?? 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s * (p.face ?? 1), s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 7;
  const up = [Math.sin(tilt), -Math.cos(tilt)];
  const torso = LEN.torso * (p.squash ?? 1);
  const hip = [0, 0];
  const neck = add(hip, up, torso);
  const sh = add(hip, up, torso * 0.86);
  const limb = (o, [a, b], l1, l2) => {
    const e = add(o, V(a - tilt), l1);
    return [e, add(e, V(a + b - tilt), l2)];
  };
  const reach = p.reach ?? [1, 1];
  const arms = (p.arms ?? [[0.3, 0.3], [-0.3, 0.3]]).map((ab, i) => limb(sh, ab, LEN.up * reach[i], LEN.fore * reach[i]));
  const legs = (p.legs ?? [[0.15, -0.1], [-0.15, -0.1]]).map((ab) => limb(hip, ab, LEN.thigh, LEN.shin));
  const line = (pts) => {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (const q of pts.slice(1)) ctx.lineTo(...q);
    ctx.stroke();
  };
  const J = {hip, neck, sh, hands: arms.map((a) => a[1]), feet: legs.map((l) => l[1])};
  if (p.under) p.under(ctx, J);
  line([sh, ...arms[1]]);
  line([hip, ...legs[1]]);
  line([hip, neck]);
  line([hip, ...legs[0]]);
  // head
  const hc = add(neck, up, LEN.r + 1);
  ctx.save();
  ctx.translate(...hc);
  ctx.rotate(p.headRot ?? 0);
  ctx.fillStyle = P.head;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, LEN.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  face(ctx, p);
  ctx.restore();
  line([sh, ...arms[0]]);
  if (p.hold) p.hold(ctx, J);
  ctx.restore();
  return J;
}

function face(ctx, p) {
  const [lx, ly] = p.look ?? [0, 0];
  const eyes = [[7 + lx, -5 + ly], [20 + lx, -5 + ly]];
  ctx.fillStyle = P.ink;
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 3.5;
  const kind = p.eyes ?? 'dot';
  for (const [x, y] of eyes) {
    ctx.beginPath();
    if (kind === 'happy') {
      ctx.arc(x, y + 3, 5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (kind === 'closed') {
      ctx.moveTo(x - 4, y + 1);
      ctx.lineTo(x + 4, y + 1);
      ctx.stroke();
    } else if (kind === 'wide') {
      ctx.fillStyle = '#fff';
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = P.ink;
      ctx.beginPath();
      ctx.arc(x + 1.5, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'half') {
      ctx.arc(x, y + 1.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 1);
      ctx.lineTo(x + 6, y - 1);
      ctx.stroke();
    } else {
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (kind === 'sad' || p.brows === 'sad') {
    ctx.beginPath();
    ctx.moveTo(2, -12); ctx.lineTo(10, -16);
    ctx.moveTo(26, -12); ctx.lineTo(18, -16);
    ctx.stroke();
  }
  const m = p.mouth;
  if (!m) return;
  ctx.beginPath();
  if (m === 'smile') {
    ctx.arc(14, 6, 8, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else if (m === 'open') {
    ctx.ellipse(15, 12, 6, 7 * (p.mouthK ?? 1), 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (m === 'frown') {
    ctx.arc(14, 18, 8, Math.PI * 1.2, Math.PI * 1.8);
    ctx.stroke();
  } else if (m === 'chew') {
    const k = p.mouthK ?? 0.5;
    ctx.ellipse(15, 11, 6, 1.5 + 4 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Run cycle at phase ph. */
const run = (ph, amp = 1) => ({
  legs: [
    [0.75 * amp * Math.sin(ph), -0.25 - 0.9 * amp * clamp01(Math.sin(ph + 1.9))],
    [-0.75 * amp * Math.sin(ph), -0.25 - 0.9 * amp * clamp01(Math.sin(ph + 1.9 + Math.PI))],
  ],
  bob: -Math.abs(Math.sin(ph)) * 12 * amp,
  swing: Math.sin(ph) * amp,
});

/* ---------- textures and backgrounds ---------- */

function makeGrain(seed) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const r = rng(seed);
  for (let i = 0; i < 26000; i++) {
    const a = r() * 0.07;
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.8})`;
    const s = 1 + r() * 2.5;
    g.fillRect(r() * W, r() * H, s, s);
  }
  g.strokeStyle = 'rgba(0,0,0,0.035)';
  g.lineWidth = 1.2;
  for (let i = 0; i < 900; i++) {
    const x = r() * W, y = r() * H, a = r() * Math.PI, l = 8 + r() * 30;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

function vignette(ctx, k = 0.55) {
  const g = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.25, W / 2, H * 0.52, H * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(10,6,3,${k})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

const GROUND = 1420;

function bgDesert(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f0c98f');
  g.addColorStop(0.55, '#dba06a');
  g.addColorStop(1, '#9b6a44');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,240,200,0.55)';
  ctx.beginPath();
  ctx.arc(780, 640, 120, 0, Math.PI * 2);
  ctx.fill();
  hills(ctx, 1150, 'rgba(120,70,40,0.35)', 1);
  hills(ctx, 1270, 'rgba(100,55,30,0.45)', 2);
  ctx.fillStyle = '#b07a4b';
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-10, GROUND);
  ctx.lineTo(W + 10, GROUND);
  ctx.stroke();
}

function hills(ctx, y, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) {
    const h = 60 * Math.sin(x * 0.006 + seed * 2) + 35 * Math.sin(x * 0.017 + seed);
    ctx.lineTo(x, y - h);
  }
  ctx.lineTo(W, H);
  ctx.fill();
}

function bgNight(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#141a2b');
  g.addColorStop(0.6, '#2a2530');
  g.addColorStop(1, '#1c1512');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const a = 0.35 + 0.35 * Math.sin(t * 2 + i * 7.1);
    ctx.fillStyle = `rgba(255,245,220,${a})`;
    ctx.fillRect(hash(i) * W, hash(i + 50) * 1000, 3, 3);
  }
  hills(ctx, 1260, 'rgba(10,10,18,0.7)', 3);
  ctx.fillStyle = '#2a1f19';
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.strokeStyle = '#0b0806';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-10, GROUND);
  ctx.lineTo(W + 10, GROUND);
  ctx.stroke();
}

function bgRoom(ctx, floorY = GROUND) {
  const g = ctx.createLinearGradient(0, 0, 0, floorY);
  g.addColorStop(0, '#8f9aa5');
  g.addColorStop(1, '#b3bcc3');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, floorY);
  ctx.fillStyle = P.floor;
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 3;
  for (let y = floorY + 70; y < H; y += 90) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-10, floorY);
  ctx.lineTo(W + 10, floorY);
  ctx.stroke();
}

/* ---------- props ---------- */

/** Belly-up flip around the body's centre, landing on its back. */
function fallXf(ctx, fall) {
  ctx.translate(0, -170 + 40 * fall);
  ctx.rotate(-fall * Math.PI);
  ctx.translate(0, 170);
}

function mammoth(ctx, x, y, s, t, fall, legSpeed) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  fallXf(ctx, fall);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 6;
  const legs = [-95, -45, 45, 95];
  legs.forEach((lx, i) => {
    const sw = Math.sin(t * legSpeed + (i % 2 ? Math.PI : 0) + i * 0.4) * 0.35 * (1 - fall);
    const wig = fall > 0.95 ? Math.sin(t * 20 + i) * 0.15 : 0;
    ctx.save();
    ctx.translate(lx, -110);
    ctx.rotate(sw + wig);
    ctx.fillStyle = P.fur;
    ctx.beginPath();
    ctx.roundRect(-17, 0, 34, 112, 12);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  // body
  ctx.fillStyle = P.fur;
  ctx.beginPath();
  ctx.moveTo(-150, -110);
  ctx.bezierCurveTo(-175, -230, -60, -310, 40, -285);
  ctx.bezierCurveTo(120, -270, 165, -200, 150, -110);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // fur strokes
  ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const fx = -120 + i * 30;
    ctx.beginPath();
    ctx.moveTo(fx, -150);
    ctx.lineTo(fx - 6, -120);
    ctx.stroke();
  }
  ctx.lineWidth = 6;
  // head and trunk
  ctx.beginPath();
  ctx.arc(150, -200, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const tr = Math.sin(t * 6) * 10 * (1 - fall);
  ctx.lineWidth = 22;
  ctx.strokeStyle = P.ink;
  ctx.beginPath();
  ctx.moveTo(195, -175);
  ctx.quadraticCurveTo(240 + tr, -100, 215 + tr, -30);
  ctx.stroke();
  ctx.lineWidth = 14;
  ctx.strokeStyle = P.fur;
  ctx.stroke();
  // tusk
  ctx.lineWidth = 12;
  ctx.strokeStyle = P.ink;
  ctx.beginPath();
  ctx.moveTo(175, -160);
  ctx.quadraticCurveTo(230, -90, 285, -140);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fbf6ea';
  ctx.stroke();
  // eye
  ctx.strokeStyle = P.ink;
  ctx.fillStyle = P.ink;
  ctx.lineWidth = 4;
  if (fall > 0.6) {
    for (const d of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(158 - 7, -222 - 7 * d);
      ctx.lineTo(158 + 7, -222 + 7 * d);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.arc(160, -222, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function spear(ctx, x0, y0, ang, len = 230) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x0 - dx * len * 0.5, y0 - dy * len * 0.5);
  ctx.lineTo(x0 + dx * len * 0.5, y0 + dy * len * 0.5);
  ctx.stroke();
  const tx = x0 + dx * len * 0.5, ty = y0 + dy * len * 0.5;
  ctx.fillStyle = '#8a8f96';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(tx + dx * 34, ty + dy * 34);
  ctx.lineTo(tx - dy * 11, ty + dx * 11);
  ctx.lineTo(tx + dy * 11, ty - dx * 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function dust(ctx, x, y, t, t0, n = 7, size = 1) {
  const k = (t - t0) / 0.9;
  if (k < 0 || k > 1) return;
  for (let i = 0; i < n; i++) {
    const dir = (i / (n - 1) - 0.5) * 2;
    const px = x + dir * 220 * easeOutCubic(k) * size;
    const py = y - 30 - 50 * Math.abs(Math.sin(i * 2.3)) * easeOutCubic(k) * size;
    ctx.fillStyle = `rgba(235,215,185,${0.75 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(px, py, (24 + 30 * k + hash(i) * 14) * size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function meat(ctx, x, y, ang, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.lineCap = 'round';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 5;
  // bone
  ctx.fillStyle = '#f3ead6';
  ctx.beginPath();
  ctx.roundRect(-14, -8, 70, 16, 8);
  ctx.fill();
  ctx.stroke();
  for (const dy of [-11, 11]) {
    ctx.beginPath();
    ctx.arc(-16, dy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // meat blob shrinking with bites
  const m = 1 * size;
  ctx.fillStyle = P.meat;
  ctx.beginPath();
  ctx.ellipse(56 + 55 * m, 0, 62 * m + 10, 46 * m + 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,220,180,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(56 + 50 * m, -10, 26 * m + 4, Math.PI * 1.1, Math.PI * 1.6);
  ctx.stroke();
  ctx.restore();
}

function fire(ctx, x, y, t, s = 1) {
  // glow
  const fl = 1 + 0.06 * Math.sin(t * 13) + 0.04 * Math.sin(t * 23.7);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y - 60, 10, x, y - 60, 560 * fl * s);
  g.addColorStop(0, 'rgba(255,150,60,0.55)');
  g.addColorStop(0.4, 'rgba(255,110,40,0.16)');
  g.addColorStop(1, 'rgba(255,90,30,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // logs
  ctx.save();
  ctx.lineCap = 'round';
  for (const a of [0.25, -0.25]) {
    ctx.save();
    ctx.translate(x, y - 14);
    ctx.rotate(a);
    ctx.fillStyle = '#4a2f1d';
    ctx.strokeStyle = P.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-110 * s, -16 * s, 220 * s, 32 * s, 16 * s);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // flames
  P.fire.forEach((c, li) => {
    const hgt = [300, 220, 130][li] * s;
    const wid = [90, 64, 36][li] * s;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - wid, y - 20);
    const N = 7;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const px = x - wid + u * wid * 2 + Math.sin(t * 9 + i * 1.7 + li) * 10 * s;
      const tip = Math.sin(u * Math.PI);
      const py = y - 20 - hgt * tip * (0.75 + 0.25 * Math.sin(t * 11 + i * 2.3 + li * 1.3)) * (i % 2 ? 0.8 : 1);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x + wid, y - 20);
    ctx.closePath();
    ctx.fill();
  });
  // embers
  for (let i = 0; i < 34; i++) {
    const sp = 0.35 + hash(i) * 0.4;
    const k = (t * sp + hash(i + 9)) % 1;
    const ex = x + (hash(i + 3) - 0.5) * 160 * s + Math.sin(t * 2 + i) * 30 * k;
    const ey = y - 80 - k * 760;
    ctx.fillStyle = `rgba(255,${170 + 60 * hash(i)},80,${(1 - k) * 0.9})`;
    ctx.fillRect(ex, ey, 5, 5);
  }
  ctx.restore();
}

function couch(ctx, x, y, w, s = 1) {
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = P.ink;
  ctx.fillStyle = P.couch;
  ctx.beginPath();
  ctx.roundRect(x, y - 330 * s, w, 220 * s, 34 * s);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6e859a';
  ctx.beginPath();
  ctx.roundRect(x + 20 * s, y - 150 * s, w - 40 * s, 90 * s, 22 * s);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = P.couch;
  for (const ax of [x - 20 * s, x + w - 70 * s]) {
    ctx.beginPath();
    ctx.roundRect(ax, y - 230 * s, 90 * s, 190 * s, 30 * s);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#3b4652';
  ctx.beginPath();
  ctx.roundRect(x + 10 * s, y - 60 * s, w - 20 * s, 50 * s, 12 * s);
  ctx.fill();
  ctx.stroke();
  for (const fx of [x + 30 * s, x + w - 50 * s]) {
    ctx.fillStyle = P.ink;
    ctx.fillRect(fx, y - 12 * s, 20 * s, 12 * s);
  }
  ctx.restore();
}

function frame(ctx, x, y, w, h, drawIn) {
  ctx.save();
  ctx.fillStyle = '#efe6d2';
  ctx.strokeStyle = '#3a2c20';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(x + 6, y + 6, w - 12, h - 12);
  ctx.clip();
  drawIn();
  ctx.restore();
}

function phone(ctx, x, y, ang, t, ordered) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = '#1b1c20';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-20, -36, 40, 72, 7);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(-16, -31, 32, 62);
  ctx.clip();
  ctx.fillStyle = P.screen;
  ctx.fillRect(-16, -31, 32, 62);
  const scroll = (t * 140) % 26;
  for (let i = -1; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#f0a35a' : '#e86a4a';
    ctx.fillRect(-12, -27 + i * 26 - scroll, 24, 18);
  }
  if (ordered > 0) {
    ctx.fillStyle = `rgba(63,191,106,${ordered})`;
    ctx.fillRect(-16, -31, 32, 62);
  }
  ctx.restore();
  ctx.restore();
}

function screenGlow(ctx, x, y, k) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 5, x, y, 260);
  g.addColorStop(0, `rgba(120,200,255,${0.35 * k})`);
  g.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 300, y - 300, 600, 600);
  ctx.restore();
}

function burgerIcon(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 4;
  ctx.fillStyle = '#e3a04b';
  ctx.beginPath();
  ctx.ellipse(0, -10, 34, 20, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5fae46';
  ctx.fillRect(-36, -10, 72, 7);
  ctx.fillStyle = '#6b3a24';
  ctx.beginPath();
  ctx.roundRect(-34, -3, 68, 14, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e3a04b';
  ctx.beginPath();
  ctx.roundRect(-32, 12, 64, 14, 7);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function sauceIcon(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 4;
  ctx.fillStyle = '#f4f1ea';
  ctx.beginPath();
  ctx.moveTo(-28, -10);
  ctx.lineTo(28, -10);
  ctx.lineTo(20, 28);
  ctx.lineTo(-20, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = P.red;
  ctx.beginPath();
  ctx.ellipse(0, -10, 28, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function bag(ctx, x, y, s, open = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 5;
  ctx.fillStyle = P.bag;
  ctx.beginPath();
  ctx.moveTo(-45, -60);
  ctx.lineTo(45, -60);
  ctx.lineTo(50, 50);
  ctx.lineTo(-50, 50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b4874f';
  ctx.beginPath();
  ctx.moveTo(-45, -60);
  ctx.lineTo(45, -60);
  ctx.lineTo(45 + 10 * open, -84 - 10 * open);
  ctx.lineTo(-45 - 10 * open, -84 - 10 * open);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function door(ctx, x, y, w, h, gap, silhouette) {
  // outside light through the gap
  ctx.save();
  ctx.fillStyle = '#ffe7a8';
  ctx.fillRect(x, y, Math.max(0, gap), h);
  ctx.fillStyle = P.door;
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.rect(x + gap, y, w - gap, h);
  ctx.fill();
  ctx.stroke();
  // frosted window
  const wx = x + gap + (w - gap) * 0.2, ww = (w - gap) * 0.6;
  ctx.fillStyle = '#e8eef0';
  ctx.beginPath();
  ctx.rect(wx, y + h * 0.1, ww, h * 0.32);
  ctx.fill();
  ctx.stroke();
  if (silhouette > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx, y + h * 0.1, ww, h * 0.32);
    ctx.clip();
    ctx.fillStyle = `rgba(60,70,80,${0.55 * silhouette})`;
    const cx = wx + ww / 2, cy = y + h * 0.27;
    ctx.beginPath();
    ctx.arc(cx, cy, ww * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - ww * 0.32, cy - ww * 0.26, ww * 0.64, ww * 0.08);
    ctx.beginPath();
    ctx.ellipse(cx, cy + ww * 0.55, ww * 0.36, ww * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // knob
  ctx.fillStyle = '#d9b45a';
  ctx.beginPath();
  ctx.arc(x + gap + 40, y + h * 0.55, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // frame
  ctx.strokeStyle = '#3a2c20';
  ctx.lineWidth = 16;
  ctx.strokeRect(x - 8, y - 8, w + 16, h + 8);
  ctx.restore();
}

function pop(ctx, t, t0, x, y, draw, hold = 99) {
  if (t < t0 || t > t0 + hold) return;
  const k = easeOutBack(clamp01((t - t0) / 0.3), 2.2);
  const out = clamp01((t - t0 - hold + 0.25) / 0.25);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k * (1 - out), k * (1 - out));
  draw(ctx);
  ctx.restore();
}

function bubble(ctx, w, h) {
  ctx.fillStyle = '#fbf8f1';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 40);
  ctx.fill();
  ctx.stroke();
  for (const [bx, by, r] of [[-w * 0.25, h / 2 + 26, 14], [-w * 0.34, h / 2 + 56, 9]]) {
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/* ---------- scenes ---------- */

function scene1(ctx, t) {
  const s = TL.s1;
  bgDesert(ctx);
  // mammoth runs, gets hit, tips over
  const fall = easeOutBack(clamp01((t - s.hit - 0.05) / 0.45), 1.4);
  const mx = 640 + Math.min(t, s.hit) * 28;
  const mt = Math.min(t, s.hit + 0.3);
  const mb = fall < 0.01 ? -Math.abs(Math.sin(t * 7)) * 8 : 0;
  mammoth(ctx, mx, GROUND + mb, 1.25, mt, fall, 7);
  dust(ctx, mx, GROUND, t, s.hit + 0.35, 8, 1.2);
  // hunter
  const stop = clamp01((t - (s.throw - 0.4)) / 0.4);
  const speed = 1 - stop;
  const ph = t * 11;
  const r = run(ph, speed);
  const hx = 120 + Math.min(t, s.throw) * 75 + stop * 20;
  const wind = prog(t, s.throw - 0.35, s.throw, easeInOutCubic);
  const whip = prog(t, s.throw, s.throw + 0.18, easeOutCubic);
  const cheer = prog(t, s.cheer, s.cheer + 0.25, easeOutBack);
  const jump = t > s.cheer ? Math.abs(Math.sin((t - s.cheer) * 7)) * 50 * cheer : 0;
  let spearArm = [2.5 + 1.2 * wind - 2.4 * whip, 0.5 - 0.4 * whip];
  let backArm = [-0.9 * r.swing, 0.9];
  if (cheer > 0) {
    spearArm = [lerp(spearArm[0], 2.7, cheer), lerp(spearArm[1], 0.3, cheer)];
    backArm = [lerp(backArm[0], -2.7, cheer), lerp(backArm[1], -0.3, cheer)];
  }
  const legs = cheer > 0 ? [[0.25, -0.2 - 0.6 * Math.min(1, jump / 50)], [-0.25, -0.2 - 0.6 * Math.min(1, jump / 50)]] : r.legs.map(([a, b], i) => [a + (i ? -0.35 : 0.3) * stop, b * (1 - stop) - 0.15 * stop]);
  const released = t >= s.throw + 0.08;
  const J = man(ctx, {
    x: hx,
    y: GROUND - 120 * 1.45 + r.bob * 1.45 - jump,
    s: 1.45,
    tilt: 0.2 * speed - 0.15 * wind + 0.3 * whip * (1 - cheer),
    arms: [spearArm, backArm],
    legs,
    eyes: cheer > 0 ? 'happy' : 'dot',
    mouth: cheer > 0 ? 'open' : null,
    hold: (c, j) => {
      if (released) return;
      const [hx2, hy2] = j.hands[0];
      spear(c, hx2, hy2, -0.12 - 0.4 * wind + 0.2 * whip, 230);
    },
  });
  // flying spear: from release point to the mammoth's flank
  if (released) {
    const k = clamp01((t - s.throw - 0.08) / (s.hit - s.throw - 0.08));
    const x0 = hx + 60, y0 = GROUND - 420;
    const x1 = mx - 40, y1 = GROUND - 250 * 1.25;
    if (k < 1) {
      const px = lerp(x0, x1, k), py = lerp(y0, y1, k) - Math.sin(k * Math.PI) * 120;
      const vy = (y1 - y0) - Math.cos(k * Math.PI) * 120 * Math.PI;
      spear(ctx, px, py, Math.atan2(vy, x1 - x0), 230);
    } else {
      // stuck: ride the mammoth's fall
      ctx.save();
      ctx.translate(mx, GROUND);
      ctx.scale(1.25, 1.25);
      fallXf(ctx, fall);
      spear(ctx, -170, -230, -0.45 + Math.PI, 180);
      ctx.restore();
    }
  }
  pop(ctx, t, s.hit, mx - 20, GROUND - 470, (c) => starburst(c, 70), 0.55);
  return J;
}

function starburst(ctx, r) {
  ctx.fillStyle = '#fff4c2';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const rr = i % 2 ? r * 0.5 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function scene2(ctx, t) {
  const s = TL.s2;
  bgNight(ctx, t);
  fire(ctx, 700, GROUND + 10, t, 1);
  // rock
  ctx.fillStyle = '#4b4540';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(300, GROUND - 40, 150, 70, 0, Math.PI, 0);
  ctx.lineTo(450, GROUND);
  ctx.lineTo(150, GROUND);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // bites: lean in, take a chunk, chew
  let lean = 0, size = 1, chew = 0;
  s.bites.forEach((b) => {
    lean = Math.max(lean, pulse(t, b - 0.25, 0.25));
    if (t > b) size -= 0.24;
    if (t > b && t < b + 0.8) chew = 0.5 + 0.5 * Math.sin((t - b) * 22);
  });
  const sc = 1.5;
  man(ctx, {
    x: 300,
    y: GROUND - 110,
    s: sc,
    tilt: 0.12 + 0.25 * lean,
    legs: [[1.5, -1.45], [1.35, -1.35]],
    arms: [[1.8 + 0.3 * lean, 1.6], [1.6, 1.9]],
    eyes: chew > 0 || lean > 0.2 ? 'happy' : 'dot',
    mouth: lean > 0.3 ? 'open' : chew > 0 ? 'chew' : 'smile',
    mouthK: chew,
    hold: (c, j) => meat(c, j.hands[0][0] - 10, j.hands[0][1] + 6, -1.15 - 0.25 * lean, Math.max(0.12, size)),
  });
}

function scene3(ctx, t) {
  const s = TL.s3;
  bgRoom(ctx);
  // the ancestor's portrait on the wall
  frame(ctx, 380, 520, 320, 240, () => {
    ctx.fillStyle = '#e2c08a';
    ctx.fillRect(380, 520, 320, 240);
    mammoth(ctx, 520, 740, 0.55, 0, 0, 0);
  });
  couch(ctx, 110, GROUND, 860, 1.15);
  const sink = prog(t, s.start, s.order, easeInOutCubic);
  const ordered = clamp01((t - s.order) / 0.2);
  const sc = 1.45;
  let ph = null;
  const J = man(ctx, {
    x: 470,
    y: GROUND - 200 + sink * 26,
    s: sc,
    tilt: -1.05 - 0.2 * sink,
    squash: 1 - 0.12 * sink,
    legs: [[2.4, -1.0], [2.25, -0.95]],
    arms: [[2.95, 0.85 + 0.04 * Math.sin(t * 30)], [0.9, 0.4]],
    eyes: ordered > 0 ? 'dot' : 'half',
    mouth: ordered > 0 ? 'smile' : null,
    look: [4, 0],
    headRot: -0.5,
    hold: (c, j) => {
      ph = j.hands[0];
      phone(c, ph[0] + 6, ph[1] - 18, 0.7, t, ordered);
    },
  });
  if (ph) {
    const gx = 470 + ph[0] * sc, gy = GROUND - 200 + sink * 26 + ph[1] * sc;
    screenGlow(ctx, gx, gy - 20, 1 - ordered * 0.5);
  }
  // order confirmed: a check pops above the phone
  pop(ctx, t, s.order, 760, 1010, (c) => {
    c.fillStyle = P.green;
    c.strokeStyle = P.ink;
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 62, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = '#fff';
    c.lineWidth = 14;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-26, 2);
    c.lineTo(-6, 22);
    c.lineTo(28, -18);
    c.stroke();
    burgerIcon(c, 110, -10, 1.1);
  });
  return J;
}

function scene4(ctx, t) {
  const s = TL.s4;
  const [sx, sy] = shake(t, s.ding, 14, 0.5);
  ctx.save();
  ctx.translate(sx, sy);
  bgRoom(ctx);
  couch(ctx, -60, GROUND, 520, 0.95);
  door(ctx, 760, 760, 260, GROUND - 760, 0, clamp01((t - s.start) / 0.2));
  const startle = prog(t, s.ding, s.ding + 0.18, easeOutCubic);
  const drop = prog(t, s.drop, s.drop + 0.3, easeOutCubic);
  const crawl = clamp01((t - s.drop - 0.3) / (s.crawlEnd - s.drop - 0.3));
  const sc = 1.25;
  // pose blend: slouch → startled upright → flat on the belly
  const tilt = lerp(lerp(-1.25, 0, startle), Math.PI / 2, drop);
  const cyc = Math.sin((t - s.drop) * 9);
  const x = lerp(lerp(260, 300, startle), 340 + crawl * 330, drop);
  const y = lerp(lerp(GROUND - 160, GROUND - 330, startle) + (startle > 0 && drop === 0 ? Math.sin((t - s.ding) * 18) * 6 : 0), GROUND - 40 * sc, drop);
  const armsUp = [[2.2, 0.8], [-2.2, -0.8]];
  const crawlArms = [[Math.PI - 0.15 + 0.45 * cyc, -0.9 - 0.6 * cyc], [Math.PI - 0.15 - 0.45 * cyc, -0.9 + 0.6 * cyc]];
  const slouchArms = [[2.95, 0.85], [0.9, 0.4]];
  const arms = drop > 0 ? crawlArms.map((a, i) => a.map((v, k) => lerp(armsUp[i][k], v, drop))) : slouchArms.map((a, i) => a.map((v, k) => lerp(v, armsUp[i][k], startle)));
  const legsSlouch = [[2.4, -1.0], [2.25, -0.95]];
  const legsUp = [[0.35, -0.2], [-0.35, -0.2]];
  const legsCrawl = [[0.1 + 0.25 * cyc, -0.5], [0.1 - 0.25 * cyc, -0.5]];
  const legs = drop > 0 ? legsCrawl.map((a, i) => a.map((v, k) => lerp(legsUp[i][k], v, drop))) : legsSlouch.map((a, i) => a.map((v, k) => lerp(v, legsUp[i][k], startle)));
  man(ctx, {
    x,
    y: y + (drop > 0 ? Math.abs(cyc) * -4 : 0),
    s: sc,
    tilt,
    legs,
    arms,
    eyes: startle > 0 ? 'wide' : 'half',
    mouth: startle > 0 && drop < 1 ? 'open' : null,
    look: drop > 0 ? [3, 0] : [0, 0],
    headRot: lerp(lerp(-0.5, 0, startle), -0.4, drop),
    hold: (c, j) => {
      if (startle < 0.01) phone(c, j.hands[0][0] + 6, j.hands[0][1] - 18, 0.7, t, 1);
    },
  });
  // phone flies off when he jumps
  if (startle > 0) {
    const k = clamp01((t - s.ding) / 0.9);
    const px = lerp(400, 150, k), py = GROUND - 420 - Math.sin(k * Math.PI) * 260 + k * 400;
    if (k < 1) phone(ctx, px, Math.min(py, GROUND - 40), k * 9, t, 1);
    else phone(ctx, 150, GROUND - 22, Math.PI / 2, t, 1);
  }
  // sweat drop while crawling
  if (drop > 0.9) {
    const hx = x + Math.cos(0) * 170 * sc;
    ctx.fillStyle = P.tear;
    ctx.beginPath();
    ctx.ellipse(hx + 10, GROUND - 120 + ((t * 2) % 1) * 30, 9, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // DING DONG
  pop(ctx, t, s.ding, 640, 600, (c) => {
    c.rotate(-0.08);
    c.font = `900 118px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 22;
    c.strokeStyle = P.ink;
    c.strokeText('DING', -40, -70);
    c.strokeText('DONG!', 60, 60);
    c.fillStyle = '#ffd23f';
    c.fillText('DING', -40, -70);
    c.fillText('DONG!', 60, 60);
  }, 1.0);
  if (startle > 0 && drop < 0.5) {
    pop(ctx, t, s.ding + 0.05, 330, GROUND - 650, (c) => {
      c.font = `900 120px ${FONT}`;
      c.textAlign = 'center';
      c.fillStyle = P.red;
      c.strokeStyle = P.ink;
      c.lineWidth = 10;
      c.strokeText('!', 0, 0);
      c.fillText('!', 0, 0);
    });
  }
  ctx.restore();
}

function scene5(ctx, t) {
  const s = TL.s5;
  const [sx, sy] = shake(t, s.slam, 22, 0.45);
  const zoom = 1 + 0.08 * prog(t, s.collapse, s.end, easeInOutCubic);
  ctx.save();
  ctx.translate(W / 2 + sx, H * 0.62 + sy);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2, -H * 0.62);
  bgRoom(ctx);
  const gap = s.crack <= t && t < s.slam ? 70 * prog(t, s.crack, s.crack + 0.3, easeOutCubic) : 0;
  door(ctx, 700, 700, 300, GROUND - 700, gap, t < s.grab ? 1 : 0);
  // bag outside the gap until it is grabbed
  if (t > s.crack && t < s.grab) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(700, 700, gap, GROUND - 700);
    ctx.clip();
    bag(ctx, 730, GROUND - 220, 1);
    ctx.restore();
  }
  const sc = 1.3;
  const grabK = clamp01((t - (s.grab - 0.15)) / 0.15) * (1 - clamp01((t - s.grab) / 0.2));
  const sitUp = prog(t, s.slam + 0.25, s.peek - 0.2, easeInOutCubic);
  const peek = pulse(t, s.peek, 0.35);
  const second = pulse(t, s.noSauce - 0.4, 0.3);
  const collapse = prog(t, s.collapse, s.collapse + 0.35, easeOutBack);
  const hasBag = t >= s.grab;
  const hasBurger = t > s.peek + 0.35;
  const tantrum = collapse > 0.9 ? Math.sin((t - s.collapse) * 16) : 0;

  // lying (belly) → sitting → on the back
  const tilt = lerp(lerp(Math.PI / 2, 0.15 + 0.5 * (peek + second), sitUp), -Math.PI / 2 + 0.05, collapse);
  const x = lerp(lerp(450, 380, sitUp), 330, collapse);
  const y = lerp(lerp(GROUND - 40 * sc, GROUND - 50, sitUp), GROUND - 40 * sc, collapse);
  const lyingArms = [[Math.PI - 0.1, -0.2], [Math.PI + 0.2, -0.9]];
  const sitArms = [[1.3 + 0.4 * (peek + second), 0.6], [hasBurger ? 2.6 : 1.1, hasBurger ? 0.3 : 0.7]];
  const backArms = [[Math.PI * 0.95 + 0.3 * tantrum, 0.3], [Math.PI * 1.05 - 0.3 * tantrum, -0.3]];
  let arms = lyingArms.map((a, i) => a.map((v, k) => lerp(v, sitArms[i][k], sitUp)));
  if (collapse > 0) arms = arms.map((a, i) => a.map((v, k) => lerp(v, backArms[i][k], collapse)));
  const lyingLegs = [[0.05, -0.3], [-0.05, -0.5]];
  const sitLegs = [[1.9, -2.2], [1.75, -2.0]];
  const backLegs = [[Math.PI - 0.3 + 0.35 * tantrum, -0.2], [Math.PI + 0.3 - 0.35 * tantrum, 0.2]];
  let legs = lyingLegs.map((a, i) => a.map((v, k) => lerp(v, sitLegs[i][k], sitUp)));
  if (collapse > 0) legs = legs.map((a, i) => a.map((v, k) => lerp(v, backLegs[i][k], collapse)));
  const reachK = 1 + 1.9 * grabK;
  const sadNow = t > s.noSauce;
  const J = man(ctx, {
    x,
    y,
    s: sc,
    tilt,
    arms,
    legs,
    reach: [reachK, 1],
    eyes: collapse > 0.5 ? 'closed' : sadNow ? 'sad' : hasBurger ? 'happy' : t < s.slam ? 'wide' : 'dot',
    mouth: collapse > 0.5 ? 'open' : sadNow ? 'frown' : hasBurger ? 'smile' : null,
    mouthK: 1.2,
    headRot: lerp(lerp(-0.4, 0.3 * (peek + second), sitUp), -1.3, collapse),
    hold: (c, j) => {
      if (!hasBag) return;
      const [bx, by] = j.hands[0];
      if (collapse < 0.5) bag(c, bx + 40, by + 30, 0.9, sitUp > 0.5 ? 1 : 0);
      if (hasBurger && collapse < 0.5) burgerIcon(c, j.hands[1][0] + 10, j.hands[1][1] - 26, 0.9);
    },
  });
  // dropped bag and burger after the collapse
  if (collapse >= 0.5) {
    bag(ctx, 640, GROUND - 45, 0.85, 1);
    burgerIcon(ctx, 600, GROUND - 20, 0.85);
  }
  // thought bubble: the missing sauce
  pop(ctx, t, s.noSauce, 470, 980, (c) => {
    bubble(c, 260, 200);
    sauceIcon(c, 0, -5, 1.5);
    c.strokeStyle = P.red;
    c.lineWidth = 16;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-60, -60);
    c.lineTo(60, 55);
    c.moveTo(60, -60);
    c.lineTo(-60, 55);
    c.stroke();
  }, s.collapse - s.noSauce + 0.1);
  // tears: two fountains
  if (collapse > 0.5) {
    const hx = x - 140 * sc, hy = y - 40 * sc;
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 14; i++) {
        const k = ((t - s.collapse) * 1.6 + i / 14) % 1;
        const px = hx + side * (30 + 220 * k);
        const py = hy - 20 - 260 * k + 420 * k * k;
        ctx.fillStyle = `rgba(95,183,255,${0.9 - 0.5 * k})`;
        ctx.beginPath();
        ctx.ellipse(px, py, 10, 14, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (gap > 0 || (t > s.slam && t < s.slam + 0.5)) dust(ctx, 700, GROUND, t, s.slam, 6, 0.6);
  ctx.restore();
}

/* ---------- year badge ---------- */

function badge(ctx, t) {
  const f = TL.flip;
  const k = prog(t, f.start, f.end, easeInOutCubic);
  const pulseK = easeOutBack(clamp01((t - f.end + 0.15) / 0.35), 3) * (t > f.end - 0.15 ? 1 : 0);
  const bounce = t > f.end - 0.15 && t < f.end + 0.4 ? 1 + 0.08 * Math.sin(pulseK * Math.PI) : 1;
  const intro = easeOutBack(clamp01(t / 0.35), 1.6);
  ctx.save();
  ctx.translate(W / 2, 250);
  ctx.scale(bounce * intro, bounce * intro);
  const bw = 520, bh = 130;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.roundRect(-bw / 2 + 8, -bh / 2 + 10, bw, bh, 26);
  ctx.fill();
  ctx.fillStyle = '#f7f2e8';
  ctx.strokeStyle = P.ink;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 26);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(-bw / 2, -bh / 2, bw, bh);
  ctx.clip();
  ctx.font = `900 76px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = P.ink;
  ctx.fillText('10,000 BC', 0, 4 - k * bh);
  ctx.fillStyle = P.red;
  ctx.fillText('2026', 0, 4 + (1 - k) * bh);
  ctx.restore();
  ctx.restore();
}

/* ---------- main ---------- */

runSim(DEFAULTS, ({canvas}) => {
  const ctx = canvas.getContext('2d');
  const grain = makeGrain(11);
  let scale = 1;
  const drawScene = (t) => {
    if (t < TL.s1.end) return scene1(ctx, t);
    if (t < TL.s2.end) return scene2(ctx, t);
    if (t < TL.s4.start) return scene3(ctx, t);
    if (t < TL.s5.start) return scene4(ctx, t);
    return scene5(ctx, t);
  };
  return {
    render(t) {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const f = TL.flip;
      if (t >= f.start && t < f.end) {
        // whip pan from the campfire to the couch
        const k = prog(t, f.start, f.end, easeInOutCubic);
        ctx.save();
        ctx.translate(-k * W, 0);
        scene2(ctx, f.start);
        ctx.restore();
        ctx.save();
        ctx.translate((1 - k) * W, 0);
        scene3(ctx, f.end);
        ctx.restore();
        ctx.fillStyle = `rgba(255,255,255,${0.25 * Math.sin(k * Math.PI)})`;
        ctx.fillRect(0, 0, W, H);
      } else {
        drawScene(t);
      }
      ctx.drawImage(grain, 0, 0);
      vignette(ctx, t < TL.s2.end && t >= TL.s1.end ? 0.7 : 0.5);
      badge(ctx, t);
      // fade out at the very end
      const out = clamp01((t - TL.duration + 0.4) / 0.4);
      if (out > 0) {
        ctx.fillStyle = `rgba(0,0,0,${out})`;
        ctx.fillRect(0, 0, W, H);
      }
      return {};
    },
    resize() {
      const dpr = devicePixelRatio || 1;
      canvas.width = Math.round(innerWidth * dpr);
      canvas.height = Math.round(innerHeight * dpr);
      canvas.style.width = innerWidth + 'px';
      canvas.style.height = innerHeight + 'px';
      scale = (innerWidth / W) * dpr;
    },
  };
});
