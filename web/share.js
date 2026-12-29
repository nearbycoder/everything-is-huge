// Carries creatures between the engines of people playing together. The rules are all in `game/src/share.blood`: this only
// moves what the engine writes, so that a test can join two engines with a piece of string.
const RATE = 1 / 12;

/** Lines the engine may be handed: an address, a verb, and plain fields. */
export const LINE = /^\d\|[a-z]{3,8}(\|[\w .,'’!?:;-]{0,120}){1,14}$/;

/** `post` has: lines(text) to everybody, and packet(player, numbers) to one of them. `players()` lists who is there. */
export function createShare(E, post) {
  let t = 0;
  return {
    tick(dt) { const s = E.text(11); if (s) post.lines(s); if ((t -= dt) > 0) return; t = RATE; for (const id of post.players()) { const p = E.share(id); if (p) post.packet(id, p); } },
    lines(from, text) { for (const l of text.split('\n')) if (LINE.test(l)) E.hear(from, l); },
    packet(from, data) { if (data.length >= 14 && data.length <= 4000) E.heed(from, data); },
  };
}
