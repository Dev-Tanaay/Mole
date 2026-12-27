// Where a shot goes: straight through the crosshair. The mouse gets no help at all.
// The arrow keys can't look up or down, so they get the right height, but only when the crosshair is already on somebody from left to right.
export function aim(sim, cam, arrows) {
  const p = sim.player, e = cam.eye, v = [cam.at[0] - e[0], cam.at[1] - e[1], cam.at[2] - e[2]], l = Math.hypot(...v), skip = Math.hypot(e[0] - p.x, e[2] - p.z) + .25; let d = v.map(n => n / l);
  if (arrows) {
    const h = Math.hypot(d[0], d[2]) || 1, x = d[0] / h, z = d[2] / h; let near = 45, y = 0;
    for (const t of sim.chars) {
      if (t === p || !sim.alive(t) || t.state === 'carried' || (p.role === 'hider' && t.role !== 'hunter')) continue;
      const k = (t.x - e[0]) * x + (t.z - e[2]) * z, b = sim.outline(t); if (k < skip || k > near || Math.abs((t.x - e[0]) * z - (t.z - e[2]) * x) > sim.wide(t, b, x, z)) continue; near = k; y = b.chest;
    }
    if (near < 45) { const n = Math.hypot(near, y - e[1]); d = [x * near / n, (y - e[1]) / n, z * near / n]; }
  }
  return { o: e, d, skip };
}
