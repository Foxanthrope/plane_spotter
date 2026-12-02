// The width of a text in the bar's own fonts, exact: the advance of each ASCII character, from busy-lib's font maps
// (tools/fontw.mjs). A character's width is its code here minus 48. The fonts have no accents: texts are plain ASCII.

const W: Record<string, string> = {
  tiny: "32464552334424254444444444224444444444444445465545444566465353443444443342242644443444464444245",
  small: "22464552334423234344444444234444555555555245465555554546444333444444443442342644443434464444245",
  bold: "54489982444734467777777777235757:777766775676:877777778;777464755666666665565866665666787665456",
  large: "63498:92446634467577777777235656:877877884777:887877888:8873636666666656644648666656566:6664248",
};

/** Pixels a text takes in a bar font (an unknown character counts 6). */
export function textPx(s: string, font: string): number {
  const w = W[font] || W.small;
  let px = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) - 32;
    px += c >= 0 && c < 95 ? w.charCodeAt(c) - 48 : 6;
  }
  return px;
}

/** The first of the texts that fits in `room` pixels, or the last one cut to fit. */
export function fitText(options: string[], font: string, room: number): string {
  for (const s of options) if (s && textPx(s, font) <= room) return s;
  let s = options.length ? options[options.length - 1] || "" : "";
  while (s.length && textPx(s, font) > room) s = s.slice(0, -1);
  return s.trimEnd();
}
