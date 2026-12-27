// A room running in its creator's browser, away from the screen in its own thread, so a hidden tab doesn't slow it down for friends.
import { Rooms, run, INTRO } from './rooms.js';
export function serve(code, out, { intro = INTRO } = {}) { // out(k, text) sends to player k, out(k, null) hangs up
  const hub = new Rooms({ intro }), lines = new Map(), stop = run(hub); hub.code = () => code;
  const hang = k => { const l = lines.get(k); lines.delete(k); l?.close?.(); };
  return { hub, stop, get(k, text) { // text null: player k is gone
    if (text === null) return hang(k); let l = lines.get(k);
    if (!l) { l = {}; lines.set(k, l); hub.connect({ send: t => { if (lines.get(k) === l) out(k, t); }, close: () => { if (lines.get(k) === l) { hang(k); out(k, null); } }, on: (e, f) => { l[e] = f; } }); }
    if (k !== 0 && /"t":"create"/.test(text)) return; l.message(text); // friends join this room, they can't open others
  } };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { let room; onmessage = ({ data: [k, text] }) => { if (k === 'code') { room = serve(text, (k, t) => postMessage([k, t])); postMessage(['ready']); } else room.get(k, text); }; }
