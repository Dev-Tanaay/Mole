// What each key would do right now. None of it pops up on screen while you play (the key list in the corner is enough), only why something didn't work.
// Space is the one "do it" key. Order matters: first the knife, then the cell door, and only then everyday things.
import { dist } from './math.js';
const VERB = { board: 'Use the board', coffee: 'Get a drink', print: 'Print something', chat: 'Join the group', arcade: 'Play', dance: 'Dance', dj: 'Take over the music', gym: 'Run on the spot', lift: 'Lift weights', box: 'Spar' };
export const keysFor = (role, fx) => [['Arrows / WASD', 'Move'], ['Space', role === 'hunter' ? (fx.lasso ? 'Grab, lasso' : 'Grab') : fx.secrets ? 'Assassinate, steal, help' : 'Assassinate, help, use'], ['Click / Enter', 'Shoot'], ['H', 'Hide / stand up'], role !== 'hunter' && ['Shift', 'Run'], role !== 'hunter' && ['C', 'Change shirt'], fx.dance && ['F', 'Dance']].filter(Boolean);
export function choices(sim, role, ghost) {
  const p = sim.player, fx = sim.fx, list = [], on = (key, label, go) => list.push({ key, label, go }), space = (label, go) => on('Space', label, go), done = info => ({ list, info });
  if (sim.over) return done('');
  if (p.state === 'jailed') { if (fx.dance) on('F', 'Dance', () => sim.dance(p)); if (!sim.online) space('Give up', () => sim.end('hunter', 'jail')); return done(fx.jailbreak ? 'Hang on. A friend can pick the lock.' : 'You’re locked up'); }
  if (p.state === 'dead') { if (!fx.ghosts || role !== 'hider' || !ghost) return done('You’re out. Fly around and watch.'); if (p.hauntCool > 0) return done(`You’re a ghost. Next prank in ${Math.ceil(p.hauntCool)}`); space('Fake a whistle here', () => sim.haunt(p, ghost.x, ghost.z)); return done(''); }
  if (p.slip > 0) return done('');
  if (fx.dance && p.state === 'free' && !p.carry) on('F', '', () => { p.gun = false; sim.dance(p); });
  let info = sim.t - (p.blocked ?? -9) < .4 ? 'You can’t leave the area' : sim.t - (p.bare ?? -9) < 1.6 ? 'Stand next to a desk or something solid to hide' : '';
  if (p.low) { on('H', 'Stand up', () => sim.hide(p)); } else if (p.state === 'free' && !p.carry) on('H', role === 'hider' && sim.canHide(p) && dist(p, sim.hunter) < 12 ? 'Hide' : '', () => { p.gun = false; if (!sim.hide(p)) p.bare = sim.t; });
  if (role === 'hunter') {
    if (p.carry) return done('');
    if (p.stun <= 0 && sim.grabTarget(p)) space('Grab', () => sim.grab(p)); else if (sim.lassoTarget(p)) space('Lasso', () => { sim.lasso(p); p.gun = false; });
    return done(info);
  }
  if (p.state === 'carried') return done('');
  if (p.stab || p.pickT > 0) return done('');
  const h = sim.hunter, d = dist(p, h), o = sim.swapTarget(p); if (o) on('C', 'Copy shirt', () => sim.swapShirt(p, o));
  if (sim.stabTarget(p)) { space('Assassinate', () => sim.assassinate(p)); return done(info); }
  if (p.state === 'use' && sim.stabTarget({ ...p, state: 'free' })) { space('Assassinate', () => { sim.leave(p); return 'stab'; }); return done(info); } // up from the chair and at him
  if (p.state === 'use') { if (!p.leaving) { if (sim.secrets.includes(p.st)) ; else if (p.st.type === 'chat') space('Talk', () => sim.talk(p)); else space('Leave', () => sim.leave(p)); } return done(info); }
  if (sim.canPick(p)) { space('Free your friends', () => { p.gun = false; sim.pickLock(p); }); return done(info); }
  // Close to the hunter Space is only for the knife: it must never sit you down, whether you creep up on him or he is looking straight at you
  if (sim.alive(h) && (d < 4 || d < 5 && sim.atBack(p, h))) return done(info);
  if (p.low) return done(info); // hiding: Space must not sit you down in plain sight
  const s = sim.nearStation(p);
  if (s) space(sim.secrets.includes(s) ? 'Steal the secret' : s.sit ? 'Sit down' : VERB[s.type] || 'Look busy', () => { p.gun = false; sim.use(p, s); });
  else if (sim.chars.some(c => c !== p && sim.alive(c) && c.role !== 'hunter' && dist(c, p) < 2.6)) space('Talk', () => sim.talk(p));
  return done(info);
}
