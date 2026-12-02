// The planes around the bar, between two answers: where each one is now (moved on along its track), which one passes
// overhead, and the day's numbers (planes seen, the biggest, the closest).

import { distOf, type Plane } from "./adsb";
import { sizeScore } from "./tables";

const MNM = 1000;
const MAX_GUESS_S = 90; // a plane is moved on along its track for at most this long after its last position
const ANNOUNCED_MS = 30 * 60000; // a plane is announced once in this time
const MAX_ANNOUNCED = 48;
const MAX_QUEUE = 3;

export type Track = Plane & { at: number; first: number };
export type Pass = { p: Track; at: number };
export type DayStats = {
  day: number;
  seen: number; // planes seen today (about: two planes can share a bit, rarely)
  bits: number[]; // 256 x 32 bits: one per plane seen, by its ICAO address
  bigType: string; // the biggest plane of the day
  bigCall: string;
  bigScore: number;
  bigAt: number; // minutes into the day
  nearCall: string; // the closest pass of the day
  nearType: string;
  nearD: number; // 1/1000 NM
  nearAlt: number;
  nearAt: number;
};

export function newStats(day: number): DayStats {
  const bits: number[] = [];
  for (let i = 0; i < 256; i++) bits.push(0);
  return { day, seen: 0, bits, bigType: "", bigCall: "", bigScore: 0, bigAt: -1, nearCall: "", nearType: "", nearD: -1, nearAlt: -1, nearAt: -1 };
}

export type Sky = {
  tracks: Track[];
  announced: Array<{ hex: string; at: number }>;
  queue: Pass[];
  pass: Pass | null; // the pass on the front now
  stats: DayStats;
};

export function newSky(day: number): Sky {
  return { tracks: [], announced: [], queue: [], pass: null, stats: newStats(day) };
}

/** Where a plane is at `now`: its last position moved on along its track (for at most 90 s). */
export function posAt(t: Track, now: number): { x: number; y: number } {
  if (t.trk < 0 || t.gs <= 0) return { x: t.x, y: t.y };
  const s = Math.max(0, Math.min(MAX_GUESS_S, (now - t.at) / 1000));
  const d = (t.gs * s * MNM) / 3600;
  const a = (t.trk * Math.PI) / 180;
  return { x: Math.round(t.x + Math.sin(a) * d), y: Math.round(t.y + Math.cos(a) * d) };
}

/** A new answer: the planes replace the old ones; a plane seen before keeps when it was first seen. */
export function mergePlanes(sky: Sky, planes: Plane[], now: number): void {
  const old = sky.tracks;
  sky.tracks = planes.map((p) => {
    const was = old.find((t) => t.hex === p.hex);
    return { ...p, at: now, first: was ? was.first : now };
  });
}

/** Drops planes whose last position is too old (no answer for a long time). */
export function forgetOld(sky: Sky, now: number, maxAgeMs: number): void {
  if (sky.tracks.some((t) => now - t.at > maxAgeMs || now < t.at - 60000)) sky.tracks = sky.tracks.filter((t) => now - t.at <= maxAgeMs && now >= t.at - 60000);
}

/** The planes sorted by distance now. */
export function sorted(sky: Sky, now: number): Array<{ t: Track; x: number; y: number; d: number }> {
  return sky.tracks
    .map((t) => {
      const p = posAt(t, now);
      return { t, x: p.x, y: p.y, d: distOf(p) };
    })
    .sort((a, b) => a.d - b.d || (a.t.hex < b.t.hex ? -1 : 1));
}

function hexBit(hex: string): number {
  const v = parseInt(hex.replace(/[^0-9a-f]/g, "").slice(-6) || "0", 16);
  return Number.isFinite(v) ? v % 8192 : 0;
}

/**
 * Every second: counts the planes of the day, and queues a pass when a plane comes closer than `nearNm`.
 * Returns true when a new pass starts on the front.
 */
export function watch(sky: Sky, now: number, day: number, minute: number, nearNm: number, passMs: number): boolean {
  const st = sky.stats;
  if (day !== st.day) sky.stats = newStats(day);
  const s = sky.stats;
  sky.announced = sky.announced.filter((a) => now - a.at < ANNOUNCED_MS && now >= a.at);
  for (const { t, d } of sorted(sky, now)) {
    // the day's numbers
    const b = hexBit(t.hex);
    const word = b >> 5, bit = 1 << (b & 31);
    if (!(s.bits[word] & bit)) {
      s.bits[word] |= bit;
      s.seen++;
    }
    const size = sizeScore(t.type, t.cat);
    if (size > s.bigScore) {
      s.bigScore = size;
      s.bigType = t.type;
      s.bigCall = t.call;
      s.bigAt = minute;
    }
    if (d > nearNm * MNM) continue;
    if (s.nearD < 0 || d < s.nearD) {
      s.nearD = d;
      s.nearCall = t.call || t.reg;
      s.nearType = t.type;
      s.nearAlt = t.alt;
      s.nearAt = minute;
    }
    if (sky.announced.some((a) => a.hex === t.hex)) continue;
    if (sky.queue.length >= MAX_QUEUE) continue; // its turn comes later, if it is still overhead
    sky.announced.push({ hex: t.hex, at: now });
    if (sky.announced.length > MAX_ANNOUNCED) sky.announced.shift();
    sky.queue.push({ p: t, at: 0 });
  }
  // the pass on the front: the next one when it is over
  if (sky.pass && (now - sky.pass.at >= passMs || now < sky.pass.at)) sky.pass = null;
  if (!sky.pass && sky.queue.length) {
    const next = sky.queue.shift() as Pass;
    // the latest data for that plane, if it is still around
    const fresh = sky.tracks.find((t) => t.hex === next.p.hex);
    sky.pass = { p: fresh || next.p, at: now };
    return true;
  }
  return false;
}

/** Shows a plane's pass again (START). */
export function replay(sky: Sky, t: Track, now: number): void {
  sky.queue = [];
  sky.pass = { p: t, at: now };
}

// --- Demo: planes made up, for the screenshots and a bar without internet --------------------------------------------
const DEMO: Array<[string, string, string, string, number, number, number, number, number, string]> = [
  // hex, callsign, type, reg, altitude ft, speed kt, track, period s, closest MNM, category
  ["39c4a2", "AFR706", "A359", "F-HTYA", 3600, 210, 75, 150, 0.4, "A5"],
  ["4ca7f1", "EZY45KX", "A20N", "G-UZHA", 11200, 330, 250, 210, 2.6, "A3"],
  ["896450", "UAE73", "A388", "A6-EUA", 9200, 290, 120, 200, 1.1, "A5"],
  ["3944f2", "TVF31LM", "B38M", "F-GZTA", 6800, 260, 300, 180, 1.4, "A3"],
  ["4d2234", "RYR8QJ", "B738", "9H-QAB", 31000, 450, 20, 300, 6.3, "A3"],
  ["3c6752", "DLH1029", "A321", "D-AISQ", 18500, 380, 200, 240, 7.4, "A3"],
  ["39b415", "SAMU75", "EC45", "F-HSAM", 1200, 120, 160, 330, 3.0, "A7"],
];

/** The demo planes at `now`: each one crosses the area on a straight line, again and again. */
export function demoPlanes(now: number, radiusNm: number): Plane[] {
  const out: Plane[] = [];
  const s = now / 1000;
  for (const [hex, call, type, reg, alt, gs, trk, period, near, cat] of DEMO) {
    const a = (trk * Math.PI) / 180;
    // a point on the line at `near` MNM from the bar (to its right), then along the track
    const span = (gs * period) / 3600; // MNM crossed in one period
    const phase = ((s + hex.charCodeAt(1) * 7) % period) / period - 0.5;
    const along = phase * span;
    const x = (Math.cos(a) * near + Math.sin(a) * along) * MNM;
    const y = (-Math.sin(a) * near + Math.cos(a) * along) * MNM;
    const p: Plane = { hex, call, type, reg, alt, gs, trk, rate: alt < 8000 ? -768 : alt < 20000 ? 1216 : 0, cat, x: Math.round(x), y: Math.round(y) };
    if (distOf(p) <= radiusNm * MNM) out.push(p);
  }
  return out.sort((p, q) => distOf(p) - distOf(q));
}
