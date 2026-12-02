// What the two displays show, made from the state: no device calls here, so the tests can check every screen.

import { generateXpm2 } from "@busy-app/busy-lib";
import { sorted, type Sky, type Track } from "./sky";
import { airlineOf, isRare, typeName } from "./tables";
import { tr, type Lang } from "./texts";
import { fitText } from "./fonts";

export type El = Record<string, unknown> & { id: string };
export type Net = "loading" | "ok" | "offline" | "busy" | "error";
export type Mode = "radar" | "stats";
export type ViewState = {
  lang: Lang;
  metric: boolean;
  h24: boolean;
  radiusNm: number;
  mode: Mode;
  selHex: string | null; // the plane picked with the wheel; null: the closest
  net: Net;
  okTime: string; // when the last answer came, "14:05"; "" never
  demo: boolean;
  source: string; // "adsb.fi", "adsb.lol"
  cut: boolean; // the radius was made smaller (too many planes)
};
export type Clock = { day: number; hour: number; minute: number };

export const FLY_MS = 2400; // the plane crosses the front
export const PASS_MS = 11000; // then its name, type and height

const WHITE = "#FFFFFFFF";
const DIM = "#9A9A9AFF";
const FAINT = "#4A4A4AFF";
const RED = "#FF453AFF";
const SKY = "#64D2FFFF";
const GOLD = "#FFD60AFF";
const B = "back";

// --- Words and numbers -------------------------------------------------------------------------------------------------
export function hhmm(c: { hour: number; minute: number }, h24: boolean): string {
  const mm = String(c.minute).padStart(2, "0");
  if (h24) return `${String(c.hour).padStart(2, "0")}:${mm}`;
  return `${c.hour % 12 || 12}:${mm}${c.hour < 12 ? "am" : "pm"}`;
}
const minuteText = (m: number, h24: boolean) => (m < 0 ? "" : hhmm({ hour: Math.floor(m / 60) % 24, minute: m % 60 }, h24));

/** Altitude: "3600FT" or "1100M". */
export function altText(ft: number, metric: boolean): string {
  if (ft < 0) return "--";
  if (metric) return `${Math.round((ft * 0.3048) / 50) * 50}M`;
  return `${Math.round(ft / 100) * 100}FT`;
}
/** Distance from 1/1000 NM: "4.2NM", "12NM", "7.8KM". */
export function distText(milli: number, metric: boolean): string {
  const v = metric ? (milli * 1.852) / 1000 : milli / 1000;
  const u = metric ? "KM" : "NM";
  return v < 9.95 ? `${(Math.round(v * 10) / 10).toFixed(1)}${u}` : `${Math.round(v)}${u}`;
}
export function speedText(kt: number, metric: boolean): string {
  if (kt < 0) return "--";
  return metric ? `${Math.round(kt * 1.852)}KM/H` : `${kt}KT`;
}
const COMPASS: Record<Lang, string[]> = {
  en: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
  fr: ["N", "NE", "E", "SE", "S", "SO", "O", "NO"],
  es: ["N", "NE", "E", "SE", "S", "SO", "O", "NO"],
  de: ["N", "NO", "O", "SO", "S", "SW", "W", "NW"],
  it: ["N", "NE", "E", "SE", "S", "SO", "O", "NO"],
};
/** The direction of a point seen from the bar, 0..7 (N, NE, E...). */
export function octant(x: number, y: number): number {
  const deg = (Math.atan2(x, y) * 180) / Math.PI;
  return ((Math.round(deg / 45) % 8) + 8) % 8;
}
const rateMark = (r: number) => (r > 256 ? "^" : r < -256 ? "v" : "=");

/** The name a plane goes by: its callsign, else its registration, else its address. */
export const callOf = (t: Track) => t.call || t.reg || t.hex.toUpperCase();
function typeOf(t: Track, lang: Lang): string {
  if (t.type) return typeName(t.type);
  return t.cat === "A7" ? tr("heli", lang) : "";
}

// --- Elements ----------------------------------------------------------------------------------------------------------
function text(id: string, s: string, font: string, color: string, x: number, y: number, display = "front"): El {
  return { id, type: "text", text: s || " ", font, color, x, y, align: "top_left", display };
}
const rect = (id: string, x: number, y: number, w: number, h: number, color: string, display = "front"): El => ({
  id, type: "rectangle", x, y, width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)), fill: "solid", fill_colors: [color], border_width: 0, display,
});
const img = (id: string, data: string, x: number, y: number, display = "front"): El => ({ id, type: "xpmbitmap", data, x, y, align: "top_left", display });

// Pictures already made: a few at a time (the heap is small), the oldest dropped first.
const PICS_MAX = 9;
const pics: Record<string, string> = {};
const picOrder: string[] = [];
function keepPic(key: string, make: () => string): string {
  let p = pics[key];
  if (p === undefined) {
    while (picOrder.length >= PICS_MAX) delete pics[picOrder.shift() as string];
    p = pics[key] = make();
    picOrder.push(key);
  }
  return p;
}
export const picCount = () => picOrder.length;

// A plane seen from above, nose up; an arrow up; an arrow up and right. Others are these turned.
const PLANE = ["....#....", "....#....", "...###...", ".#######.", "#########", "....#....", "....#....", "...###...", "..#####.."];
const ARROW = ["...#...", "..###..", ".#.#.#.", "...#...", "...#...", "...#...", "...#..."];
const ARROW_D = ["...####", ".....##", "....#.#", "...#..#", "..#....", ".#.....", "#......"];
/** A square grid turned a quarter clockwise, `times` times. */
function turn(grid: string[], times: number): string[] {
  let g = grid;
  for (let k = 0; k < ((times % 4) + 4) % 4; k++) {
    const n = g.length;
    const out: string[] = [];
    for (let r = 0; r < n; r++) {
      let row = "";
      for (let c = 0; c < n; c++) row += g[n - 1 - c][r];
      out.push(row);
    }
    g = out;
  }
  return g;
}
const xpm = (grid: string[], color: string) => generateXpm2({ palette: { "#": color.slice(0, 7), ".": "none" }, grid });
/** The plane facing 0 N, 1 E, 2 S, 3 W. */
const planePic = (q: number, color: string) => keepPic(`p${q}${color}`, () => xpm(turn(PLANE, q), color));
/** An arrow toward an octant (0 N, 1 NE...). */
const arrowPic = (o: number, color: string) => keepPic(`a${o}${color}`, () => xpm(turn(o % 2 ? ARROW_D : ARROW, Math.floor(o / 2)), color));

// The radar: rings, cross and the bar in the middle.
export const RAD_R = 35;
export const RAD_X = 4; // top left of the radar picture
export const RAD_Y = 1;
const RAD_C = RAD_R; // centre inside the picture
function radarPic(): string {
  return keepPic("radar", () => {
    const size = RAD_R * 2 + 1;
    const grid: string[] = [];
    for (let y = 0; y < size; y++) {
      let row = "";
      for (let x = 0; x < size; x++) {
        const dx = x - RAD_C, dy = y - RAD_C;
        const r = Math.sqrt(dx * dx + dy * dy);
        let c = ".";
        if (Math.abs(r - RAD_R) < 0.5) c = "#";
        else if (Math.abs(r - RAD_R / 2) < 0.5 && (x + y) % 2 === 0) c = "#";
        else if (r < RAD_R && (dx === 0 || dy === 0) && (x + y) % 3 === 0) c = "#";
        if ((Math.abs(dx) <= 1 && dy === 0) || (Math.abs(dy) <= 1 && dx === 0)) c = "+";
        row += c;
      }
      grid.push(row);
    }
    return generateXpm2({ palette: { "#": "#6E6E6E", "+": "#FFFFFF", ".": "none" }, grid });
  });
}

// --- The selection ------------------------------------------------------------------------------------------------------
export type Seen = { t: Track; x: number; y: number; d: number };
/** The plane shown in detail: the one picked, or the closest. */
export function pickIndex(list: Seen[], selHex: string | null): number {
  if (!list.length) return -1;
  const i = selHex ? list.findIndex((s) => s.t.hex === selHex) : -1;
  return i >= 0 ? i : 0;
}

// --- Front ---------------------------------------------------------------------------------------------------------------
export function frontEls(v: ViewState, sky: Sky, now: number, c: Clock): El[] {
  const els: El[] = [];
  const t = (k: string) => tr(k, v.lang);
  const pass = sky.pass;
  if (pass && now >= pass.at && now - pass.at < PASS_MS) {
    const p = pass.p;
    const k = now - pass.at;
    const trk = p.trk < 0 ? 90 : p.trk;
    const a = (trk * Math.PI) / 180;
    const sin = Math.sin(a), cos = Math.cos(a);
    const vertical = Math.abs(sin) < 0.38;
    const q = vertical ? (cos > 0 ? 0 : 2) : sin > 0 ? 1 : 3;
    const rare = isRare(p.type); // a giant or an odd one: in gold
    const col = rare ? GOLD : SKY;
    if (k < FLY_MS) {
      // the plane crosses the display the way it flies (north is up), leaving a trail
      const f = k / FLY_MS;
      if (vertical) {
        const y = q === 0 ? Math.round(16 - f * 25) : Math.round(-9 + f * 25);
        els.push(img("f_pl", planePic(q, col), 31, y));
        if (q === 0) els.push(rect("f_tr", 35, Math.max(0, y + 9), 1, Math.max(1, 16 - (y + 9)), FAINT));
        else els.push(rect("f_tr", 35, 0, 1, Math.max(1, y), FAINT));
      } else {
        const x = q === 1 ? Math.round(-9 + f * 81) : Math.round(72 - f * 81);
        const y = 3 - Math.round(cos * (f - 0.5) * 6);
        els.push(img("f_pl", planePic(q, col), x, y));
        if (q === 1) els.push(rect("f_tr", 0, y + 4, Math.max(1, x), 1, FAINT));
        else els.push(rect("f_tr", x + 9, y + 4, Math.max(1, 72 - (x + 9)), 1, FAINT));
      }
      return els;
    }
    // then who it is: the airline (or callsign), the type and the height
    els.push(img("f_pl", planePic(q, col), 1, 3));
    const airline = airlineOf(p.call);
    els.push(text("f_t", fitText([airline, callOf(p)], "small", 60), "small", rare ? GOLD : WHITE, 12, 0));
    const ty = typeOf(p, v.lang);
    const alt = altText(p.alt, v.metric);
    els.push(text("f_s", fitText([`${ty} ${alt}`, `${ty.replace(/ /g, "")} ${alt}`, `${p.type} ${alt}`, alt], "tiny", 60), "tiny", rare ? WHITE : GOLD, 12, 10));
    return els;
  }
  const list = sorted(sky, now);
  const time = hhmm(c, v.h24);
  const bad = v.net === "offline" || v.net === "busy" || v.net === "error";
  if (list.length) {
    const near = list[0];
    els.push(img("f_ic", arrowPic(octant(near.x, near.y), SKY), 1, 4));
    const dist = distText(near.d, v.metric);
    const name = callOf(near.t);
    els.push(text("f_t", fitText([`${name} ${dist}`, name], "small", 61), "small", WHITE, 11, 0));
    const n = list.length;
    const count = `${n} ${t(n === 1 ? "plane" : "planes")}`;
    if (bad) els.push(text("f_s", fitText([`${t(v.net)} ${time}`, t(v.net)], "tiny", 61), "tiny", RED, 11, 10));
    else els.push(text("f_s", fitText([`${count}  ${time}`, `${count} ${time}`, count, `${n}  ${time}`], "tiny", 61), "tiny", DIM, 11, 10));
    return els;
  }
  els.push(img("f_ic", planePic(1, FAINT), 1, 3));
  if (bad) {
    els.push(text("f_t", fitText([t(v.net)], "small", 60), "small", RED, 12, 0));
    els.push(text("f_s", time, "tiny", DIM, 12, 10));
  } else if (v.net === "loading") {
    els.push(text("f_t", fitText([t("searching")], "small", 60), "small", DIM, 12, 0));
    els.push(text("f_s", time, "tiny", DIM, 12, 10));
  } else {
    els.push(text("f_t", fitText([t("no_planes")], "small", 60), "small", WHITE, 12, 0));
    const r = distText(v.radiusNm * 1000, v.metric);
    els.push(text("f_s", fitText([`${t("within")} ${r}  ${time}`, `${t("within")} ${r}`, `${r}  ${time}`], "tiny", 60), "tiny", DIM, 12, 10));
  }
  return els;
}

// --- Back ----------------------------------------------------------------------------------------------------------------
const PX = 82; // the right panel
const ROOM = 148 - PX;

export function backEls(v: ViewState, sky: Sky, now: number, c: Clock): El[] {
  return v.mode === "stats" ? statsEls(v, sky, c) : radarEls(v, sky, now);
}

function statusText(v: ViewState): { s: string; color: string } {
  const t = (k: string) => tr(k, v.lang);
  if (v.demo) return { s: t("demo"), color: DIM };
  if (v.net === "offline" || v.net === "busy" || v.net === "error") return { s: t(v.net), color: WHITE };
  if (v.net === "loading") return { s: t("searching"), color: DIM };
  return { s: v.source, color: FAINT };
}

function radarEls(v: ViewState, sky: Sky, now: number): El[] {
  const els: El[] = [];
  const t = (k: string) => tr(k, v.lang);
  els.push(img("b_rad", radarPic(), RAD_X, RAD_Y, B));
  els.push(text("b_rr", distText(v.radiusNm * 1000, v.metric), "tiny", FAINT, 0, 0, B));
  const list = sorted(sky, now);
  const sel = pickIndex(list, v.selHex);
  const R = v.radiusNm * 1000;
  const cx = RAD_X + RAD_C, cy = RAD_Y + RAD_C;
  let slot = 0;
  // the others first, the picked one on top
  const order = list.map((_, i) => i).filter((i) => i !== sel);
  if (sel >= 0) order.push(sel);
  for (const i of order) {
    const s = list[i];
    if (s.d > R || slot >= 12) continue;
    const big = i === sel;
    const h = big ? 2 : 1;
    // kept inside the display (a plane on the ring's top edge would stick out)
    const px = Math.max(h, Math.min(RAD_X + RAD_R * 2 - h, cx + Math.round((s.x * RAD_R) / R)));
    const py = Math.max(h, Math.min(79 - h, cy - Math.round((s.y * RAD_R) / R)));
    els.push(rect(`b_p${slot}`, px - h, py - h, h * 2 + 1, h * 2 + 1, big ? WHITE : DIM, B));
    if (s.t.trk >= 0) {
      const a = (s.t.trk * Math.PI) / 180;
      const len = big ? 5 : 3;
      const hx = px + Math.round(Math.sin(a) * len), hy = py - Math.round(Math.cos(a) * len);
      if (hx >= 0 && hy >= 0 && hx < PX - 2 && hy < 73) els.push(rect(`b_h${slot}`, hx, hy, 1, 1, big ? WHITE : DIM, B));
    }
    slot++;
  }
  const st = statusText(v);
  if (sel < 0) {
    els.push(text("b_n", fitText([t("no_planes")], "small", ROOM), "small", WHITE, PX, 0, B));
    els.push(text("b_1", fitText([`${t("within")} ${distText(R, v.metric)}`], "tiny", ROOM), "tiny", DIM, PX, 11, B));
    if (v.okTime) els.push(text("b_2", fitText([t("updated")], "tiny", ROOM), "tiny", DIM, PX, 27, B));
    if (v.okTime) els.push(text("b_3", v.okTime, "tiny", DIM, PX, 35, B));
    els.push(text("b_st", fitText([st.s], "tiny", ROOM), "tiny", st.color, PX, 63, B));
  } else {
    const s = list[sel];
    const p = s.t;
    els.push(text("b_n", fitText([callOf(p)], "small", ROOM), "small", WHITE, PX, 0, B));
    els.push(text("b_1", fitText([airlineOf(p.call)], "tiny", ROOM), "tiny", DIM, PX, 11, B));
    els.push(text("b_2", fitText([typeOf(p, v.lang), p.type], "tiny", ROOM), "tiny", WHITE, PX, 19, B));
    els.push(text("b_3", fitText([`${altText(p.alt, v.metric)} ${rateMark(p.rate)}`], "tiny", ROOM), "tiny", WHITE, PX, 29, B));
    els.push(text("b_4", fitText([speedText(p.gs, v.metric)], "tiny", ROOM), "tiny", WHITE, PX, 37, B));
    els.push(text("b_5", fitText([`${distText(s.d, v.metric)} ${COMPASS[v.lang][octant(s.x, s.y)]}`], "tiny", ROOM), "tiny", WHITE, PX, 45, B));
    els.push(text("b_6", fitText([p.call && p.reg ? p.reg : ""], "tiny", ROOM), "tiny", DIM, PX, 53, B));
    const idx = `${sel + 1}/${list.length}`;
    els.push(text("b_st", fitText([`${idx}  ${st.s}`, idx], "tiny", ROOM), "tiny", st.color, PX, 63, B));
  }
  els.push(text("b_hint", fitText([v.cut ? `${t("radius_cut")} ${distText(R, v.metric)}` : t("hint_radar")], "tiny", 148), "tiny", v.cut ? WHITE : FAINT, 0, 74, B));
  return els;
}

function statsEls(v: ViewState, sky: Sky, c: Clock): El[] {
  const els: El[] = [];
  const t = (k: string) => tr(k, v.lang);
  const s = sky.stats;
  els.push(text("b_n", fitText([t("today")], "bold", 110), "bold", WHITE, 2, 0, B));
  els.push(text("b_1", hhmm(c, v.h24), "tiny", DIM, 120, 2, B));
  els.push(text("b_2", fitText([t("seen")], "tiny", 70), "tiny", DIM, 2, 14, B));
  els.push(text("b_3", String(s.seen), "large", WHITE, 2, 21, B));
  els.push(text("b_4", fitText([t("biggest")], "tiny", 72), "tiny", DIM, 76, 14, B));
  if (s.bigScore > 0) {
    els.push(text("b_5", fitText([typeName(s.bigType) || s.bigType || "?", s.bigType], "small", 72), "small", WHITE, 76, 21, B));
    els.push(text("b_6", fitText([`${s.bigCall} ${minuteText(s.bigAt, v.h24)}`, s.bigCall], "tiny", 72), "tiny", DIM, 76, 31, B));
  } else els.push(text("b_5", fitText([t("none_yet")], "tiny", 72), "tiny", FAINT, 76, 22, B));
  els.push(text("b_7", fitText([t("closest")], "tiny", 146), "tiny", DIM, 2, 40, B));
  if (s.nearD >= 0) {
    els.push(text("b_8", fitText([`${s.nearCall} ${typeName(s.nearType)}`.trim(), s.nearCall], "small", 146), "small", WHITE, 2, 47, B));
    const line = `${distText(s.nearD, v.metric)}  ${altText(s.nearAlt, v.metric)}  ${minuteText(s.nearAt, v.h24)}`;
    els.push(text("b_9", fitText([line], "tiny", 146), "tiny", DIM, 2, 57, B));
  } else els.push(text("b_8", fitText([t("none_yet")], "tiny", 146), "tiny", FAINT, 2, 48, B));
  const st = statusText(v);
  els.push(text("b_st", fitText([st.s], "tiny", 146), "tiny", st.color, 2, 66, B));
  els.push(text("b_hint", fitText([t("hint_stats")], "tiny", 148), "tiny", FAINT, 0, 74, B));
  return els;
}
