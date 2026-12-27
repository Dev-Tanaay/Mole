import { JAIL } from './world.js';
import { RULES, PICK } from './sim.js';
import { dist } from './math.js';
const $ = s => document.querySelector(s);
import { keysFor } from './actions.js';
export class Hud {
  constructor(world) { this.last = {}; this.bub = []; this.pings = []; this.tags = new Map(); this.ctx = $('#map canvas').getContext('2d'); this.plan(world); }
  plan(world) { // floor plan for the little map, whatever size the office is
    if (this.world === world) return; this.world = world; const { hx: HX, hz: HZ } = world, k = this.k = 336 / (2 * HX), H = this.H = Math.round(HZ * 2 * k), el = $('#map canvas'); el.width = 336; el.height = H; const b = this.base = document.createElement('canvas'); b.width = 336; b.height = H; const c = b.getContext('2d'); c.fillStyle = '#39424f'; c.fillRect(0, 0, 336, H);
    const R = (q, col) => { c.fillStyle = col; c.fillRect((q.x0 + HX) * k, (q.z0 + HZ) * k, Math.max(1.5, (q.x1 - q.x0) * k), Math.max(1.5, (q.z1 - q.z0) * k)); };
    for (const l of world.lamps) if (l.k > .4) { c.fillStyle = `rgba(${l.c.map(v => Math.round(v * 255))},.16)`; c.beginPath(); c.arc((l.x + HX) * k, (l.z + HZ) * k, l.r * k * .7, 0, 7); c.fill(); }
    for (const q of world.boxes) if (q.h < 3) R(q, '#566070'); for (const w of world.walls) if (!w.lintel) R(w, w.glass ? '#9cc5d1' : '#d9d4c8'); R(JAIL, '#d2583a');
  }
  set(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }
  begin(sim) { this.plan(sim.world); this.clearNames(); $('#hud').className = ''; this.last = {}; this.pings = []; $('#feed').textContent = ''; $('#bubbles').textContent = ''; this.bub = []; $('#hud').hidden = false; $('#ear').style.opacity = 0; $('#who').textContent = sim.role === 'hunter' ? 'Hunter' : 'Mole'; $('#keys').innerHTML = keysFor(sim.role, sim.fx).map(([a, b]) => `<kbd>${a}</kbd><span>${b}</span>`).join(''); }
  clearNames() { for (const t of this.tags.values()) t.remove(); this.tags.clear(); }
  names(sim, R, cam) { // moles can tell each other apart; the hunter gets nothing
    if (!sim.online) return; const show = sim.role === 'hider' && !sim.over; for (const c of sim.chars) { const want = show && c.name && c !== sim.player && c.role === 'hider' && c.state !== 'dead'; let t = this.tags.get(c.id); if (!want) { if (t) { t.remove(); this.tags.delete(c.id); } continue; } if (!t) { t = document.createElement('div'); t.textContent = c.name; $('#names').append(t); this.tags.set(c.id, t); } const p = R.project(c.x, 2.15 * (c.look.h || 1), c.z), d = Math.hypot(c.x - cam.eye[0], c.z - cam.eye[2]); t.style.display = p ? '' : 'none'; if (p) { t.style.transform = `translate(${p[0] | 0}px,${p[1] | 0}px) translate(-50%,-100%)`; t.style.opacity = d > 20 ? .55 : 1; } }
  }
  hide() { $('#hud').hidden = true; this.clearNames(); $('#bubbles').textContent = ''; this.bub = []; }
  feed(text, cls = '') { const d = document.createElement('div'); d.textContent = text; d.className = cls; const f = $('#feed'); f.append(d); while (f.children.length > 4) f.firstChild.remove(); setTimeout(() => d.remove(), 5000); }
  title(a, b) { const t = $('#title'); t.innerHTML = '<b></b><span></span>'; t.firstChild.textContent = a; t.lastChild.textContent = b; t.className = ''; void t.offsetWidth; t.className = 'show'; }
  cheer(text) { const d = document.createElement('div'); d.textContent = text; $('#cheer').append(d); setTimeout(() => d.remove(), 1800); }
  hurt() { const h = $('#hurt'); h.style.opacity = .8; clearTimeout(this.ht); this.ht = setTimeout(() => h.style.opacity = 0, 250); }
  say(id, text) { let b = this.bub.find(b => b.id === id); if (!b) { if (this.bub.length > 9) this.bub.shift().el.remove(); b = { id, el: document.createElement('div') }; $('#bubbles').append(b.el); this.bub.push(b); } b.el.textContent = text; b.t = 2.6; }
  whistle(sim, cam, e, at = sim.player) { const p = at, j = (Math.random() - .5) * .7; this.earYaw = Math.atan2(e.x - p.x, e.z - p.z) + j; this.earT = 2.2; const s = 1.5 + dist(p, e) * .1; this.pings.push({ x: e.x + (Math.random() - .5) * 2 * s, z: e.z + (Math.random() - .5) * 2 * s, t: 5, r: 2 + s }); }
  bubbles(sim, R, cam, dt) {
    for (let i = this.bub.length - 1; i >= 0; i--) { const b = this.bub[i], c = sim.chars[b.id]; b.t -= dt; const y = (c.st?.sit ? 1.55 : 2) * c.look.h, d = Math.hypot(c.x - cam.eye[0], c.z - cam.eye[2]), p = b.t > 0 && d < 13 ? R.project(c.x, y, c.z) : null; if (b.t <= 0) { b.el.remove(); this.bub.splice(i, 1); continue; }
      const dx = (c.x - cam.eye[0]) / d, dz = (c.z - cam.eye[2]) / d, ok = p && this.world.ray(cam.eye[0], 1.7, cam.eye[2], dx, 0, dz, d, true) >= d; b.el.style.display = ok ? '' : 'none'; if (ok) b.el.style.transform = `translate(${p[0] | 0}px,${p[1] | 0}px) translateY(-100%) scale(${Math.min(1, 5 / d + .35).toFixed(2)})`; }
  }
  update(sim, cam, dt, act, at = sim.player) {
    const p = sim.player, z = sim.zone, last = z.stage >= sim.radii.length - 1, secs = Math.ceil(last ? sim.matchTime - sim.t : z.shrinking ? RULES.shrinkTime - (sim.t - z.start) : sim.nextShrink());
    this.set('s', secs, v => { $('#secs').textContent = Math.max(0, v); if (v <= 3 && v > 0 && !z.shrinking) this.onTick?.(); });
    this.set('ct', last ? 'until the hiders win' : z.shrinking ? 'Area is shrinking' : 'until the area shrinks', v => $('#clocktext').textContent = v); this.set('hot', z.shrinking, v => $('#clock').classList.toggle('hot', v));
    this.set('hp', Math.ceil(p.hp), (v) => { $('#hp').style.transform = `scaleX(${v / 100})`; $('#hp').classList.toggle('low', v <= 35); });
    this.set('left', sim.hidersLeft().length, v => $('#count').textContent = sim.role === 'hunter' ? `${v} mole${v === 1 ? '' : 's'} left` : !sim.alive(p) ? `${v} mole${v === 1 ? '' : 's'} still out there` : v === 1 ? 'You are the last mole' : `${v} moles left, including you`);
    this.set('blue', p.outside, v => $('#blue').style.opacity = v ? .9 : 0);
    this.set('dk', sim.isDark(), v => $('#hud').classList.toggle('dark', v)); const near = sim.role === 'hider' && sim.alive(p) && sim.hunter && dist(p, sim.hunter), ready = sim.role === 'hider' && p.state === 'free' && !p.stab && sim.behind(p) && p.cool <= 0, on = p.state === 'free' && !!act.target, good = ready && on; // gold crosshair: this shot hits
    this.set('cr', `${p.gun ? 'gun ' : ''}${good || (on && sim.role === 'hunter' && p.gun) ? 'good' : ''}`, v => $('#cross').className = v);
    const chips = p.state === 'jailed' ? act.list.map(a => [a.key, a.label]) : []; /* no pop-ups while you play: the key list in the corner is the guide. Only the cell has keys of its own */ const info = p.outside && p.state !== 'carried' ? 'Get back inside the area!' : act.info || (sim.role === 'hunter' && sim.fx.lasso && p.lassoCool > 0 && p.lassoCool < 3 ? 'Lasso almost ready' : p.cool > 1.2 ? `Reloading ${Math.ceil(p.cool)}` : '');
    const t = sim.over ? '' : (info ? `<span>${info}</span>` : '') + chips.map(([k, l]) => `<span${l === 'Assassinate' ? ' class="kill"' : ''}><kbd>${k}</kbd> ${l}</span>`).join('');
    this.set('pr', t, v => $('#prompt').innerHTML = v);
    const hold = p.pickT > 0 ? [p.pickT / PICK, 'Picking the lock…'] : p.state === 'carried' ? [p.held / RULES.holdTime, 'Breaking free'] : p.carry ? [(sim.online ? sim.grip : p.carry.held) / RULES.holdTime, 'They are breaking free'] : null; this.set('hd', hold ? hold[1] : '', v => { $('#hold').style.display = v ? 'block' : 'none'; $('#hold span').textContent = v; }); if (hold) $('#hold i').style.transform = `scaleX(${Math.min(1, hold[0])})`;
    if (this.earT > 0) { this.earT -= dt; const e = $('#ear'); e.style.opacity = this.earT > .6 ? 1 : 0; e.style.transform = `rotate(${(cam.yaw - this.earYaw).toFixed(3)}rad)`; }
    if (near !== false && near < 9) { this.beat = (this.beat || 0) - dt; if (this.beat <= 0) { this.beat = .55 + near * .09; this.onBeat?.(); } }
    if ((this.mt = (this.mt || 0) - dt) <= 0) { this.mt = 1 / 15; this.map(sim, cam, at); }
  }
  map(sim, cam, at) {
    const c = this.ctx, k = this.k, H = this.H, X = x => (x + this.world.hx) * k, Z = v => (v + this.world.hz) * k, z = sim.zone; c.drawImage(this.base, 0, 0);
    c.fillStyle = '#2f8fe077'; c.beginPath(); c.rect(0, 0, 336, H); c.moveTo(X(z.x) + z.r * k, Z(z.z)); c.arc(X(z.x), Z(z.z), z.r * k, 0, Math.PI * 2); c.fill('evenodd'); c.lineWidth = 3; c.strokeStyle = '#58b8ff'; c.beginPath(); c.arc(X(z.x), Z(z.z), z.r * k, 0, 7); c.stroke();
    if (z.nr < z.r) { c.lineWidth = 2; c.strokeStyle = '#fff'; c.beginPath(); c.arc(X(z.nx), Z(z.nz), z.nr * k, 0, 7); c.stroke(); }
    this.pings = this.pings.filter(p => (p.t -= 1 / 15) > 0); for (const p of this.pings) { c.strokeStyle = `rgba(227,178,60,${Math.min(1, p.t / 2)})`; c.lineWidth = 3; c.beginPath(); c.arc(X(p.x), Z(p.z), p.r * k, 0, 7); c.stroke(); }
    c.fillStyle = '#7fe8dc'; if (sim.online && sim.role === 'hider') for (const o of sim.chars) if (o.name && o.role === 'hider' && o !== sim.player && sim.alive(o)) { c.beginPath(); c.arc(X(o.x), Z(o.z), 4, 0, 7); c.fill(); }
    c.fillStyle = '#ffd34d'; for (const s of sim.secrets) { c.beginPath(); c.arc(X(s.x), Z(s.z), 5, 0, 7); c.fill(); }
    const p = at; c.save(); c.translate(X(p.x), Z(p.z)); c.rotate(-cam.yaw); c.fillStyle = '#e3b23c'; c.strokeStyle = '#1d2430'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 11); c.lineTo(7.5, -7); c.lineTo(0, -3); c.lineTo(-7.5, -7); c.closePath(); c.fill(); c.stroke(); c.restore();
  }
  end(sim, won) { // who won and why, no scores
    const o = sim.over, me = sim.role === 'hunter'; $('#prompt').textContent = ''; this.last.pr = null; this.clearNames(); $('#end').hidden = false; $('#end h2').textContent = won ? (me ? 'Every mole found' : 'The moles got away with it') : me ? 'The moles win' : 'You’ve been found out';
    $('#end p').textContent = { backshot: me ? 'A mole walked up behind you and took the shot.' : 'The hunter never saw it coming.', time: me ? 'Time ran out with moles still in the building.' : 'There were still moles in the building when time ran out.', assassin: me ? 'A mole crept up and took you down.' : 'He never heard a thing.', zone: me ? 'You stayed outside the area too long.' : won ? 'The hunter stayed outside the area too long.' : 'You stayed outside the area too long.', mistakes: me ? 'You hurt too many innocent colleagues.' : 'The hunter blamed too many innocent colleagues.', all: me ? 'The office is clean. Good work.' : 'The hunter cleared the office.', jail: 'You ended up in the cell, and nobody came.', left: o.winner === 'hunter' ? 'The last mole left the match.' : 'The hunter left the match.', shot: 'The hunter picked you out of the crowd.' }[o.why] || '';
  }
}
