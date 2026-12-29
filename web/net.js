// Playing together, browser to browser. There is no server: two people swap an invitation and an answer by hand, and
// everything after that goes straight between them. The host passes messages on when there are three or four.
//
// What is shared: where everyone is and what they are holding, creatures and what happens to them, what gets built and
// taken down, what is harvested, the time, the weather, the mower, gifts and chat. Quests stay each player's own.
//
// There are two channels. `huge` always arrives, in order. `fast` carries snapshots of creatures, and may lose some.
const PEERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }, LIMIT = 3, VERSION = 2;
const pack = async (o) => btoa(String.fromCharCode(...new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())));
const unpack = async (s) => { try { return JSON.parse(await new Response(new Blob([Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); } catch { throw new Error('That does not look like an invitation. Copy all of it.'); } };
const same = (o) => { if (o.v !== VERSION) throw new Error('You two have different versions of the game. Both reload the page, then try again.'); return o; };
const gathered = (pc) => new Promise((yes) => { if (pc.iceGatheringState === 'complete') return yes(); const t = setTimeout(yes, 4000); pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); yes(); } }; });
const num = (v, lo = -1e5, hi = 1e5) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

/** `on` hears: guest(id, floats, name), line(text), say(text), gift(item, n), join(id), gone(id), clock(hour, rain),
 *  role(number, or -1 when alone again), lines(id, text), packet(id, numbers) */
export function createNet(on) {
  const N = { role: null, me: 0, name: 'Friend' }, links = new Map(); let wait = null;
  const send = (m, but) => { const s = JSON.stringify(m); for (const [id, l] of links) if (id !== but && l.ch.readyState === 'open' && l.ch.bufferedAmount < 262144) l.ch.send(s); };
  const quick = (buf, only, but) => { for (const [id, l] of links) if (id !== but && (only === null || only === id) && l.fast?.readyState === 'open' && l.fast.bufferedAmount < 65536) l.fast.send(buf); };
  function rush(from, raw) {
    if (!(raw instanceof ArrayBuffer) || raw.byteLength % 2 || raw.byteLength > 8000 || raw.byteLength < 28) return; const d = new Int16Array(raw);
    if (N.role === 'host') { d[0] = from; quick(raw, null, from); } on.packet(num(d[0], 0, 8), d);
  }
  function hear(from, raw) {
    if (typeof raw !== 'string' || raw.length > 65536) return; let m; try { m = JSON.parse(raw); } catch { return; }
    // Visitors are only ever who the host says they are; the host passes everything else along.
    if (N.role === 'host') { m.from = from; if (m.k !== 'gift' || m.to !== 0) send(m, from); } const who = num(m.from ?? 0, 0, 9);
    if (m.k === 'at' && Array.isArray(m.d) && m.d.length === 12) on.guest(who, m.d.map((v) => num(v)), String(m.n ?? '').slice(0, 20));
    else if (m.k === 'line' && /^[bxr]\|[\w|.-]{1,120}$/.test(m.t)) on.line(m.t);
    else if (m.k === 'world' && typeof m.t === 'string') for (const l of m.t.split('\n').slice(0, 4000)) { if (/^[bxr]\|[\w|.-]{1,120}$/.test(l)) on.line(l); }
    else if (m.k === 'say') on.say(`${String(m.n ?? 'Friend').slice(0, 20)}: ${String(m.t).slice(0, 160)}`); else if (m.k === 'gift' && num(m.to) === N.me) on.gift(num(m.i, 0, 999) | 0, num(m.c, 1, 99) | 0, String(m.n ?? 'A friend').slice(0, 20));
    else if (m.k === 'clock' && N.role === 'guest') on.clock(num(m.h, 0, 24), num(m.r, 0, 1)); else if (m.k === 'you' && N.role === 'guest') { N.me = num(m.id, 1, 8); on.role(N.me); } else if (m.k === 'do' && typeof m.t === 'string') on.lines(who, m.t); else if (m.k === 'gone') { on.gone(num(m.id, 0, 9)); }
  }
  const race = (id, f) => { f.binaryType = 'arraybuffer'; f.onmessage = (e) => rush(id, e.data); return f; };
  function tie(id, pc, ch, fast) { const l = { pc, ch, fast: fast && race(id, fast) }; links.set(id, l); const lost = () => { if (links.get(id) !== l) return; links.delete(id); on.gone(id); if (N.role === 'host') send({ k: 'gone', id }); else { N.role = null; on.role(-1); } }; ch.onmessage = (e) => hear(id, e.data); ch.onopen = () => { if (N.role === 'host') { on.role(0); ch.send(JSON.stringify({ k: 'you', id })); on.join(id); } else on.join(0); }; ch.onclose = lost; pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) lost(); }; }
  Object.assign(N, {
    count: () => [...links.values()].filter((l) => l.ch.readyState === 'open').length, host() { N.role = 'host'; N.me = 0; },
    async invite() { if (links.size >= LIMIT) throw new Error('Four is the most that fit.'); const pc = new RTCPeerConnection(PEERS), ch = pc.createDataChannel('huge', { ordered: true }), fast = pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }); await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); const taken = new Set(links.keys()); let id = 1; while (taken.has(id)) id++; wait = { pc, ch, fast, id }; return pack({ v: VERSION, sdp: pc.localDescription.sdp }); },
    async accept(text) { if (!wait) throw new Error('Make an invitation first.'); const o = same(await unpack(text)); await wait.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }); tie(wait.id, wait.pc, wait.ch, wait.fast); wait = null; },
    async join(text) { const o = same(await unpack(text)), pc = new RTCPeerConnection(PEERS); N.role = 'guest'; let fast = null; pc.ondatachannel = ({ channel: c }) => { if (c.label === 'huge') tie(0, pc, c, fast); else if (c.label === 'fast') { fast = c; const l = links.get(0); if (l) l.fast = race(0, c); } }; await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); return pack({ v: VERSION, sdp: pc.localDescription.sdp }); },
    leave() { const was = N.role, all = [...links]; links.clear(); for (const [id, l] of all) { l.pc.close(); on.gone(id); } N.role = null; N.me = 0; if (was) on.role(-1); }, players: () => [...links.keys()], packet: (id, d) => quick(d.buffer, id), send: (m) => send({ n: N.name, ...m, from: N.me }), to: (id, m) => links.get(id)?.ch.send(JSON.stringify(m)),
  });
  return N;
}
