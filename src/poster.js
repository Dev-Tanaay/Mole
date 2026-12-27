// The team poster before an online match: the hunter up front, the moles behind, walking in one by one
import { castById, TOPS } from './cast.js';
import { cowboy } from './sim.js';
import { POSES } from './people.js';
import { SPOT } from './stage.js';
import { clamp, lerp } from './math.js';
const BACK = 5.9; // far enough from the front wall for the camera to see everybody
const DARK = '#080b12', SHADOW = { id: 'shadow', skin: DARK, hair: DARK, pants: DARK, shoe: DARK, top: DARK, eyes: '#ffe9b0', w: 1, h: 1, hd: 1.18, leg: 1, arm: 1, brow: 'none', mouth: 'none', gear: [['body', 'hood', 'top']] }; // nobody in particular
export const place = i => { // 0 is the hunter; the rest fan out left and right, each pair a little further back
  if (!i) return { x: 0, z: 1.15 }; const k = Math.ceil(i / 2), side = i % 2 ? -1 : 1; return { x: side * (.35 + k * .78), z: .55 - k * .62 };
};
export const lookFor = (m, i) => m.r === 'hunter' ? cowboy(m.look?.id) : m.look ? { ...castById(m.look.id), top: m.look.top || TOPS[i % TOPS.length], shirt: '#f4f1ea' } : SHADOW;
export class Poster {
  constructor(sim, m) { // borrows people from the menu's office and sends everybody else away
    this.sim = sim; this.t = (m.of - m.ms) / 1000; this.len = m.of / 1000; this.crew = m.crew; this.gap = Math.min(.42, 2.9 / m.crew.length); const X = SPOT.x, Z = BACK;
    this.cast = m.crew.map((d, i) => { const c = sim.chars[i], p = place(i); Object.assign(c, { look: lookFor(d, i), vis: null, state: 'free', st: null, hero: i ? 1 + (i - 1) % POSES : 0, danceT: 0, talkT: 0, idleT: 0, gun: false, posing: true, yaw: -p.x * .07, vx: 0, vz: 0, hide: true, tx: X + p.x, tz: Z + p.z, at: .35 + i * this.gap }); c.x = c.tx; c.z = c.tz; return c; });
    sim.chars.forEach((c, i) => { if (i >= this.cast.length) { c.hide = true; c.posing = true; } }); this.wide = Math.max(...m.crew.map((_, i) => Math.abs(place(i).x))) + .75;
  }
  in(i) { return clamp((this.t - this.cast[i].at) / .45, 0, 1); }
  step(dt, land) { // land(i): somebody just arrived
    this.t += dt; this.sim.t += dt;
    this.cast.forEach((c, i) => { const k = this.in(i), e = 1 - (1 - k) ** 3; c.hide = k <= 0; c.z = c.tz - (1 - e) * 1.1; c.vz = k > 0 && k < 1 ? 1.6 : 0; if (k > .8 && !c.landed) { c.landed = true; land?.(i); } });
  }
  camera(cam, ratio) { // low and looking up a little; always wide enough for everybody
    const k = clamp(this.t / this.len, 0, 1), near = Math.max(5.4, Math.min(5.7, this.wide / Math.tan(.31) / ratio + .6)), fov = clamp(2 * Math.atan(this.wide / ratio / (near - .6)), .62, 1.5), d = near + .7 * (1 - k) ** 2, z = BACK + 1; cam.fov = fov; cam.eye = [SPOT.x + lerp(-.35, .1, k), .95, z + d]; cam.at = [SPOT.x, 1.22, BACK]; cam.f = { x: SPOT.x, z: BACK };
  }
}
