// The landing page's little catwalk: the old character walks off one side while the new one walks in from the other
import { angDiff } from './math.js';
export const SPOT = { x: 1.25, z: 8.9, yaw: -.1 }, PACE = 1.75, GAP = .5; // pace in metres a second, gap in seconds between two walkers
export class Stage {
  constructor(actors, look) { // actors: a few people borrowed from the office
    this.pool = actors; this.queue = null; this.wait = 0; this.look = look; for (const c of actors) { c.posing = true; this.park(c); }
    this.star = actors[0]; this.place(this.star, SPOT.x, 'stand', 0, look); this.star.yaw = SPOT.yaw;
  }
  park(c) { Object.assign(c, { act: null, hide: true, state: 'jailed', vx: 0, vz: 0, mx: 0, mz: 0, danceT: 0 }); }
  place(c, x, act, dir, look) { Object.assign(c, { x, z: SPOT.z, act, dir, look, vis: null, hide: false, pace: act === 'enter' ? PACE : 0, state: 'free', vx: 0, vz: 0, danceT: 0, yaw: dir ? dir * Math.PI / 2 : SPOT.yaw }); }
  // dir -1: everybody walks to the left (next), 1: to the right (previous), 0: change on the spot
  show(look, dir = 0) { this.look = look; if (!dir) { this.queue = null; Object.assign(this.star, { look, vis: null }); } else this.queue = { look, dir }; } // pressing fast only keeps the last choice waiting
  step(dt, left, right) {
    this.wait -= dt; const q = this.queue, free = q && this.wait <= 0 && this.pool.find(c => !c.act);
    if (free) { this.queue = null; this.wait = GAP; this.star.act = 'leave'; this.star.dir = q.dir; this.star.danceT = 0; this.star = free; this.place(free, q.dir < 0 ? right : left, 'enter', q.dir, q.look); }
    for (const c of this.pool) {
      if (!c.act) continue; const go = c.act !== 'stand'; c.idleT = 0; let v = c.pace; // our own number: the office physics keeps braking vx
      if (c.act === 'enter') v = Math.min(PACE, Math.abs(SPOT.x - c.x) * 3 + .12); else if (c.act === 'leave') v = Math.min(PACE, v + dt * 4); else v = 0;
      const to = go ? c.dir * Math.PI / 2 : SPOT.yaw, turn = angDiff(c.yaw, to); c.yaw += turn * Math.min(1, dt * (go ? 9 : 5)); if (c.act === 'leave' && Math.abs(turn) > 1) v = Math.min(v, .35); // turn first, then stride off
      c.pace = v; c.vx = go ? c.dir * v : 0; c.x += c.vx * dt;
      const lane = c.act === 'leave' ? SPOT.z - .55 : SPOT.z; c.z += (lane - c.z) * Math.min(1, dt * 2.5); c.vz = 0;
      if (c.act === 'enter' && (SPOT.x - c.x) * c.dir <= .02) { c.x = SPOT.x; c.act = 'stand'; c.danceT = 3.4; }
      if (c.act === 'leave' && (c.dir < 0 ? c.x < left : c.x > right)) this.park(c);
    }
  }
}
