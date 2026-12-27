// The office: layout, collision boxes, task stations and navigation. No rendering code here.
import { clamp } from './math.js';
export const HX = 28, HZ = 20, CEIL = 3.4;
export const JAIL = { x0: -2.5, z0: -2, x1: 2.5, z1: 2, dropX: 0, dropZ: 3.1 };
const CELL = 0.5;
// Half width and half depth of each office. The small one is only behind the menu; bigger lobbies open up new wings around it.
export const SIZES = { s: [28, 20], m: [40, 20], l: [40, 30], xl: [54, 30] };
export const sizeFor = players => players > 6 ? 'xl' : players > 4 ? 'l' : 'm';

export class World {
  constructor(size = 's') {
    this.size = SIZES[size] ? size : 's'; [this.hx, this.hz] = SIZES[this.size]; this.nx = this.hx * 2 / CELL; this.nz = this.hz * 2 / CELL;
    this.boxes = []; this.props = []; this.stations = []; this.walls = []; this.floors = []; this.lamps = [];
    this.layout();
    this.buildNav();
  }
  box(x0, z0, x1, z1, h, glass = false) { this.boxes.push({ x0, z0, x1, z1, h, glass }); }
  // Place a prop; solids are [localX, localZ, width, depth, height]
  prop(type, x, z, r = 0, solids = [], opt = {}) {
    this.props.push({ type, x, z, r, ...opt });
    for (const [lx, lz, w, d, h] of solids) {
      const p = this.local(x, z, r, lx, lz), sw = r % 2 ? d : w, sd = r % 2 ? w : d;
      this.box(p.x - sw / 2, p.z - sd / 2, p.x + sw / 2, p.z + sd / 2, h);
    }
  }
  local(x, z, r, lx, lz) { const c = [1, 0, -1, 0][r], s = [0, 1, 0, -1][r]; return { x: x + lx * c + lz * s, z: z - lx * s + lz * c }; }
  station(type, x, z, r, lx, lz, yawR, o = {}) {
    const p = this.local(x, z, r, lx, lz), a = o.access ? this.local(x, z, r, ...o.access) : p;
    this.stations.push({ id: this.stations.length, type, x: p.x, z: p.z, ax: a.x, az: a.z, yaw: (r + yawR) * Math.PI / 2, sit: !!o.sit, group: o.group ?? -1, by: null });
  }
  wallRun(axis, at, from, to, gaps, glass = false) {
    let s = from;
    for (const [a, b] of [...gaps, [to, to]]) {
      if (a - s > 0.05) {
        const w = axis === 'x' ? { x0: s, x1: a, z0: at - .09, z1: at + .09 } : { z0: s, z1: a, x0: at - .09, x1: at + .09 };
        this.walls.push({ ...w, glass, axis }); this.box(w.x0, w.z0, w.x1, w.z1, CEIL, glass);
      }
      if (b > a) this.walls.push(axis === 'x' ? { x0: a, x1: b, z0: at - .09, z1: at + .09, lintel: true, axis } : { z0: a, z1: b, x0: at - .09, x1: at + .09, lintel: true, axis });
      s = b;
    }
  }
  desk(x, z, r, v) {
    this.prop('desk', x, z, r, [[0, 0, 1.6, .8, .8]], { v });
    this.prop('chair', ...Object.values(this.local(x, z, r, 0, -.72)), r, [[0, 0, .46, .46, .6]], { v });
    this.station('desk', x, z, r, 0, -.7, 0, { sit: true, access: [0, -1.4] });
  }
  pod(x, z, v) {
    for (const dx of [-.81, .81]) { this.desk(x + dx, z - .42, 0, v + (dx > 0 ? 1 : 0)); this.desk(x + dx, z + .42, 2, v + (dx > 0 ? 3 : 2)); }
    this.prop('divider', x, z);
  }
  table(x, z, len, r = 0) { // meeting table along local x
    this.prop('table', x, z, r, [[0, 0, len, 1.3, .8]], { len });
    const n = Math.floor(len / 1.1);
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const lx = (i - (n - 1) / 2) * 1.1, p = this.local(x, z, r, lx, s * 1.0);
      this.prop('chair', p.x, p.z, (r + (s < 0 ? 0 : 2)) % 4, [[0, 0, .46, .46, .6]], { v: 7 });
      this.station('meeting', x, z, r, lx, s * .98, s < 0 ? 0 : 2, { sit: true, access: [lx, s * 1.7] });
    }
  }
  sofa(x, z, r, c = 0) {
    this.prop('sofa', x, z, r, [[0, 0, 2.1, .9, .75]], { c });
    for (const lx of [-.5, .5]) this.station('sofa', x, z, r, lx, .05, 0, { sit: true, access: [lx, .95] });
  }
  chat(x, z, n = 3, rad = .75) { // people standing in a circle
    const g = this.groups = (this.groups || 0) + 1;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + x;
      this.station('chat', x + Math.sin(a) * rad, z + Math.cos(a) * rad, 0, 0, 0, (a + Math.PI) / (Math.PI / 2), { group: g });
    }
  }
  against(type, x, z, r, solid, stType, dist = .8, opt = {}) { // furniture whose front is local +z
    this.prop(type, x, z, r, [solid], opt);
    if (stType) this.station(stType, x, z, r, 0, dist, 2);
  }
  layout() {
    const T = .3, X = this.hx, Z = this.hz;
    this.box(-X - 1, -Z - 1, X + 1, -Z + T / 2, CEIL); this.box(-X - 1, Z - T / 2, X + 1, Z + 1, CEIL);
    this.box(-X - 1, -Z - 1, -X + T / 2, Z + 1, CEIL); this.box(X - T / 2, -Z - 1, X + 1, Z + 1, CEIL);
    this.wallRun('x', -10, -28, -16, [[-23, -21]], true); this.wallRun('z', -16, -20, -10, [[-16, -14]]);
    this.wallRun('x', -11, -7, 7, [[-1.2, 1.2]], true); this.wallRun('z', -7, -20, -11, [[-17, -15]]); this.wallRun('z', 7, -20, -11, [[-17, -15]]);
    this.wallRun('z', 15, -20, -9, [[-17, -13.5]]); this.wallRun('x', -9, 15, 28, [[20, 22.4]]);
    this.wallRun('x', 10, -28, -17, [[-24, -22]]); this.wallRun('z', -17, 10, 20, [[14, 16]]);
    this.wallRun('x', 9, 16, 28, [[18, 22]], true); this.wallRun('z', 16, 9, 20, [[13, 16.5]]);
    // Security cell in the middle of the office
    this.box(JAIL.x0, JAIL.z0, JAIL.x1, JAIL.z1, 2.6, true);
    let v = 0;
    for (const x of [-22.5, -16, -9.5, 9.5, 16, 22.5]) for (const z of [-5.5, 0, 5.5]) {
      if (Math.abs(x) === 9.5 && z === 0) continue;
      this.pod(x, z, v += 5);
    }
    for (const x of [-9.5, 9.5]) { this.prop('hightable', x, 0, 0, [[0, 0, .8, .8, 1.1]]); this.chat(x, 0, 4, .95); }
    // Meeting room and boardroom
    this.table(-22, -15.2, 5.5); this.table(0, -15.8, 7.7);
    this.against('whiteboard', -27.75, -15, 1, [0, 0, 2.4, .12, 2], 'board', .75);
    this.against('tv', 0, -19.75, 0, [0, 0, 2.6, .2, 2], 'board', 1);
    this.against('whiteboard', 5.2, -11.25, 2, [0, 0, 2.4, .12, 2], 'board', .75);
    // Corridors
    this.against('cooler', -15.6, -18.6, 1, [0, 0, .4, .4, 1.3], 'coffee', .6); this.chat(-12.5, -17.5);
    this.against('shelf', -11.5, -19.6, 0, [0, 0, 2.4, .4, 2], 'browse', .7); this.against('printer', -7.5, -13, 3, [0, 0, .8, .7, 1.1], 'print', .75);
    this.against('vending', 7.55, -18.7, 1, [0, 0, 1.1, .8, 2], 'coffee', .85); this.against('shelf', 11, -19.6, 0, [0, 0, 2.4, .4, 2], 'browse', .7);
    this.chat(11.5, -13); this.against('printer', 14.5, -11, 3, [0, 0, .8, .7, 1.1], 'print', .75);
    // Kitchen
    this.prop('counter', 21.5, -19.45, 0, [[0, 0, 8, .8, 1]]);
    for (const lx of [-3, -1, 1.2, 3]) this.station('coffee', 21.5, -19.45, 0, lx, .8, 2);
    this.prop('fridge', 26.4, -19.4, 0, [[0, 0, 1, .8, 2]]); this.station('coffee', 26.4, -19.4, 0, 0, .85, 2);
    this.table(19, -13.8, 2.3); this.table(24.5, -13.8, 3.4); this.chat(17, -17.2, 2, .6);
    // Server room and archive
    for (const x of [-26, -23.4, -20.8]) this.against('rack', x, 19.3, 2, [0, 0, 2.2, .9, 2.2], 'browse', 1);
    this.against('shelf', -27.65, 14, 1, [0, 0, 2.4, .4, 2], 'browse', .7); this.desk(-21.5, 14, 2, 3); this.against('printer', -17.6, 18, 3, [0, 0, .8, .7, 1.1], 'print', .75);
    // Lounge
    this.sofa(22, 19.2, 2, 1); this.sofa(19.4, 16.6, 1, 0); this.sofa(24.6, 16.6, 3, 0); this.prop('coffeetable', 22, 16.6, 0, [[0, 0, 1.3, .8, .45]]);
    this.against('tv', 27.75, 12.5, 3, [0, 0, 2.6, .2, 2], null); this.sofa(24.4, 12.2, 1, 2); this.chat(18.4, 11.8);
    this.against('shelf', 16.4, 18.6, 1, [0, 0, 2.2, .4, 2], 'browse', .7);
    // Reception
    this.prop('reception', 0, 15, 0, [[0, 0, 4.4, .9, 1.1]]); this.station('desk2', 0, 15, 0, -1, -.8, 0); this.station('desk2', 0, 15, 0, 1, -.8, 0);
    this.sofa(-7, 19.2, 2, 2); this.sofa(7, 19.2, 2, 2); this.chat(-6, 13.2); this.chat(5, 9.8);
    this.against('cooler', -16.6, 12, 1, [0, 0, .4, .4, 1.3], 'coffee', .6); this.against('shelf', -12.5, 19.6, 2, [0, 0, 2.4, .4, 2], 'browse', .7); this.chat(-12, 15);
    this.prop('pong', 11.7, 14.6, 0, [[0, 0, 2.7, 1.5, .8]]); this.chat(12, 11);
    for (const z of [14.3, 14.9]) for (const s of [-1, 1]) this.station('browse', 11.7, z, 0, s * 1.75, 0, s < 0 ? 1 : 3);
    for (const [x, z] of [[-27.2, -10.8], [-16.8, -19.2], [-6.2, -19.2], [6.2, -19.2], [15.8, -10], [27.3, -9.9], [-27.3, 9], [27.3, 8], [-9.3, 19.3], [9.4, 19.3], [27.2, 19.2], [-4.2, 3.2], [4.2, 3.2], [-4.2, -3.2], [4.2, -3.2], [-12.9, 2.6], [12.9, -2.6], [-3.4, 15], [3.4, 15], [-26.8, 0], [26.8, 0], [-13, -9.6], [10, -9.2]])
      this.prop('plant', x, z, 0, [[0, 0, .5, .5, 1.2]], { v: Math.abs(x * 7 + z * 3) | 0 });
    for (const [x, z] of [[-13, -2.8], [13, 2.8], [-6, 7.6], [6, 7.6], [-6, -8], [6, -8]]) this.prop('column', x, z, 0, [[0, 0, .55, .55, CEIL]]);
    this.against('arcade', 11.2, 19.4, 2, [0, 0, .8, .9, 1.9], 'arcade', .85, { v: 0 }); this.against('arcade', 12.4, 19.4, 2, [0, 0, .8, .9, 1.9], 'arcade', .85, { v: 1 });
    const lamp = (x, z, r, c, k = 1) => this.lamps.push({ x, z, r, c, k });
    lamp(22, 16, 7, [1, .55, .22], .5); lamp(21.5, -15, 7, [1, .8, .5], .3); lamp(-22, 17, 6, [.15, .75, 1], .5); lamp(0, 0, 4.5, [1, .22, .12], .4); lamp(0, 16, 6, [1, .7, .35], .4); lamp(11.8, 18.2, 3, [.9, .25, 1], .7); lamp(7.8, -18, 2.6, [1, .4, .3], .5); lamp(0, -16, 7, [.35, .5, 1], .22); lamp(-22, -15, 6, [.4, 1, .7], .16);
    if (X > 28) this.wings(lamp); if (Z > 20) this.strips(lamp); if (X > 40) this.annex(lamp);
  }
  wings(lamp) { // arcade, warehouse, gym and garden on either side
    const long = this.hz > 20; for (const s of [-1, 1]) { this.wallRun('z', s * 28, -20, 20, [[-7, -4], [3, 6]]); }
    this.wallRun('x', -1, -40, -28, [[-36, -33]]); this.wallRun('x', -1, 28, 40, [[33, 36]], true);
    // Arcade
    this.floors.push([-40, -20, -28, -1, '#2c2440', 'carpet'], [-37.5, -10.5, -31.5, -4.5, '#6b3fa0', 'disco']);
    for (let i = 0; i < 6; i++) this.against('arcade', -38 + i * 1.5, -19.35, 0, [0, 0, .8, .9, 1.9], 'arcade', .85, { v: i }); for (let i = 0; i < 3; i++) this.against('arcade', -39.35, -15 + i * 1.5, 1, [0, 0, .8, .9, 1.9], 'arcade', .85, { v: i + 6 });
    this.prop('pool', -33.4, -14.6, 0, [[0, 0, 2.7, 1.5, .85]]); for (const lx of [-1, 1]) for (const sz of [-1, 1]) this.station('browse', -33.4, -14.6, 0, lx, sz * 1.25, sz < 0 ? 0 : 2);
    this.prop('dj', -34.5, -2.1, 2, [[0, 0, 2.2, .8, 1.15]]); this.station('dj', -34.5, -2.1, 2, 0, -.62, 0, { access: [1.5, -.2] }); for (const x of [-37.3, -31.7]) this.prop('speaker', x, -2, 2, [[0, 0, .8, .7, 1.6]]);
    for (let i = 0; i < 6; i++) this.station('dance', -36.6 + (i % 3) * 2.1, -9 + Math.floor(i / 3) * 2.4, 0, 0, 0, i * .7);
    lamp(-34.5, -7.5, 7, [.75, .2, 1], 1.1); lamp(-37, -18, 5, [.15, .9, 1], .9); lamp(-31, -16, 5, [1, .2, .6], .7);
    // Warehouse
    this.floors.push([-40, -1, -28, 20, '#8d8f8d', 'tile']);
    for (const [x, z] of [[-34, 8], [-34, 12], [-34, 16]]) { this.prop('crates', x, z, 0, [[0, 0, 5, 1, 2.6]], { v: z }); for (const lx of [-1.6, 1.6]) { this.station('browse', x, z, 0, lx, -.95, 0); } }
    this.prop('forklift', -37.6, 2.4, 1, [[0, 0, 1.3, 2.4, 2]]); this.prop('crates', -30.2, 18.6, 0, [[0, 0, 2.4, 1, 1.4]], { v: 1, low: 1 }); this.chat(-31.5, 1.5); lamp(-34, 10, 9, [1, .75, .35], .45);
    // Gym
    this.floors.push([28, -20, 40, -1, '#3a3f45', 'carpet']);
    for (let i = 0; i < 5; i++) { this.prop('treadmill', 30.2 + i * 2, -18.4, 2, [[0, 0, .9, 1.9, 1.2]]); this.station('gym', 30.2 + i * 2, -18.4, 2, 0, 0, 0, { sit: true, access: [0, -1.5] }); }
    this.prop('ring', 34.6, -10.4, 0, [[-2.4, -2.4, .3, .3, 1.5], [2.4, -2.4, .3, .3, 1.5], [-2.4, 2.4, .3, .3, 1.5], [2.4, 2.4, .3, .3, 1.5]]); for (const [x, z, y] of [[33.4, -10.4, 1], [35.8, -10.4, 3]]) this.station('box', x, z, 0, 0, 0, y);
    this.against('rackw', 39.45, -14, 3, [0, 0, 2.4, .7, 1.2], 'lift', .95); this.against('rackw', 39.45, -5.5, 3, [0, 0, 2.4, .7, 1.2], 'lift', .95); this.against('cooler', 28.5, -12, 1, [0, 0, .4, .4, 1.3], 'coffee', .6); this.chat(30.2, -8); lamp(34.6, -10.4, 6, [1, .3, .15], .7); lamp(34, -18, 6, [.4, .8, 1], .35);
    // Garden
    this.floors.push([28, -1, 40, 20, '#6f8a5a', 'carpet'], [32.4, 5.5, 37.6, 12.5, '#c9bfa6', 'tile']);
    this.prop('fountain', 35, 9, 0, [[0, 0, 2.6, 2.6, .7]]); for (const [x, z] of [[30, 1], [38.4, 1.2], [30, 14.5], [38.5, 14.2], [33, 17.8], [38.6, 18.6], [30, 8.8]]) this.prop('tree', x, z, 0, [[0, 0, .6, .6, 2]], { v: x * 3 + z | 0 });
    this.sofa(35, 18.9, 2, 1); this.sofa(39.2, 8, 3, 0); this.chat(35, 3.2); this.chat(31.8, 12.8, 3); lamp(35, 9, 8, [.45, 1, .5], .5); lamp(35, 9, 3, [.3, .8, 1], .7);
  }
  strips(lamp) { // cafeteria, theatre, archive, car park, party hall
    this.wallRun('x', -20, -40, 40, [[-36, -32], [-10, -8.2], [12.6, 14.6]]); this.wallRun('x', 20, -40, 40, [[-39.6, -37.2], [-3.6, 3.6], [24.3, 26.3], [36.4, 38.8]]);
    for (const [a, z0, z1] of [[-14, -30, -20], [14, -30, -20], [-14, 20, 30], [14, 20, 30]]) this.wallRun('z', a, z0, z1, [z0 < 0 ? [-26.5, -23.5] : [23.5, 26.5]]);
    // Cafeteria
    this.floors.push([-40, -30, -14, -20, '#d9d5ca', 'tile']); for (const x of [-35, -28.5, -21]) this.table(x, -24.8, 3.4); this.prop('counter', -27, -29.45, 0, [[0, 0, 8, .8, 1]]); for (const lx of [-3, -1, 1.2, 3]) this.station('coffee', -27, -29.45, 0, lx, .8, 2); this.against('vending', -38, -29.4, 0, [0, 0, 1.1, .8, 2], 'coffee', .85); this.against('vending', -36.6, -29.4, 0, [0, 0, 1.1, .8, 2], 'coffee', .85); this.chat(-17, -27.5); lamp(-27, -26, 9, [1, .8, .5], .4);
    // Theatre
    this.floors.push([-14, -30, 14, -20, '#5a2230', 'carpet'], [-6, -29.8, 6, -27, '#b98a5a', 'wood']); this.against('tv', 0, -29.75, 0, [0, 0, 2.6, .2, 2], 'board', 1.1); for (const x of [-4.6, 4.6]) this.prop('speaker', x, -29.2, 0, [[0, 0, .8, .7, 1.6]]); for (const x of [-7, 0, 7]) for (const z of [-24.6, -22.2]) this.sofa(x, z, 2, 1); lamp(0, -27, 7, [1, .3, .3], .8);
    // Archive
    this.floors.push([14, -30, 40, -20, '#80604f', 'carpet']); for (const x of [18, 22.5, 27, 31.5, 36]) { this.prop('shelf', x, -26.2, 1, [[0, 0, 2.4, .4, 2]]); this.station('browse', x, -26.2, 1, 0, .75, 2); this.prop('shelf', x, -26.2, 3, []); this.station('browse', x, -26.2, 3, 0, .75, 2); } this.chat(38, -22.6); lamp(27, -25, 11, [1, .65, .3], .35);
    // Car park
    this.floors.push([-40, 20, -14, 30, '#5b5e62', 'tile']); for (const [x, v] of [[-34.5, 0], [-29.5, 1], [-24.5, 2], [-19, 3]]) this.prop('car', x, 27, 0, [[0, 0, 1.9, 4.2, 1.4]], { v }); this.chat(-22, 22); this.chat(-31.5, 22.4, 2, .6); lamp(-27, 25, 10, [1, .85, .3], .35);
    // Lobby garden and party hall
    this.floors.push([-14, 20, 14, 30, '#cfc8b8', 'tile'], [19, 22, 34, 29, '#c0357a', 'disco'], [14, 20, 40, 30, '#2b2f4a', 'carpet']); this.prop('fountain', 0, 25.4, 0, [[0, 0, 2.6, 2.6, .7]]); for (const [x, z] of [[-10, 28.4], [10, 28.4], [-6, 28.6], [6, 28.6], [-11.8, 21.6], [11.8, 21.6]]) this.prop('tree', x, z, 0, [[0, 0, .6, .6, 2]], { v: x * 3 + z | 0 }); this.sofa(-7.5, 24.6, 1, 2); this.sofa(7.5, 24.6, 3, 2); this.chat(3.5, 22.4);
    this.prop('dj', 37.8, 25.5, 3, [[0, 0, 2.2, .8, 1.15]]); this.station('dj', 37.8, 25.5, 3, 0, -.62, 0, { access: [1.5, -.2] }); for (const z of [22.6, 28.5]) this.prop('speaker', 38.2, z, 3, [[0, 0, .8, .7, 1.6]]); for (let i = 0; i < 8; i++) this.station('dance', 21.5 + (i % 4) * 3, 24.2 + Math.floor(i / 4) * 2.6, 0, 0, 0, i * .9); this.sofa(16, 28.9, 2, 1); lamp(26, 25.5, 8, [1, .2, .7], 1.1); lamp(35, 25.5, 6, [.2, .5, 1], .9); lamp(0, 25, 8, [.5, .9, 1], .4);
  }
  annex(lamp) { // library, server hall and games room to the west; studio, swimming pool and park to the east
    this.wallRun('z', -40, -30, 30, [[-26, -23], [-9, -6.5], [4.5, 7], [23.5, 26.5]]); this.wallRun('z', 40, -30, 30, [[-26.5, -23.5], [-11, -8.5], [3.5, 6], [15.5, 17.5]]);
    for (const z of [-12, 10]) { this.wallRun('x', z, -54, -40, [[-49, -46]]); this.wallRun('x', z, 40, 54, [[46, 49]], true); }
    // Library
    this.floors.push([-54, -30, -40, -12, '#5b4438', 'carpet']); for (const x of [-51, -47.5, -44]) { this.prop('shelf', x, -26, 1, [[0, 0, 2.4, .4, 2]]); this.station('browse', x, -26, 1, 0, .75, 2); this.prop('shelf', x, -26, 3, []); this.station('browse', x, -26, 3, 0, .75, 2); }
    this.table(-47.3, -19, 5.5); this.sofa(-53.2, -15.4, 1, 1); this.chat(-43, -15.4); lamp(-47, -21, 10, [1, .7, .35], .45);
    // Server hall
    this.floors.push([-54, -12, -40, 10, '#2f363e', 'tile']); for (const z of [-5, -1, 3]) for (const x of [-52.2, -43.5]) this.against('rack', x, z, 0, [0, 0, 2.2, .9, 2.2], 'browse', 1);
    this.against('printer', -53.4, 7.4, 1, [0, 0, .8, .7, 1.1], 'print', .75); this.chat(-47.5, -9.4); lamp(-52, -1, 7, [.15, .7, 1], .9); lamp(-43, 0, 7, [.1, 1, .7], .6);
    // Games room
    this.floors.push([-54, 10, -40, 30, '#3d2f4f', 'carpet']); this.prop('pong', -47, 17, 0, [[0, 0, 2.7, 1.5, .8]]); for (const z of [16.7, 17.3]) for (const s of [-1, 1]) this.station('browse', -47, z, 0, s * 1.75, 0, s < 0 ? 1 : 3);
    this.prop('pool', -47, 24, 0, [[0, 0, 2.7, 1.5, .85]]); for (const lx of [-1, 1]) for (const sz of [-1, 1]) this.station('browse', -47, 24, 0, lx, sz * 1.25, sz < 0 ? 0 : 2);
    for (let i = 0; i < 5; i++) this.against('arcade', -53.35, 17 + i * 1.5, 1, [0, 0, .8, .9, 1.9], 'arcade', .85, { v: i + 2 }); this.sofa(-47, 29.2, 2, 2); this.chat(-42.6, 13); lamp(-52, 20, 7, [1, .25, .7], .9); lamp(-46, 23, 7, [1, .7, .25], .5);
    // Studio
    this.floors.push([40, -30, 54, -12, '#5d7076', 'carpet']); for (const x of [45, 50.5]) for (const z of [-26.5, -21.5, -16.5]) this.pod(x, z, Math.round(x - z * 3)); this.against('whiteboard', 53.75, -19, 3, [0, 0, 2.4, .12, 2], 'board', .75); lamp(47, -21, 10, [.6, .8, 1], .3);
    // Swimming pool
    this.floors.push([40, -12, 54, 10, '#cfe0e2', 'tile']); this.prop('swim', 47.5, -1, 0, [[0, 0, 6, 12, .5]]); for (const z of [-5, 1.5]) this.sofa(53.2, z, 3, 1); this.chat(42.4, -2.5); this.chat(47.5, 7.6); this.against('cooler', 41, 8.6, 1, [0, 0, .4, .4, 1.3], 'coffee', .6); this.prop('tree', 53, 8.8, 0, [[0, 0, .6, .6, 2]], { v: 1 }); this.prop('tree', 53, -10.8, 0, [[0, 0, .6, .6, 2]], { v: 2 }); lamp(47.5, -1, 9, [.2, .8, 1], .9);
    // Park
    this.floors.push([40, 10, 54, 30, '#6f8a5a', 'carpet'], [43.5, 16.5, 51.5, 24.5, '#c9bfa6', 'tile']); this.prop('fountain', 47.5, 20.5, 0, [[0, 0, 2.6, 2.6, .7]]);
    for (const [x, z] of [[42, 12.6], [52.5, 12.4], [42, 21.5], [52.8, 25], [42.4, 28.4], [47.5, 28.6], [52.6, 28.8]]) this.prop('tree', x, z, 0, [[0, 0, .6, .6, 2]], { v: x * 3 + z | 0 });
    this.sofa(53.2, 18, 3, 0); this.sofa(45, 29.2, 2, 1); this.chat(47.5, 14); this.chat(50.5, 26.4); lamp(47.5, 20.5, 9, [.5, 1, .5], .6);
  }

  // ---------- collision and sight ----------
  collide(p, r) {
    for (const b of this.near[clamp(Math.floor((p.z + this.hz) / 2), 0, this.hz - 1) * this.hx + clamp(Math.floor((p.x + this.hx) / 2), 0, this.hx - 1)]) {
      if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-5) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; continue; }
      const l = p.x - b.x0, R = b.x1 - p.x, t = p.z - b.z0, B = b.z1 - p.z, m = Math.min(l, R, t, B);
      if (m === l) p.x = b.x0 - r; else if (m === R) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
  // Distance along a 3D ray to the first solid box
  ray(ox, oy, oz, dx, dy, dz, max, skipGlass = false) {
    let best = max;
    for (const b of this.boxes) {
      if (skipGlass && b.glass) continue;
      let t0 = 0, t1 = best;
      for (let k = 0; k < 3 && t1 >= t0; k++) {
        const o = k === 0 ? ox : k === 1 ? oy : oz, d = k === 0 ? dx : k === 1 ? dy : dz, a = k === 0 ? b.x0 : k === 1 ? 0 : b.z0, c = k === 0 ? b.x1 : k === 1 ? b.h : b.z1;
        if (Math.abs(d) < 1e-7) { if (o < a || o > c) t1 = -1; continue; }
        const u = (a - o) / d, v = (c - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      }
      if (t1 >= t0 && t0 < best) best = t0;
    }
    return best;
  }
  sees(a, b) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); return d < .1 || this.ray(a.x, 1.5, a.z, dx / d, b.low ? -.95 / d : 0, dz / d, d, true) >= d; } // somebody ducked is hidden by a desk, somebody standing only by a wall
  // Something solid enough to duck behind, within reach. Chairs are too small, and you can see through the cell
  cover(p, reach = .8) { return this.near[clamp(Math.floor((p.z + this.hz) / 2), 0, this.hz - 1) * this.hx + clamp(Math.floor((p.x + this.hx) / 2), 0, this.hx - 1)].some(b => !b.glass && b.h >= .7 && Math.hypot(p.x - clamp(p.x, b.x0, b.x1), p.z - clamp(p.z, b.z0, b.z1)) < reach); }

  // ---------- navigation ----------
  buildNav() {
    this.near = Array.from({ length: this.hx * this.hz }, (_, i) => { const x = (i % this.hx) * 2 - this.hx, z = Math.floor(i / this.hx) * 2 - this.hz; return this.boxes.filter(b => b.x0 < x + 3 && b.x1 > x - 1 && b.z0 < z + 3 && b.z1 > z - 1); }); // furniture around each 2 m square, so a big office costs no more than a small one
    const { nx: NX, nz: NZ } = this, R = .3, g = new Uint8Array(NX * NZ).fill(1);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = this.cx(i), z = this.cz(j);
      for (const b of this.boxes) if (x > b.x0 - R && x < b.x1 + R && z > b.z0 - R && z < b.z1 + R) { g[j * NX + i] = 0; break; }
    }
    // keep only the region connected to the middle corridor
    const start = this.cell(0, 5), seen = new Uint8Array(NX * NZ), q = [start]; seen[start] = 1;
    while (q.length) { const c = q.pop(); for (const n of [c - 1, c + 1, c - NX, c + NX]) if (n >= 0 && n < g.length && g[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
    this.free = seen; this.cells = []; seen.forEach((v, i) => v && this.cells.push(i));
    this.G = new Float32Array(NX * NZ); this.F = new Float32Array(NX * NZ); this.from = new Int32Array(NX * NZ); this.stamp = new Uint32Array(NX * NZ); this.done = new Uint32Array(NX * NZ); this.run = 0;
  }
  cx(i) { return (i + .5) * CELL - this.hx; } cz(j) { return (j + .5) * CELL - this.hz; }
  cell(x, z) { return clamp(Math.floor((z + this.hz) / CELL), 0, this.nz - 1) * this.nx + clamp(Math.floor((x + this.hx) / CELL), 0, this.nx - 1); }
  pos(c) { return { x: this.cx(c % this.nx), z: this.cz(Math.floor(c / this.nx)) }; }
  nearest(x, z) {
    const { nx: NX, nz: NZ } = this, c = this.cell(x, z); if (this.free[c]) return c;
    const ci = c % NX, cj = Math.floor(c / NX); let best = -1, bd = 1e9;
    for (let r = 1; r < 14; r++) {
      for (let j = Math.max(0, cj - r); j <= Math.min(NZ - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(NX - 1, ci + r); i++) {
        if (!this.free[j * NX + i]) continue; const d = Math.hypot(this.cx(i) - x, this.cz(j) - z); if (d < bd) { bd = d; best = j * NX + i; }
      }
      if (best >= 0) return best;
    }
    return this.cells[0];
  }
  clear(x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / .2); for (let i = 0; i <= n; i++) if (!this.free[this.cell(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)]) return false; return true; }
  path(x0, z0, x1, z1) {
    const NX = this.nx, s = this.nearest(x0, z0), e = this.nearest(x1, z1), { G, F, from, stamp, done, free } = this, run = ++this.run, lim = this.limit, ei = e % NX, ej = Math.floor(e / NX);
    const h = c => { const a = Math.abs(c % NX - ei), b = Math.abs(Math.floor(c / NX) - ej); return Math.max(a, b) + .414 * Math.min(a, b); };
    const heap = [s]; G[s] = 0; F[s] = h(s); stamp[s] = run; from[s] = -1;
    const push = c => { let i = heap.push(c) - 1; while (i) { const p = i - 1 >> 1; if (F[heap[p]] <= F[c]) break; heap[i] = heap[p]; i = p; } heap[i] = c; };
    const pop = () => { const top = heap[0], c = heap.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && F[heap[k + 1]] < F[heap[k]]) k++; if (F[heap[k]] >= F[c]) break; heap[i] = heap[k]; i = k; } heap[i] = c; } return top; };
    while (heap.length) {
      const c = pop(); if (c === e) break; if (done[c] === run) continue; done[c] = run;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const n = c + di + dj * NX;
        if (n < 0 || n >= free.length || !free[n] || done[n] === run || (di && dj && (!free[c + di] || !free[c + dj * NX]))) continue;
        const g = G[c] + (di && dj ? 1.414 : 1) + (lim && Math.hypot(this.cx(n % NX) - lim.x, this.cz(Math.floor(n / NX)) - lim.z) > lim.r - .7 ? 8 : 0); // stay inside the area
        if (stamp[n] !== run || g < G[n]) { stamp[n] = run; G[n] = g; F[n] = g + h(n); from[n] = c; push(n); }
      }
    }
    if (stamp[e] !== run) return [];
    const raw = []; for (let c = e; c >= 0; c = from[c]) raw.push(this.pos(c)); raw.reverse();
    const out = []; let a = 0; // pull the string tight
    while (a < raw.length - 1) { let b = Math.min(raw.length - 1, a + 40); while (b > a + 1 && !this.clear(raw[a].x, raw[a].z, raw[b].x, raw[b].z)) b--; out.push(raw[b]); a = b; }
    return out;
  }
}
