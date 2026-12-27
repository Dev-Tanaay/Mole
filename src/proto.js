// What travels over the network. Used by both the server and the browser, so they can never disagree.
export const STATES = ['free', 'use', 'carried', 'jailed', 'dead'];
export const TICK = 1 / 60, SNAP = 2; // the match runs 60 times a second and is sent 30 times a second, or all 60 in the fast lane
export const lane = (fast, rtt) => typeof rtt === 'number' && rtt > 0 && rtt < (fast ? 30 : 14); // same Wi-Fi: answers come back within milliseconds. One slow moment doesn't end it
const bit = (...l) => l.reduce((n, on, i) => n | (on ? 1 << i : 0), 0), q = v => Math.round(v * 100);
// Only what anyone in the room could see with their own eyes. Roles are never in here.
export const packChar = c => [q(c.x), q(c.z), q(c.yaw % 6.2831853), q(c.vx), q(c.vz), STATES.indexOf(c.state), bit(c.gun, c.leaving, c.talkT > 0, c.danceT > 0, c.stab > 0, c.strike, c.slip > 0, c.run, c.stun > 0, c.idleT > 1.6, c.pickT > 0, c.outside, c.buzz > 0, c.idleT > 4.5, c.low), c.st ? c.st.id : -1, c.by ? c.by.id : -1, c.move || 0];
export function unpackChar(a) { const f = a[6], b = i => !!(f & 1 << i); return { x: a[0] / 100, z: a[1] / 100, yaw: a[2] / 100, vx: a[3] / 100, vz: a[4] / 100, state: STATES[a[5]] || 'free', gun: b(0), leaving: b(1), talking: b(2), dancing: b(3), stabbing: b(4), strike: b(5), slipping: b(6), run: b(7), stunned: b(8), idle: b(9), picking: b(10), outside: b(11), buzzing: b(12), low: b(14), st: a[7], by: a[8], move: a[9] }; }
export const packZone = z => [q(z.x), q(z.z), q(z.r), q(z.nx), q(z.nz), q(z.nr), z.stage, z.shrinking ? 1 : 0, q(z.start || 0)];
export const unpackZone = a => ({ x: a[0] / 100, z: a[1] / 100, r: a[2] / 100, nx: a[3] / 100, nz: a[4] / 100, nr: a[5] / 100, stage: a[6], shrinking: !!a[7], start: a[8] / 100 });
// Private to one player: their own health, cooldowns and so on
export const MINE = ['hp', 'cool', 'stabCool', 'swapCool', 'held', 'peels', 'lassoCool', 'hauntCool', 'buzz', 'stun', 'stolen', 'pickT', 'useT', 'ep'];
export const packMine = c => MINE.map(k => k === 'ep' || k === 'peels' || k === 'stolen' ? c[k] : Math.round(c[k] * 100) / 100);
export const CODE = /^[A-Za-z0-9]{6}$/;
export const cleanName = v => String(v ?? '').replace(/[^\p{L}\p{N} _.'’!-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
