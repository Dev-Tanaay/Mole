export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, k) => a + (b - a) * k;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const turn = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.range = (a, b) => a + f() * (b - a);
  f.pick = a => a[Math.floor(f() * a.length)];
  return f;
}
// Column-major 4x4 matrices, mutated in place to avoid garbage.
export const mat = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
export function mul(o, a, b) {
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
    for (let r = 0; r < 4; r++) o[c + r] = a[r] * x + a[r + 4] * y + a[r + 8] * z + a[r + 12] * w;
  }
  return o;
}
export function persp(o, fov, asp, n, f) {
  const t = 1 / Math.tan(fov / 2); o.fill(0);
  o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o;
}
export function ortho(o, s, n, f) { o.fill(0); o[0] = o[5] = 1 / s; o[10] = 2 / (n - f); o[14] = (f + n) / (n - f); o[15] = 1; return o; }
export function lookAt(o, e, t) {
  let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0; o[4] = 0; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * e[0] + xz * e[2]); o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); o[15] = 1;
  return o;
}
export function tr(m, x, y, z) { for (let r = 0; r < 4; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z; return m; }
function rot(m, i, j, a) { const c = Math.cos(a), s = Math.sin(a); for (let r = 0; r < 4; r++) { const p = m[i + r], q = m[j + r]; m[i + r] = p * c + q * s; m[j + r] = q * c - p * s; } return m; }
export const rx = (m, a) => rot(m, 4, 8, a);
export const ry = (m, a) => rot(m, 8, 0, a);
export const rz = (m, a) => rot(m, 0, 4, a);
export function sc(m, x, y, z) { for (let r = 0; r < 4; r++) { m[r] *= x; m[4 + r] *= y; m[8 + r] *= z; } return m; }
