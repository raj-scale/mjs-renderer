// Narration is the script the instructor speaks, in their own voice. It is never an instruction to the instructor ("Ask the learners...",
// "Pause here", "Give the hint"). `directionsIn` finds sentences that read like one, so `dp validate` can say so.

const SENTENCE_START = /^(pause|wait|click|press|advance|reveal|slow down|take a (moment|breath|beat)|be honest|make sure|emphasi[sz]e|stress|mention|point out|remind (them|the|your)|ask (the|your|them)|tell (the|your|them)|invite (the|your|them)|encourage (the|your|them)|give (the|them|your) |allow (the|them|your) |let (the|them) (learners?|students?|audience|class|group|room|participants?) )\b/i;
const ANYWHERE = /\b(the|your) (instructor|presenter|teacher|facilitator)\b|\b(ask|tell|remind|invite|encourage) (the|your) (learners|students|audience|class|group|room|participants)\b|\bgive (them|the learners|the students) (a moment|some time|time)\b|\[[^\]]{3,}\]|\((pause|beat|wait|click)[^)]*\)/i;

/** Sentences of `text` that read as an instruction to the instructor rather than words to speak (at most five, shortened). */
export function directionsIn(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const s = raw.trim();
    if (!s) continue;
    if (SENTENCE_START.test(s) || ANYWHERE.test(s)) out.push(s.length > 70 ? `${s.slice(0, 67)}...` : s);
    if (out.length === 5) break;
  }
  return out;
}
