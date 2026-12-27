import { Sim, cowboy, RULES } from './sim.js';
import { NetSim, Link } from './net.js';
import { HostPort, canHost } from './peer.js';
import { CAST, HUNTERS, TOPS, castById, hunterById, cleanExtras } from './cast.js';
import { CODE, cleanName } from './proto.js';
import { choices } from './actions.js';
import { aim } from './aim.js';
import { Stage, SPOT } from './stage.js';
import { Poster } from './poster.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { clamp, lerp, mat, tr, sc, ry, rx, rz, dist } from './math.js';
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s), view = $('#view');
const store = { get(k, d) { try { return localStorage.getItem('mole.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('mole.' + k, v); } catch {} } };

const pick = { mole: castById(store.get('cast'))?.id || 'steve', hunter: hunterById(store.get('hunter')).id }; let tab = store.get('tab', 'mole') === 'hunter' ? 'hunter' : 'mole', page = 'home';
const lookOf = (kind, id) => kind === 'hunter' ? cowboy(id) : { ...castById(id), top: id === 'steve' ? '#f2c12e' : TOPS[CAST.findIndex(c => c.id === id) % TOPS.length], shirt: '#f4f1ea' }, heroLook = () => lookOf(tab, pick[tab]);
function menuSim() { // your character poses in front of a normal working day
  const s = new Sim({ role: 'none', npcs: 16, hiders: 0, world: menuWorld }); if (!menuWorld) { const w = menuWorld = s.world, front = (x, z) => Math.abs(x - SPOT.x) < 5 && z > 7.4 && z < 12.8; w.cells = w.cells.filter(i => { const p = w.pos(i); return !front(p.x, p.z) || (w.free[i] = 0); }); w.stations = w.stations.filter(t => !front(t.ax, t.az)); return menuSim(); } for (const t of s.world.stations) t.by = null; // nobody walks between you and the camera
   stagers = new Stage(s.chars.slice(0, 5), heroLook()); s.fx = { dance: true }; return s;
}
let menuWorld, stagers, sim = menuSim(), mode = 'menu', role = 'hunter', R;
try { R = new Renderer(view, sim.world); } catch (e) { const p = document.createElement('p'); p.textContent = 'The game could not start. ' + e.message; $('#home').replaceChildren(p); $('#stage').hidden = true; throw e; }
const hud = new Hud(sim.world), snd = new Sound(), keys = new Set(), cam = { yaw: Math.PI, pitch: -.12, eye: [0, 2, 0], at: [0, 1, 0], fov: 1.1, d: 3, kick: 0 };
hud.onTick = () => snd.play('tick'); hud.onBeat = () => snd.play('beat');
let traces = [], bits = [], endAt = 0, steps = {}, tally = {}, want = 0, holster = 0, flee = 0, noon = false, stage = 0, arrows = false, still = 0, turnV = 0, held = 0, stabWant = 0, ghost = null;
const q = $('#quality'); q.value = store.get('quality', 'medium'); if (!q.value) q.value = 'medium'; R.setQuality(q.value); q.onchange = () => { store.set('quality', q.value); R.setQuality(q.value); };

// ---------- flow ----------
const lock = () => { try { const p = view.requestPointerLock(); p?.catch?.(() => {}); } catch {} };
function begin(next, r) {
  poster = null; $('#poster').hidden = true; role = r; sim = next; if (sim.online) sim.player.yaw = Math.PI; R.setWorld(sim.world); mode = 'play'; tally = {}; want = holster = flee = stage = stabWant = 0; noon = false; ghost = null; bits = []; document.body.classList.remove('cine'); traces = []; steps = {}; endAt = 0; keys.clear(); cam.yaw = Math.PI; cam.pitch = -.12; for (const s of ['#menu', '#end', '#pause', '#how', '#settings']) $(s).hidden = true;
  hud.begin(sim); snd.start(); document.activeElement?.blur(); lock(); const n = sim.online ? sim.left : sim.hidersLeft().length, words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
  hud.title(role === 'hunter' ? `${words[n]} mole${n === 1 ? '' : 's'}. ${words[sim.chars.length - 1 - n] ?? sim.chars.length - 1 - n} staff.` : 'Don’t get caught', '');
}
function start(r = 'any') { if (r === 'any') r = Math.random() < .3 ? 'hunter' : 'hider'; begin(new Sim({ role: r, extras: cleanExtras(), cast: pick.mole, hunterCast: pick.hunter }), r); }
function pause() { if (mode !== 'play' || sim.over) return; mode = 'pause'; keys.clear(); if (sim.player) { sim.player.mx = sim.player.mz = 0; } $('#pause h2').textContent = sim.online ? 'The match goes on' : 'Paused'; $('#pause').hidden = false; document.exitPointerLock?.(); $('#resume').focus(); }
function resume() { mode = 'play'; $('#pause').hidden = $('#settings').hidden = true; lock(); document.activeElement?.blur(); }
function menu() { poster = null; $('#poster').hidden = true; mode = 'menu'; sim = menuSim(); R.setWorld(sim.world); bits = []; traces = []; hud.hide(); page = 'home'; document.body.classList.remove('cine'); $('#menu').hidden = false; $('#end').hidden = $('#pause').hidden = true; document.exitPointerLock?.(); screens(); }
$('#quick').onclick = () => go('solo'); $('#friendsbtn').onclick = () => go('friends'); $('#resume').onclick = resume; $('#sound').onclick = () => { $('#sound').textContent = snd.mute() ? 'Sound: on' : 'Sound: off'; };
$('#quit').onclick = () => { if (room) leaveRoom(); menu(); }; $('#tomenu').onclick = () => { if (room) leaveRoom(); menu(); }; $('#again').onclick = () => room ? menu() : start(role); $('#next-round').onclick = () => link.send({ t: 'start' });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) pause(); }); document.addEventListener('visibilitychange', () => document.hidden && pause());
window.addEventListener('blur', () => keys.clear());

// ---------- landing page ----------
// One small step per screen: home, then either "play as" or "friends", then the room
function go(p) { page = p; note(''); screens(); $(p === 'friends' ? (nameBox.value ? '#code' : '#name') : p === 'solo' ? '[data-side]' : '#quick').focus({ preventScroll: true }); }
$$('[data-side]').forEach(b => b.onclick = () => start(b.dataset.side)); $$('[data-back]').forEach(b => b.onclick = () => go('home'));
document.addEventListener('keydown', e => { if (e.code !== 'Escape' || mode !== 'menu') return; const open = $('#how:not([hidden]), #settings:not([hidden])'); if (open) open.hidden = true; else if (!room && page !== 'home') go('home'); });
const FACES = [...CAST.map(c => ['mole', c]), ...HUNTERS.map(c => ['hunter', c])];
const slide = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1; let paradeT = 4, shown = 'home';
function parade(dt) { // the front page runs by itself: everybody drops by, one after the other. It never touches your own choice
  if ((paradeT -= dt) > 0) return; paradeT = 6; const id = stagers.look.id, at = FACES.findIndex(([, c]) => c.id === id), [kind, c] = FACES[(at + 1) % FACES.length]; stagers.show(lookOf(kind, c.id), -slide());
}
function show(t = tab, step = 0) { // the arrows run through everybody, or in a room through your own side; your last mole and your last hunter are both remembered
  const l = room ? FACES.filter(f => f[0] === t) : FACES, i = (l.findIndex(([k, c]) => k === t && c.id === pick[t]) + step + l.length) % l.length, c = l[i][1]; tab = l[i][0]; pick[tab] = c.id; store.set(tab === 'hunter' ? 'hunter' : 'cast', c.id); store.set('tab', tab);
  $('#cname').textContent = c.name; $('#cside').textContent = tab === 'hunter' ? 'Your hunter' : 'Your mole';
  $('#asmole').textContent = castById(pick.mole).name; $('#ashunter').textContent = hunterById(pick.hunter).name;
  if (mode === 'menu') stagers.show(heroLook(), -step * slide()); if (room) link.send({ t: 'me', cast: pick.mole, cast2: pick.hunter });
}
$('#prev').onclick = () => show(tab, -1); $('#next').onclick = () => show(tab, 1);
$$('[data-open]').forEach(b => b.onclick = () => { for (const s of ['#how', '#settings']) $(s).hidden = true; const s = $('#' + b.dataset.open); s.hidden = false; s.querySelector('[data-close]').focus(); }); $$('[data-close]').forEach(b => b.onclick = () => b.closest('.sheet').hidden = true);

// ---------- rooms ----------
let poster = null, link = null, room = null, myId = 0, token = '', tries = 0; const me = () => room?.players.find(p => p.id === myId), note = t => $('#neterr').textContent = t || '';
const nameBox = $('#name'); nameBox.value = store.get('name', ''); nameBox.onchange = () => store.set('name', nameBox.value = cleanName(nameBox.value));
let lan = null, direct = false; const local = ['localhost', '127.0.0.1'].includes(location.hostname); fetch('/where').then(r => r.json()).then(j => { lan = j.lan; direct = !!j.direct; screens(); }).catch(() => {}); const home = () => local && lan ? lan : location.origin;
async function connect(mine) { // opens the line to the server and says what to do with every message
  if (link?.ws) return link; link = new Link(); const on = link.on;
  on.hi = m => { myId = m.id; token = m.token; tries = 0; try { sessionStorage.setItem('mole.seat', JSON.stringify({ code: m.code, token })); } catch {} };
  on.room = m => { room = m; if (mode === 'menu') screens(); }; on.no = m => { if (room && tries) { link.close(); link = null; if (m.later) return lost(); return closed(m.gone ? 'The person who made the room has left.' : m.why); } if (room) $('#waiting').textContent = m.why; else note(m.why); }; on.wait = () => { $('#waiting').textContent = 'A match is running. You join the next one.'; };
  on.poster = m => { // everybody lines up before the match
    if (mode !== 'menu') menu(); mode = 'poster'; poster = new Poster(sim, m); document.activeElement?.blur(); for (const s of ['#menu', '#how', '#settings']) $(s).hidden = true; snd.start();
    const moles = m.crew.length - 1, w = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][moles], mine = m.crew.find(c => c.me); $('#poster').hidden = false;
    $('#yourrole').textContent = m.role === 'hunter' ? 'You are the hunter' : `You are a mole, hiding as ${castById(mine.look.id).name}`; $('#billing').textContent = `Round ${m.round}. One hunter, ${w.toLowerCase()} mole${moles === 1 ? '' : 's'}, nobody leaves early.`;
    $('#tags').replaceChildren(...m.crew.map(c => { const d = document.createElement('div'), a = document.createElement('b'), b = document.createElement('span'); a.textContent = c.n; b.textContent = c.r === 'hunter' ? 'The hunter' : c.look ? castById(c.look.id).name : 'Unknown'; d.className = c.r + (c.me ? ' me' : ''); d.append(a, b); return d; }));
  };
  on.chat = m => { const d = document.createElement('p'), b = document.createElement('b'); b.textContent = m.name; d.append(b, m.text); $('#said').append(d); while ($('#said').children.length > 3) $('#said').firstChild.remove(); };
  on.start = m => { const w = sim.world.size === m.size && sim.world !== menuWorld ? sim.world : undefined; begin(new NetSim(link, m, w), m.role); }; on.s = m => { if (sim.online) sim.receive(m); };
  on.back = () => { if (mode !== 'menu') menu(); $('#waiting').textContent = ''; }; on.gone = lost;
  if (mine && direct && canHost()) try { await link.open(new HostPort()); return link; } catch {} // over the internet your browser runs the room and friends connect straight to it: no lag from a small server
  await link.open(); return link;
}
function lost() { // the line dropped: try to get the same seat back
  if (!room) return; const code = room.code; if (tries++ > 6) return closed('The connection to the host was lost.'); hud.feed('Connection lost. Reconnecting…', 'bad'); $('#waiting').textContent = 'Connection lost. Reconnecting…';
  setTimeout(async () => { try { link = null; await connect(); link.send({ t: 'join', code, token, name: nameBox.value, cast: pick.mole, cast2: pick.hunter }); $('#waiting').textContent = ''; } catch { lost(); } }, 400 * tries);
}
function closed(why) { tries = 0; room = null; if (mode !== 'menu') menu(); page = 'friends'; screens(); note(why); }
addEventListener('beforeunload', e => { if (link?.ws?.hosting && room?.players.length > 1) e.preventDefault(); }); // closing this tab would end the game for everybody
async function enter(msg) { const name = cleanName(nameBox.value); if (!name) { note('Type your name first, so friends know who you are.'); return nameBox.focus(); } store.set('name', name); note(''); try { await connect(msg.t === 'create'); link.send({ ...msg, name, cast: pick.mole, cast2: pick.hunter });  } catch { link = null; note('Could not reach the game server. Is it still running?'); } }
function leaveRoom() { link?.send({ t: 'leave' }); room = null; link?.close(); link = null; $('#said').textContent = ''; try { sessionStorage.removeItem('mole.seat'); } catch {} if (location.hash) history.replaceState(null, '', location.pathname); }
$('#create').onclick = () => enter({ t: 'create' }); $('#leave').onclick = () => { leaveRoom(); go('friends'); };
$('#joinform').onsubmit = e => { e.preventDefault(); const c = $('#code').value.trim(); if (!CODE.test(c)) return note('A room code is six letters or numbers.'); enter({ t: 'join', code: c }); };
$('#go').onclick = () => link.send({ t: 'start' }); $$('#sides button').forEach(b => b.onclick = () => { $('#waiting').textContent = ''; link.send({ t: 'side', side: b.dataset.role }); });
const myName = $('#myname'), rename = () => { const n = cleanName(myName.value); if (n && n !== me()?.name) { link.send({ t: 'name', name: n }); store.set('name', nameBox.value = n); } else myName.value = me()?.name || ''; };
myName.onchange = rename; myName.onkeydown = e => { if (e.key === 'Enter') myName.blur(); }; $('#chat').onsubmit = e => { e.preventDefault(); const t = $('#say').value.trim(); if (t) link.send({ t: 'chat', text: t }); $('#say').value = ''; };
$('#copy').onclick = async () => { const text = `${home()}/#${room.code}`; let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch { const a = document.createElement('textarea'); a.value = text; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); } $('#copy').textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => $('#copy').textContent = 'Copy invite', 1500); };
function screens() {
  const at = room ? 'lobby' : page; for (const p of ['home', 'solo', 'friends', 'lobby']) $('#' + p).hidden = p !== at; $('#stage').hidden = at === 'home';
  if (room) { const t = room.hunter === myId ? 'hunter' : 'mole'; if (t !== tab) show(t); } // your side decides which characters you choose from
  if (at !== shown) { if (at === 'home') paradeT = 3; else if (stagers.look.id !== pick[tab]) stagers.show(heroLook(), -slide()); shown = at; } if (!room) return; const host = !!me()?.host; $('#roomcode').textContent = room.code; $('#where').innerHTML = 'Friends open <b></b>'; $('#where b').textContent = home().replace(/^https?:\/\//, ''); if (link?.ws?.hosting) $('#where').append('. Keep this tab open, the room runs on your computer.');
  if (document.activeElement !== myName) myName.value = me()?.name || ''; myName.disabled = room.playing;
  $('#people').replaceChildren(...room.players.map(p => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = p.name + (p.host ? ' (host)' : '') + (p.on ? '' : ' (reconnecting)'); b.textContent = p.id === room.hunter ? 'Hunter' : ''; li.className = (p.id === myId ? 'me' : '') + (p.on ? '' : ' off'); li.append(a, b); return li; }));
  const boss = room.players.find(p => p.id === room.hunter); for (const b of $$('#sides button')) { const h = b.dataset.role === 'hunter', on = h === (room.hunter === myId); b.setAttribute('aria-pressed', on); b.disabled = room.playing || (h && !!boss && boss.id !== myId); b.lastChild.textContent = !h ? '' : !boss ? 'Free' : boss.id === myId ? 'You' : boss.name; }
  $('#go').hidden = !host; const crew = room.players.filter(p => p.on).length; $('#go').disabled = room.playing || crew < 2; if (!host) $('#waiting').textContent = room.playing ? 'A match is running. You join the next one.' : 'Waiting for the host to start.'; else $('#waiting').textContent = crew < 2 ? 'Send the invite to at least one friend to start.' : boss ? '' : 'No hunter yet. Start now and one of you is drawn.';
}
show();
if (CODE.test(location.hash.slice(1))) { const c = location.hash.slice(1); $('#code').value = c; page = 'friends'; screens(); let seat = {}; try { seat = JSON.parse(sessionStorage.getItem('mole.seat')) || {}; } catch {} if (cleanName(nameBox.value)) enter({ t: 'join', code: c, token: seat.code === c ? seat.token : undefined }); else { note('You’re invited! Type your name, then press Join.'); nameBox.focus(); } }

// ---------- controls ----------
let drag = false;
document.addEventListener('mousemove', e => { if (mode !== 'play' || !(document.pointerLockElement || drag)) return; const s = .0022 * (sim.player.gun ? .75 : 1); still = 0; arrows = false; cam.yaw -= clamp(e.movementX, -200, 200) * s; cam.pitch = clamp(cam.pitch - clamp(e.movementY, -200, 200) * s, -1.1, .75); });
view.addEventListener('mousedown', e => { if (mode !== 'play') return; if (!document.pointerLockElement) { drag = true; lock(); } trigger(); });
document.addEventListener('mouseup', () => drag = false); view.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', e => {
  if (mode === 'pause' && e.code === 'Escape' && !e.repeat) return resume(); if (mode !== 'play') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); keys.add(e.code); if (e.repeat) return;
  if (e.code === 'Escape') pause(); else if (e.code === 'KeyM') hud.feed(snd.mute() ? 'Sound on' : 'Sound off'); else if (KEY[e.code]) press(KEY[e.code]); else if (e.code === 'Enter') trigger();
  if (e.code.startsWith('Arrow')) arrows = true;
});
document.addEventListener('keyup', e => keys.delete(e.code));
function draw(on) { const p = sim.player; if (p.carry || p.state === 'carried' || p.stun > 0 || p.gun === on) return; if (on) { sim.leave(p); snd.play('draw', p.x, p.z); } p.gun = on; }
const KEY = { Space: 'Space', KeyC: 'C', KeyF: 'F', KeyH: 'H' }, actions = () => choices(sim, role, ghost);
function press(key) { const a = actions().list.find(a => a.key === key); if (a ? a.go() === 'stab' : key === 'Space' && role === 'hider') stabWant = .9; }
// One click: draws, fires when ready, and puts the gun away by itself
function trigger() { const p = sim.player; if (sim.over || !sim.alive(p) || p.carry || p.state === 'carried' || p.stab || p.stun > 0 || p.cool > .8) return; draw(true); want = 1; holster = 2.2; }
function gun(dt) {
  const p = sim.player; if (want > 0) { want -= dt; if (sim.canShoot(p)) { want = 0; fire(); } } else if (p.gun && (holster -= dt) <= 0) p.gun = false;
}
function fire() { const { o, d, skip } = aim(sim, cam, arrows); if (sim.shoot(sim.player, o, d, skip)) { cam.kick = .06; if (role === 'hider') { holster = .25; flee = 3; } } } // a mole has one bullet: gun away and run, with nothing slowing you down
function input(dt) {
  const p = sim.player, dead = p.state === 'dead', k = c => keys.has(c) ? 1 : 0, f = Math.sign(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown')), s = k('KeyD') - k('KeyA'), steer = k('ArrowRight') - k('ArrowLeft'), l = Math.hypot(f, s) || 1, S = Math.sin(cam.yaw), C = Math.cos(cam.yaw);
  p.mx = (S * f - C * s) / l; p.mz = (C * f + S * s) / l; p.aimYaw = cam.yaw; if (dead) { ghost ||= { x: p.x, z: p.z }; const w = sim.world; ghost.x = clamp(ghost.x + p.mx * dt * 8, -w.hx + 1, w.hx - 1); ghost.z = clamp(ghost.z + p.mz * dt * 8, -w.hz + 1, w.hz - 1); p.mx = p.mz = 0; } else ghost = null;
  if (stabWant > 0) { stabWant -= dt; if (sim.assassinate(p)) stabWant = 0; } // an early press still counts
  flee = Math.max(0, flee - dt); p.run = role === 'hunter' || flee > 0 || sim.autoRun(p) || !!(k('ShiftLeft') || k('ShiftRight'));
  still += dt; held = steer ? held + dt : 0; turnV += (steer * (p.gun ? 1.3 : 2.5) * (.3 + .7 * clamp(held / .3, 0, 1)) - turnV) * Math.min(1, dt * 9); cam.yaw -= turnV * dt; // left/right arrows turn, so no mouse is needed
  if (arrows && still > 1) cam.pitch = lerp(cam.pitch, -.12, Math.min(1, dt * 3));
  gun(dt);
}

// ---------- what happened this step ----------
function events() {
  const p = sim.player;
  for (const e of sim.events) {
    const mine = p && e.id === p.id;
    if (e.type === 'say') { hud.say(e.id, e.text); if (mode === 'play') { const c = sim.chars[e.id]; snd.play('talk', c.x, c.z); } }
    if ((mode !== 'play' && mode !== 'pause') || !p) continue;
    const cheer = text => { hud.cheer(text); snd.play('ding'); };
    if (e.type === 'swap' && mine) hud.feed(e.seen ? 'The hunter saw you change!' : 'New shirt. Nobody noticed.', e.seen ? 'bad' : 'good'); else if (e.type === 'swap' && sim.online && role === 'hunter') hud.feed('Someone just changed their shirt!', 'good');
    const at = c => { const o = sim.chars[c]; return o || p; };
    if (e.type === 'slip') { snd.play('slip', e.x, e.z); burst(e.x, .3, e.z, 14, ['#ffe27a', '#ffffff'], 2.4); if (mine) hud.feed('Banana. It had to be a banana.', 'bad'); else if (sim.chars[e.id].role === 'hunter') { hud.feed('The hunter slipped on a banana!', 'good'); } }
    if (e.type === 'peel') { snd.play('plop', e.x, e.z); if (mine) hud.feed('Banana peel dropped.'); }
    if (e.type === 'lasso') { snd.play('lasso', e.x, e.z); if (e.to === p.id) hud.feed('LASSO! Get out of reach!', 'bad'); } if (e.type === 'lassomiss' && mine) hud.feed('Missed!', 'bad');
    if (e.type === 'dark') { snd.play('dark'); hud.feed(role === 'hunter' ? 'Lights out! You have a torch.' : 'Lights out! Now’s your chance.', role === 'hunter' ? 'bad' : 'good'); }
    if (e.type === 'buzz' && mine) { hud.feed('Coffee rush! You run faster.', 'good'); snd.play('ding'); } if (e.type === 'dance') { if (e.lead) snd.play('dance', e.x, e.z); }
    if (e.type === 'pick') { snd.play('pick', e.x, e.z); if (role === 'hunter') hud.feed('Somebody is at the cell door!', 'bad'); } if (e.type === 'jailbreak') { snd.play('cell'); burst(e.x, 1, e.z, 40, ['#e3b23c', '#58b8ff', '#e2574c'], 4); hud.feed(mine ? 'You sprang them!' : 'Jailbreak! The cell is empty.', role === 'hunter' ? 'bad' : 'good'); if (mine) cheer('Jailbreak'); }
    if (e.type === 'last') { snd.play('bell'); hud.title(mine ? 'You are the last mole' : e.who ? `Only ${e.who} is left` : 'One mole left', mine ? 'It’s all on you' : role === 'hunter' ? 'Finish it' : ''); }
    if (e.type === 'left' && e.who) hud.feed(`${e.who} left the match.`);
    if (e.type === 'stab') snd.play('stab', e.x, e.z);
    if (e.type === 'assassin' && mine) cheer('Assassinated');
    if (e.type === 'stabfail') { if (mine) flee = 3; if (role === 'hunter') hud.feed('Someone just tried to assassinate you!', 'bad'); else if (mine) hud.feed('He turned around! Run!', 'bad'); }
    if (e.type === 'secret') { if (mine) cheer('Secret stolen'); else hud.feed(`${sim.chars[e.id]?.name || 'A friend'} stole a secret.`, 'good'); }
    if (e.type === 'shrink') { snd.play('alarm'); hud.feed(role === 'hunter' ? 'The area is shrinking. Listen for whistles.' : 'The area is shrinking. You are about to whistle.'); }
    else if (e.type === 'whistle') { snd.play('whistle', e.x, e.z); if (role === 'hunter') hud.whistle(sim, cam, e); else if (mine && sim.alive(p)) hud.feed('You whistled! Move before the hunter comes.', 'bad'); }
    else if (e.type === 'shot') { snd.play('shot', e.x, e.z); const c = sim.chars[e.id], y = c.yaw; traces.push({ a: [c.x + Math.sin(y) * .75 - Math.cos(y) * .16, 1.37, c.z + Math.cos(y) * .75 + Math.sin(y) * .16], b: e.to, t: .13 }); if (e.hit === p.id) hud.hurt(); tally.last = mine ? e.hit : -1; }
    else if (e.type === 'draw') snd.play('draw', e.x, e.z); else if (e.type === 'vest') { hud.feed(role === 'hider' ? 'The vest stopped it. Shoot from behind.' : 'Your vest stopped a bullet!', 'bad'); }
    else if (e.type === 'wrong') { if (role === 'hunter') { snd.play('wrong'); hud.hurt(); hud.feed(e.how === 'shot' ? `That was real staff. −${e.cost} health` : `Just staff. −${e.cost} health`, 'bad'); } else hud.feed(e.how === 'shot' ? 'The hunter shot real staff.' : 'The hunter grabbed the wrong person.'); }
    else if (e.type === 'gotcha') { { const o = at(e.id); burst(o.x, 1.3, o.z, 34, [o.look.top, '#ffffff', '#e3b23c'], 3.6); } if (role === 'hunter') cheer('Mole shot'); hud.feed(mine ? 'You were shot.' : `${e.who || 'A mole'} was shot.`, role === 'hunter' ? 'good' : 'bad'); } else if (e.type === 'grab') { snd.play('thud', e.x, e.z); hud.feed(role === 'hunter' ? `Got ${e.who || 'a mole'}! Take them to the cell.` : mine ? 'You’ve been grabbed!' : `The hunter grabbed ${e.who || 'a mole'}.`, role === 'hunter' ? 'good' : 'bad'); }
    else if (e.type === 'escape') { if (mine) cheer('Broke free'); hud.feed(mine ? 'You broke free. He knows your shirt, so copy someone else’s!' : `${e.who || 'The mole'} broke free.`, role === 'hunter' ? 'bad' : 'good'); } else if (e.type === 'jailed') { snd.play('cell'); if (role === 'hunter') cheer('Mole jailed'); hud.feed(`${mine ? 'You are' : (e.who || 'A mole') + ' is'} in the cell.`, role === 'hunter' ? 'good' : 'bad'); }
    else if (e.type === 'dead') { snd.play('thud', e.x, e.z); if (e.role === 'hunter' && e.cause === 'backshot' && role === 'hider' && tally.last === e.id) cheer('Shot in the back'); if (e.role === 'hider' && e.cause === 'zone' && !mine) hud.feed('A mole was lost outside the area.'); }
    else if (e.type === 'over') { endAt = performance.now() + 2600; if (e.why === 'assassin' || e.why === 'backshot') burst(sim.hunter.x, 1.2, sim.hunter.z, 60, ['#e3b23c', '#d2583a', '#58b8ff', '#ffffff'], 5); const won = e.winner === (role === 'hunter' ? 'hunter' : 'hiders'); tally.win = won ? 1 : 0; document.body.classList.add('cine'); hud.title(won ? 'You win' : 'You lose', sim.over?.reveal?.hero ? `${sim.over.reveal.hero} got the hunter` : ''); snd.play(won ? 'win' : 'lose'); }
  }
  if ((mode === 'play' || mode === 'pause') && p && !sim.over) {
    if (sim.zone.stage > stage) { stage = sim.zone.stage; if (role === 'hider' && sim.alive(p)) { hud.cheer('Still hidden'); snd.play('ding'); } }
    if (sim.online && p.gun === false) p.gunT = 0; if (!noon && stage === sim.radii.length - 1) { noon = true; snd.play('bell'); hud.title('High noon', 'Twenty seconds left'); }
  }
  sim.events.length = 0;
}
const ears = () => ghost || sim.player;
function burst(x, y, z, n, colors, v) { for (let i = 0; i < n && bits.length < 220; i++) { const a = Math.random() * 6.28, k = Math.random(); bits.push({ x, y, z, vx: Math.sin(a) * v * k * .6, vy: v * (.5 + Math.random() * .7), vz: Math.cos(a) * v * k * .6, t: 0, life: 1 + Math.random() * .9, s: .035 + Math.random() * .035, c: hex(colors[i % colors.length]), spin: Math.random() * 9 - 4.5, k: 'chunk' }); } }
function puff(c) { if (bits.length < 200) for (let i = 0; i < 2; i++) bits.push({ x: c.x - Math.sin(c.yaw) * .2, y: .06, z: c.z - Math.cos(c.yaw) * .2, vx: Math.random() * .6 - .3, vy: .5, vz: Math.random() * .6 - .3, t: 0, life: .35, s: .03, c: [.75, .72, .66], spin: 3, k: 'chunk' }); }
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
function footsteps(dt) { for (const c of sim.chars) { const v = c.state === 'free' ? Math.hypot(c.vx, c.vz) : 0; if (v < .6 || c.low || dist(c, ears()) > (c.role === 'hunter' ? 14 : 7)) continue; steps[c.id] = (steps[c.id] || 0) + v * dt; if (steps[c.id] > (v > 3 ? 1.2 : .78)) { steps[c.id] = 0; if (v > 3) puff(c); snd.play(c.role === 'hunter' ? 'spur' : 'step', c.x, c.z); } } }

// ---------- camera ----------
function camera(dt, t) {
  if (mode === 'menu') { const sway = Math.sin(t * .25) * .12, wide = innerWidth > 760, k = clamp(innerWidth / innerHeight, 1, 2.2); cam.eye = [SPOT.x - (wide ? k * .32 : 0) + sway, 1.42, 12.5]; cam.at = [cam.eye[0] - sway * .8, 1.02, 8.9]; cam.fov = .82; cam.f = { x: 1, z: 6 }; return; }
  const real = sim.player, p = ghost ? { ...ghost, state: 'ghost', vx: 0, vz: 0 } : real.state === 'jailed' ? { ...real, x: 0, z: 0 } : real, aim = p.gun ? 1 : 0, e = 1 - Math.exp(-dt * 12); cam.kick *= Math.exp(-dt * 12); cam.fov = lerp(cam.fov, sim.over ? .7 : aim ? .82 : p.run && Math.hypot(p.vx, p.vz) > 3 ? 1.18 : 1.08, e); cam.side = lerp(cam.side ?? .5, p.state === 'dead' ? 0 : .52, e);
  const pit = cam.pitch + cam.kick, F = [Math.sin(cam.yaw) * Math.cos(pit), Math.sin(pit), Math.cos(cam.yaw) * Math.cos(pit)], rX = -Math.cos(cam.yaw), rZ = Math.sin(cam.yaw), free = p.state === 'ghost' || p.state === 'jailed', h = free ? 2 : p.state === 'dead' ? .9 : p.state === 'use' && p.st.sit ? 1.38 : p.low ? 1.3 : 1.62;
  cam.h = lerp(cam.h ?? h, h, e); const W = sim.world, side = free ? 0 : Math.max(0, Math.min(cam.side, W.ray(p.x, 1.6, p.z, rX, 0, rZ, cam.side + .25) - .25)), x = p.x + rX * side, z = p.z + rZ * side, want = aim ? 1.7 : 3, hit = free ? 4.6 : Math.max(.35, W.ray(x, cam.h, z, -F[0], -F[1], -F[2], want + .25) - .25);
  cam.d = hit < cam.d ? hit : lerp(cam.d, hit, 1 - Math.exp(-dt * 6)); const y = clamp(cam.h - F[1] * cam.d, .25, 3.2); cam.eye = [x - F[0] * cam.d, y, z - F[2] * cam.d]; cam.at = [cam.eye[0] + F[0] * 10, y + F[1] * 10, cam.eye[2] + F[2] * 10]; cam.f = { x: p.x + F[0] * 8, z: p.z + F[2] * 8 };
}
const m = mat(); let ropeT = 0;
const fx = dt => add => { if (mode !== 'menu') for (const s of sim.secrets) { const w = .075 + Math.sin(sim.t * 4) * .015; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; tr(m, s.x, 1.95 + Math.sin(sim.t * 2) * .05, s.z); ry(m, sim.t * 2); sc(m, w, w * 1.6, w); add('spark', m, [1, .72, .12]); } const box = (k, x, y, z, a, b, c_, yaw, col, roll = 0) => { m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; tr(m, x, y, z); ry(m, yaw); if (roll) rz(m, roll); sc(m, a, b, c_); add(k, m, col); };
  for (const p of sim.peels || []) box('peel', p.x, .01, p.z, 1.15, 1.15, 1.15, p.x * 9, [1, 1, 1]);
  for (const b of bits) { b.t += dt; b.vy -= 7 * dt; b.x += b.vx * dt; b.y = Math.max(.02, b.y + b.vy * dt); b.z += b.vz * dt; const w = b.s * Math.min(1, (b.life - b.t) * 4); if (w > 0) box(b.k, b.x, b.y, b.z, w, w, w, b.t * b.spin, b.c, b.t * b.spin * 1.3); } bits = bits.filter(b => b.t < b.life);
  for (const c of sim.chars) if (c.slip > 0 || (c.stun > .3 && c.role === 'hunter' && !c.rope)) for (let i = 0; i < 4; i++) { const a = sim.t * 5 + i * 1.57; box('spark', c.x + Math.sin(a) * .32, c.slip > .4 ? .55 : 2.15, c.z + Math.cos(a) * .32, .035, .035, .035, 0, [1, .85, .25]); }
  if (ghost) { const y = 1.45 + Math.sin(sim.t * 2.4) * .1, S = Math.sin(cam.yaw), C = Math.cos(cam.yaw), g = (x, dy, f, a, b, c) => box('spark', ghost.x - C * x - S * f, y + dy, ghost.z + S * x - C * f, a, b, a, cam.yaw, c), W = [.62, .74, .82]; g(0, .06, 0, .2, .22, W); g(0, -.12, 0, .19, .2, W); for (let i = 0; i < 5; i++) g(-.15 + i * .075, -.3 + Math.sin(sim.t * 6 + i * 1.7) * .035, 0, .052, .09, W); for (const x of [-.24, .24]) g(x, -.04 + Math.sin(sim.t * 5 + x * 9) * .05, .03, .06, .06, W); for (const x of [-.07, .07]) g(x, .1, .175, .032, .05, [0, 0, 0]); g(0, -.02, .19, .035, .045, [.02, 0, .03]); }
  const H = sim.hunter, rope = H?.rope; if (rope) { const o = sim.chars[rope.id], a = [H.x + Math.sin(H.yaw) * .4, 1.45, H.z + Math.cos(H.yaw) * .4], k = rope.t ? 1 : clamp((ropeT += dt) / .4, 0, 1), b = [lerp(a[0], o.x, k), lerp(a[1], 1.15, k), lerp(a[2], o.z, k)], n = 10; let q = a; for (let i = 1; i <= n; i++) { const u = i / n, e = [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * (rope.t ? -.05 : .25) + (rope.t ? 0 : Math.sin(u * 14 + sim.t * 20) * .05), lerp(a[2], b[2], u)], d = e.map((v, j) => v - q[j]), l = Math.hypot(...d) || 1; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; tr(m, ...q); ry(m, Math.atan2(d[0], d[2])); rx(m, -Math.asin(clamp(d[1] / l, -1, 1))); sc(m, .03, .03, l * 1.05); add('rope', m, [.85, .66, .38]); q = e; } for (let i = 0; i < 12; i++) { const A = i / 12 * 6.283 + (rope.t ? 0 : sim.t * 12); box('rope', b[0] + Math.sin(A) * .36, b[1] + .05, b[2] + Math.cos(A) * .36, .035, .035, .2, A + 1.57, [.85, .66, .38]); } } else ropeT = 0;
  traces = traces.filter(o => (o.t -= dt) > 0); for (const o of traces) { const d = o.b.map((v, i) => v - o.a[i]), l = Math.hypot(...d) || 1, w = .012 * o.t / .13; m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; tr(m, ...o.a); ry(m, Math.atan2(d[0], d[2])); rx(m, -Math.asin(d[1] / l)); sc(m, w, w, l); add('bolt', m, [1, .85, .5]); if (o.t > .07) { m.fill(0); m[0] = m[5] = m[10] = m[15] = 1; tr(m, ...o.a); sc(m, .09, .09, .09); add('spark', m, [1, .8, .4]); } } };

// ---------- main loop ----------
let prev = performance.now(), acc = 0; const STEP = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame); const raw = now - prev; prev = now; const dt = clamp(raw / 1000, 0, .1), net = !!sim.online; if (mode === 'pause' && !net) return;
  if (mode === 'poster') {
    poster.step(dt, i => snd.play(i ? 'thud' : 'bell')); poster.camera(cam, innerWidth / innerHeight); R.draw(sim, cam, () => {}, dt, cam.f); $('#loading').style.transform = `scaleX(${clamp(poster.t / poster.len, 0, 1)})`;
    poster.cast.forEach((c, i) => { const d = $('#tags').children[i], q = R.project(c.x, 2.12 * (c.look.h || 1) + .1 + (i ? 0 : .2), c.z); d.style.opacity = c.landed ? 1 : 0; if (q) d.style.transform = `translate(${q[0].toFixed(1)}px,${Math.max(innerHeight * .1, q[1]).toFixed(1)}px) translate(-50%,-100%)`; }); return;
  }
  if (mode === 'play' && !sim.over) input(dt);
  const ts = !net && mode === 'play' && sim.over ? .3 : 1; /* slow motion only once the match is over: during play it feels like lag */ if (net) { for (let left = dt; left > 0; left -= 1 / 30) sim.step(Math.min(left, 1 / 30)); } else { acc += dt * ts; while (acc >= STEP) { sim.step(STEP); acc -= STEP; } } events();
  if (mode === 'menu') { const half = Math.tan(.41) * 4.2 * innerWidth / innerHeight + .9, h = stagers.star; if (shown === 'home') parade(dt); stagers.step(dt, cam.eye[0] - half, cam.eye[0] + half); if (h.act === 'stand' && h.danceT <= 0 && Math.random() < dt * .05) { h.danceT = 3.4; } }
  camera(dt, now / 1000); R.draw(sim, cam, fx(dt * ts), dt * ts, cam.f); hud.bubbles(sim, R, cam, dt); if (mode !== 'menu') hud.names(sim, R, cam);
  if (mode === 'play' || (mode === 'pause' && net)) { const at = ears(); snd.l = { x: at.x, z: at.z, yaw: cam.yaw }; const a = actions(); hud.update(sim, cam, dt, { ...a, target: ghost ? null : (o => sim.trace(sim.player, o.o, o.d, o.skip).hit)(aim(sim, cam, arrows)), list: a.list.filter(o => o.label) }, at); $('#hud').classList.toggle('ghost', !!ghost); if (net) { const p = Math.round(link?.rtt || 0); hud.set('pg', p, v => { $('#ping').textContent = v ? v + ' ms' : ''; $('#ping').className = v > 140 ? 'slow' : ''; }); } else hud.set('pg', 0, () => $('#ping').textContent = '');
    if (!sim.over) { footsteps(dt); snd.music(dt, stage / (sim.radii.length - 1)); } if (endAt && now > endAt) { endAt = 0; mode = 'end'; $('#pause').hidden = true; document.exitPointerLock?.(); hud.end(sim, !!tally.win); const boss = net && !!me()?.host; $('#next-round').hidden = !boss; $('#again').className = boss ? 'plain' : ''; $('#again').textContent = net ? 'Back to the lobby' : 'Play again'; setTimeout(() => mode === 'end' && $(boss ? '#next-round' : '#again').focus(), 700); } }
}
requestAnimationFrame(frame);
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.mole = { get sim() { return sim; }, get mode() { return mode; }, cam, R, start, get room() { return room; }, get link() { return link; }, press, actions, show, frame, get stage() { return stagers; }, get poster() { return poster; } }; // for testing
