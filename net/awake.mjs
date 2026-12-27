// Free hosting puts a server to sleep after 15 quiet minutes. Only visits from outside count, printing does not,
// so the game visits its own public address every 10 minutes and prints one line each time.
export const EVERY = 10 * 60e3;
export function stayAwake(url, hub, { every = EVERY, get = fetch, log = console.log } = {}) {
  let ok; try { ok = ['http:', 'https:'].includes(new URL(url).protocol); } catch {} if (!ok) return () => {}; const from = Date.now();
  const visit = async () => {
    let how; try { const r = await get(new URL('/awake', url), { cache: 'no-store', signal: AbortSignal.timeout(20000) }); await r.text(); how = r.ok ? 'Awake' : `Wake-up visit answered ${r.status}`; } catch (e) { how = `Wake-up visit failed (${e.name}), trying again later`; }
    const rooms = [...hub.rooms.values()]; log(`${new Date().toISOString()}  ${how}. Up ${Math.round((Date.now() - from) / 60e3)} min, ${rooms.length} rooms, ${rooms.reduce((n, r) => n + r.players.filter(p => p.on).length, 0)} players`);
  };
  const t = setInterval(visit, every); t.unref?.(); return () => clearInterval(t);
}
