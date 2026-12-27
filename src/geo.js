// Procedural modelling. Vertex = position (3 floats), normal (3 bytes), colour (3 bytes) + material id (1 byte).
export const M = { matte: 0, carpet: 1, wood: 2, tile: 3, glow: 4, screen: 5, ceiling: 6, gloss: 7, city: 8, cloth: 9, disco: 10 };
const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.ox = this.oz = this.oy = 0; this.cs = 1; this.sn = 0; }
  at(x, z, r = 0, y = 0) { this.ox = x; this.oz = z; this.oy = y; this.cs = [1, 0, -1, 0][r]; this.sn = [0, 1, 0, -1][r]; return this; }
  vert(x, y, z, nx, ny, nz, c, m) {
    const { cs, sn } = this; this.p.push(this.ox + x * cs + z * sn, this.oy + y, this.oz - x * sn + z * cs);
    const l = Math.hypot(nx, ny, nz) || 1; this.n.push((nx * cs + nz * sn) / l, ny / l, (-nx * sn + nz * cs) / l); this.c.push(c[0], c[1], c[2], m); return this.p.length / 3 - 1;
  }
  tri(a, b, c) { // fixes its own winding from the vertex normals
    const { p, n } = this, A = a * 3, B = b * 3, C = c * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const d = (uy * vz - uz * vy) * (n[A] + n[B] + n[C]) + (uz * vx - ux * vz) * (n[A + 1] + n[B + 1] + n[C + 1]) + (ux * vy - uy * vx) * (n[A + 2] + n[B + 2] + n[C + 2]);
    d >= 0 ? this.i.push(a, b, c) : this.i.push(a, c, b);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  plane(x0, z0, x1, z1, y, col, m, down) { const c = hex(col), n = down ? -1 : 1; this.quad(this.vert(x0, y, z0, 0, n, 0, c, m), this.vert(x1, y, z0, 0, n, 0, c, m), this.vert(x1, y, z1, 0, n, 0, c, m), this.vert(x0, y, z1, 0, n, 0, c, m)); }
  // Box with softened edges; y is the bottom, x/z the centre
  box(x, y, z, w, h, d, col, m = 0, bev = .012) {
    if (Math.min(w, h, d) < .036) bev = 0;
    const c = hex(col), H = [w / 2, h / 2, d / 2], O = [x, y + H[1], z], b = Math.min(bev, H[0] * .9, H[1] * .9, H[2] * .9), id = {};
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) {
      const s = [sx, sy, sz], q = s.map((v, k) => O[k] + v * (H[k] - (k === a ? 0 : b))), n = [0, 0, 0]; n[a] = s[a]; id[`${sx},${sy},${sz},${a}`] = this.vert(...q, ...n, c, m);
    }
    const g = (s, a) => id[`${s[0]},${s[1]},${s[2]},${a}`];
    for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const s of [-1, 1]) { const f = (p, q) => { const o = []; o[a] = s; o[u] = p; o[v] = q; return g(o, a); }; this.quad(f(-1, -1), f(1, -1), f(1, 1), f(-1, 1)); }
      if (bev) for (const p of [-1, 1]) for (const q of [-1, 1]) { const f = (s, ax) => { const o = []; o[a] = s; o[u] = p; o[v] = q; return g(o, ax); }; this.quad(f(-1, u), f(1, u), f(1, v), f(-1, v)); } }
    if (bev) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const s = [sx, sy, sz]; this.tri(g(s, 0), g(s, 1), g(s, 2)); }
  }
  // Stack of ellipses: rings = [y, radiusX, radiusZ, offsetZ]
  lathe(x, z, rings, seg, col, m = 0, a0 = 0, a1 = Math.PI * 2) {
    const c = hex(col), rows = [], full = a1 - a0 > 6.28;
    rings.forEach((r, k) => { const a = rings[Math.max(0, k - 1)], b = rings[Math.min(rings.length - 1, k + 1)], dy = b[0] - a[0], dr = (b[1] + b[2] - a[1] - a[2]) / 2, row = [];
      for (let i = 0; i <= seg; i++) { const t = a0 + (a1 - a0) * i / seg, s = Math.sin(t), q = Math.cos(t); row.push(this.vert(x + s * r[1], r[0], z + (r[3] || 0) + q * r[2], s * dy / (r[1] + .01) * (r[1] + r[2]) / 2, -dr, q * dy / (r[2] + .01) * (r[1] + r[2]) / 2, c, m)); }
      rows.push(row); });
    const flip = rings[rings.length - 1][0] < rings[0][0]; if (flip) for (const r of rows) for (const v of r) { this.n[v * 3] *= -1; this.n[v * 3 + 1] *= -1; this.n[v * 3 + 2] *= -1; }
    for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < seg; i++) this.quad(rows[k][i], rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i]);
    if (full) for (const [k, s] of [[0, flip ? 1 : -1], [rows.length - 1, flip ? -1 : 1]]) { const r = rings[k]; if (r[1] < .004) continue; const o = this.vert(x, r[0], z + (r[3] || 0), 0, s, 0, c, m), e = []; for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2; e.push(this.vert(x + Math.sin(t) * r[1], r[0], z + (r[3] || 0) + Math.cos(t) * r[2], 0, s, 0, c, m)); } for (let i = 0; i < seg; i++) this.tri(o, e[i], e[i + 1]); }
  }
  cyl(x, y, z, r, h, col, m = 0, seg = 12, r2 = r) { this.lathe(x, z, [[y, r, r], [y + h, r2, r2]], seg, col, m); }
  ball(x, y, z, rx, ry, rz, col, m = 0, seg = 10, rows = 7) { const l = []; for (let i = 0; i <= rows; i++) { const a = i / rows * Math.PI; l.push([y - Math.cos(a) * ry, Math.sin(a) * rx, Math.sin(a) * rz]); } this.lathe(x, z, l, seg, col, m); }
  leaf(x, y, z, a, len, rise, w, col) { // curved plant leaf, visible from both sides
    const c = hex(col), s = Math.sin(a), q = Math.cos(a), pts = [[0, 0, .3], [.4, rise * .75, 1], [.8, rise, .7], [1, rise * .8, 0]];
    for (const n of [1, -1]) { let prev = null; for (const [t, h, ww] of pts) { const px = x + s * len * t, pz = z + q * len * t, L = this.vert(px + q * w * ww, y + h, pz - s * w * ww, s * .3 * n, n, q * .3 * n, c, 9), R = this.vert(px - q * w * ww, y + h, pz + s * w * ww, s * .3 * n, n, q * .3 * n, c, 9); if (prev) this.quad(prev[0], L, R, prev[1]); prev = [L, R]; } }
  }
  pack() {
    const n = this.p.length / 3, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf);
    for (let i = 0; i < n; i++) { f.set(this.p.slice(i * 3, i * 3 + 3), i * 5); for (let k = 0; k < 3; k++) b[i * 20 + 12 + k] = Math.round(this.n[i * 3 + k] * 127); for (let k = 0; k < 4; k++) u[i * 20 + 16 + k] = this.c[i * 4 + k]; }
    return { data: buf, index: new Uint32Array(this.i), count: this.i.length };
  }
}
