// Reads the answer of adsb.fi or adsb.lol without JSON.parse: a 25 KB answer near a big airport would make thousands of
// objects, more than the bar's heap can take. This walks the text once and keeps a few fields of the closest planes.

/** A plane in the air near the bar. Distances in 1/1000 nautical mile (integers), east and north of the bar. */
export type Plane = {
  hex: string;
  call: string; // callsign, "" if none
  type: string; // ICAO type code, "" if unknown
  reg: string;
  alt: number; // feet, -1 if unknown
  gs: number; // ground speed, knots, -1 if unknown
  trk: number; // track, degrees 0-359, -1 if unknown
  rate: number; // climb (+) or descent (-), feet per minute
  cat: string; // emitter category, e.g. "A5"
  x: number;
  y: number;
};

export type Scan = { ok: boolean; planes: Plane[]; total: number; ground: number };

const NM = 1000;

/** Distance from the bar, in 1/1000 NM. */
export const distOf = (p: { x: number; y: number }) => Math.round(Math.sqrt(p.x * p.x + p.y * p.y));

function isSpace(c: number): boolean {
  return c === 32 || c === 10 || c === 13 || c === 9;
}

/**
 * The airborne planes of an answer, the closest first, at most `max`, within `radiusNm`. `ok` is false when the text is
 * not such an answer. Never throws, never loops forever: every step moves on.
 */
export function scanAircraft(text: string, lat0: number, lon0: number, radiusNm: number, max: number): Scan {
  const out: Scan = { ok: false, planes: [], total: 0, ground: 0 };
  if (typeof text !== "string") return out;
  const n = text.length;
  let key = text.indexOf('"ac"');
  if (key < 0) key = text.indexOf('"aircraft"');
  if (key < 0) return out;
  let i = text.indexOf("[", key);
  if (i < 0) return out;
  // only spaces and a colon between the key and its list
  for (let k = text.indexOf(":", key); k >= 0 && k < i; k++) if (!isSpace(text.charCodeAt(k)) && text[k] !== ":") return out;
  out.ok = true;
  i++;
  const limit = radiusNm * NM * 1.1;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const f: Record<string, string> = {};

  // reads a string starting at the quote at i; returns its end (after the closing quote)
  const strEnd = (at: number): number => {
    let k = at + 1;
    while (k < n) {
      const c = text.charCodeAt(k);
      if (c === 92) k += 2; // backslash: skip the next character
      else if (c === 34) return k + 1;
      else k++;
    }
    return n;
  };
  // skips a nested object or list starting at i
  const skipNested = (at: number): number => {
    let depth = 0;
    let k = at;
    while (k < n) {
      const c = text.charCodeAt(k);
      if (c === 34) {
        k = strEnd(k);
        continue;
      }
      if (c === 123 || c === 91) depth++;
      else if (c === 125 || c === 93) {
        depth--;
        if (depth <= 0) return k + 1;
      }
      k++;
    }
    return n;
  };

  while (i < n) {
    const c = text.charCodeAt(i);
    if (isSpace(c) || c === 44) {
      i++;
      continue;
    }
    if (c === 93) break; // end of the list
    if (c !== 123) {
      const e = c === 34 ? strEnd(i) : c === 91 ? skipNested(i) : i + 1;
      i = e > i ? e : i + 1;
      continue;
    }
    // one plane: read its keys and plain values
    for (const k in f) delete f[k];
    i++;
    let closed = false;
    while (i < n) {
      let d = text.charCodeAt(i);
      if (isSpace(d) || d === 44) {
        i++;
        continue;
      }
      if (d === 125) {
        i++;
        closed = true;
        break;
      }
      if (d !== 34) {
        i++; // not a key: move on
        continue;
      }
      const ke = strEnd(i);
      const name = text.slice(i + 1, ke - 1);
      i = ke;
      while (i < n && (isSpace(text.charCodeAt(i)) || text[i] === ":")) i++;
      if (i >= n) break;
      d = text.charCodeAt(i);
      if (d === 34) {
        const ve = strEnd(i);
        if (WANTED[name]) f[name] = text.slice(i + 1, ve - 1);
        i = ve;
      } else if (d === 123 || d === 91) {
        i = skipNested(i);
      } else {
        let e = i;
        while (e < n) {
          const x = text.charCodeAt(e);
          if (x === 44 || x === 125 || x === 93 || isSpace(x)) break;
          e++;
        }
        if (WANTED[name]) f[name] = text.slice(i, e);
        i = e > i ? e : i + 1;
      }
    }
    if (!closed) break;
    out.total++;
    const p = planeOf(f, lat0, lon0, cosLat);
    if (p === "ground") out.ground++;
    else if (p && distOf(p) <= limit) keepClosest(out.planes, p, max);
  }
  return out;
}

const WANTED: Record<string, true> = {
  hex: true, flight: true, t: true, r: true, alt_baro: true, alt_geom: true, gs: true, track: true, true_heading: true,
  baro_rate: true, geom_rate: true, dst: true, dir: true, lat: true, lon: true, category: true, seen_pos: true,
};

function num(s: string | undefined): number {
  if (s === undefined || s === "" || s === "null") return NaN;
  const v = Number(s);
  return Number.isFinite(v) ? v : NaN;
}
const clean = (s: string | undefined, len: number) => (s || "").replace(/[^A-Za-z0-9-]/g, "").toUpperCase().slice(0, len);

function planeOf(f: Record<string, string>, lat0: number, lon0: number, cosLat: number): Plane | "ground" | null {
  if (f.alt_baro === "ground") return "ground";
  const seen = num(f.seen_pos);
  if (seen > 60) return null; // an old position
  let x = NaN, y = NaN;
  const lat = num(f.lat), lon = num(f.lon);
  if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    let dLon = lon - lon0;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    x = dLon * 60 * cosLat * NM;
    y = (lat - lat0) * 60 * NM;
  } else {
    const dst = num(f.dst), dir = num(f.dir);
    if (dst >= 0 && dir >= -360 && dir <= 720) {
      x = dst * Math.sin((dir * Math.PI) / 180) * NM;
      y = dst * Math.cos((dir * Math.PI) / 180) * NM;
    }
  }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  let alt = num(f.alt_baro);
  if (Number.isNaN(alt)) alt = num(f.alt_geom);
  let trk = num(f.track);
  if (Number.isNaN(trk)) trk = num(f.true_heading);
  let rate = num(f.baro_rate);
  if (Number.isNaN(rate)) rate = num(f.geom_rate);
  const gs = num(f.gs);
  const hex = clean(f.hex, 8).toLowerCase();
  if (!hex) return null;
  return {
    hex,
    call: clean(f.flight, 8),
    type: clean(f.t, 4),
    reg: clean(f.r, 10),
    alt: alt >= -2000 && alt < 100000 ? Math.round(alt) : -1,
    gs: gs >= 0 && gs < 2000 ? Math.round(gs) : -1,
    trk: trk >= 0 && trk <= 360 ? Math.round(trk) % 360 : -1,
    rate: Math.abs(rate) < 20000 ? Math.round(rate) : 0,
    cat: clean(f.category, 2),
    x: Math.round(x),
    y: Math.round(y),
  };
}

/** Puts a plane in a list sorted by distance, keeping only the `max` closest. */
function keepClosest(list: Plane[], p: Plane, max: number): void {
  const d = distOf(p);
  let at = list.length;
  while (at > 0 && distOf(list[at - 1]) > d) at--;
  if (at >= max) return;
  list.splice(at, 0, p);
  if (list.length > max) list.pop();
}

// --- The radius to ask: answers kept small ------------------------------------------------------------------------------
/** Bytes an answer should stay under: a 50 KB answer took the heap to 178 of 192 KB on the emulator. */
export const TARGET_BYTES = 16000;
const STEPS = [3, 4, 5, 6, 8, 10, 12, 15, 20, 25];

/**
 * After an answer of `bytes` for a radius of `asked` NM: how busy the sky is (bytes per square NM; up at once, down
 * slowly) and the radius to ask next, a step of STEPS, at most `setting`. It shrinks at once and grows by 2 NM at least,
 * so the radar's scale does not keep changing.
 */
export function nextRadius(setting: number, asked: number, now: number, bytes: number, density: number): { radius: number; density: number } {
  const seen = bytes / Math.max(1, asked * asked);
  const d = density > 0 ? Math.max(seen, density * 0.85) : seen;
  const fit = Math.sqrt(TARGET_BYTES / Math.max(d, 0.01));
  const pick = (f: number) => {
    let r = STEPS[0];
    for (const s of STEPS) if (s <= f && s <= setting) r = s;
    return setting < STEPS[0] ? Math.max(1, setting) : r;
  };
  let radius = now;
  const down = pick(fit);
  if (down < now) radius = down;
  else {
    const up = pick(fit / 1.25); // grows only with room to spare
    if (up >= now + 2) radius = up;
  }
  if (!(radius >= 1 && radius <= 25)) radius = pick(Number.isFinite(fit) ? fit : 0);
  if (!(radius >= 1 && radius <= 25)) radius = STEPS[0];
  return { radius, density: Number.isFinite(d) && d > 0 ? d : 0.01 };
}

/** The radius to ask first, before anything is known about the sky: at most 10 NM. */
export const firstRadius = (setting: number) => Math.min(setting, 10);
