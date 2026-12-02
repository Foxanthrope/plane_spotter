import { device } from "@shared/device";
import { loadValues, type SettingsValues } from "@shared/settings";
import manifest from "./appmeta/manifest.json";
import { LANGS, type Lang } from "./texts";
import { scanAircraft, nextRadius, firstRadius } from "./adsb";
import { newSky, newStats, mergePlanes, forgetOld, sorted, watch, replay, demoPlanes, type DayStats } from "./sky";
import { frontEls, backEls, hhmm, pickIndex, FLY_MS, PASS_MS, type El, type ViewState } from "./view";

/*
 * Plane Spotter: the planes flying over you, live, on the BUSY Bar.
 *
 * - Front: when a plane passes close, it crosses the display the way it really flies, then its airline, type and
 *   height. The rest of the time: the closest plane (an arrow points to it), how many are around, the time.
 * - Back: a radar seen from above, you in the middle; the wheel picks a plane and shows its details. OK: the day's
 *   numbers (planes seen, the biggest, the closest pass). START shows the picked plane's pass again.
 * - Data: adsb.fi's open data (adsb.lol if it does not answer), asked every 20 s; between two answers each plane moves
 *   on along its track. The answers are read without JSON.parse (src/adsb.ts) to keep the memory low.
 */

const APP = manifest.id;
const STORE_KEY = "spotter_day";
const MIN = 60000;
const SETTINGS_MS = 30000;
const TIME_CHECK_MS = 10 * MIN;
const FI_MS = 20000; // adsb.fi asks for at most one request a second: every 20 s is gentle
const LOL_MS = 180000; // adsb.lol allows 500 requests a day: one every 3 minutes at most
const DEMO_MS = 5000;
const RETRY_MS = [20000, 40000, 80000, 160000, 300000];
const TIMEOUT_MS = 15000;
const MAX_PLANES = 12;
const FORGET_MS = 10 * MIN; // planes are dropped this long after the last answer
const SAVE_MS = 5 * MIN;
const MAX_IN_FLIGHT = 4;
const DEBUG = false;

const CITIES: Record<string, [number, number]> = {
  paris: [48.8566, 2.3522], london: [51.5074, -0.1278], amsterdam: [52.3676, 4.9041], frankfurt: [50.1109, 8.6821],
  madrid: [40.4168, -3.7038], barcelona: [41.3874, 2.1686], rome: [41.9028, 12.4964], milan: [45.4642, 9.19],
  berlin: [52.52, 13.405], munich: [48.1351, 11.582], zurich: [47.3769, 8.5417], brussels: [50.8503, 4.3517],
  lyon: [45.764, 4.8357], nice: [43.7102, 7.262], toulouse: [43.6047, 1.4442], geneva: [46.2044, 6.1432],
  vienna: [48.2082, 16.3738], dublin: [53.3498, -6.2603], lisbon: [38.7223, -9.1393], newyork: [40.7128, -74.006],
  losangeles: [34.0522, -118.2437], chicago: [41.8781, -87.6298], toronto: [43.6532, -79.3832], montreal: [45.5019, -73.5674],
  dubai: [25.2048, 55.2708], singapore: [1.3521, 103.8198], tokyo: [35.6762, 139.6503], sydney: [-33.8688, 151.2093],
};

const state = {
  lang: "en" as Lang,
  place: "paris",
  position: "",
  lat: 48.8566,
  lon: 2.3522,
  radius: 10, // NM, as set
  radiusNow: 10, // NM asked: smaller where the sky is busy, so that answers stay small (src/adsb.ts nextRadius)
  density: 0, // bytes of answer per square NM, 0 not known yet
  near: 2, // NM: closer than this is a pass overhead
  metric: false,
  sound: true,
  quiet: "22-7",
  source: "auto" as "auto" | "fi" | "lol",
  demo: false,
  h24: true,
  off: NaN, // the bar's offset from UTC, minutes
};

const view: ViewState = { lang: "en", metric: false, h24: true, radiusNm: 10, mode: "radar", selHex: null, net: "loading", okTime: "", demo: false, source: "adsb.fi", cut: false };

function log(...a: unknown[]): void {
  if (DEBUG) console.log("[spotter]", ...a);
}
function report(e: unknown): void {
  console.error(String((e as { message?: string })?.message ?? e));
}

// --- Time ---------------------------------------------------------------------------------------------------------------
function offsetOf(stamp: unknown): number | null {
  if (typeof stamp !== "string") return null;
  const m = /(Z|([+-])(\d\d):?(\d\d))$/.exec(stamp.trim());
  if (!m) return null;
  return m[1] === "Z" ? 0 : (m[2] === "-" ? -1 : 1) * (Number(m[3]) * 60 + Number(m[4]));
}
function clock(at = Date.now()): { day: number; hour: number; minute: number } {
  const off = isNaN(state.off) ? -new Date().getTimezoneOffset() : state.off;
  const ms = at + off * MIN;
  const day = Math.floor(ms / 86400000);
  const inDay = ms - day * 86400000;
  return { day, hour: Math.floor(inDay / 3600000), minute: Math.floor((inDay % 3600000) / MIN) };
}
function isQuiet(hour: number): boolean {
  const m = /^(\d+)-(\d+)$/.exec(state.quiet);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a <= b ? hour >= a && hour < b : hour >= a || hour < b;
}

// --- Settings -----------------------------------------------------------------------------------------------------------
/** "48.8566, 2.3522", "48,8566; 2,3522" or "48.8566 2.3522" -> [lat, lon]; null if it is not a position. */
function parsePosition(s: string): [number, number] | null {
  const nums = s.match(/-?\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length !== 2) return null;
  const lat = Number(nums[0].replace(",", ".")), lon = Number(nums[1].replace(",", "."));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [lat, lon];
}
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Applies the settings; true when what to ask the server changed (place, radius, source, demo). */
function applySettings(v: SettingsValues | null): boolean {
  if (!v) return false;
  const before = `${state.lat},${state.lon},${state.radius},${state.source},${state.demo}`;
  if (oneOf(v.language, LANGS)) state.lang = v.language;
  if (typeof v.place === "string" && CITIES[v.place]) state.place = v.place;
  if (typeof v.position === "string") state.position = v.position.slice(0, 64);
  const own = parsePosition(state.position);
  const at = own || CITIES[state.place];
  state.lat = at[0];
  state.lon = at[1];
  if (oneOf(v.radius, ["5", "10", "15", "25"] as const)) state.radius = Number(v.radius);
  if (oneOf(v.near, ["1", "2", "3", "5"] as const)) state.near = Number(v.near);
  if (oneOf(v.units, ["aviation", "metric"] as const)) state.metric = v.units === "metric";
  if (typeof v.sound === "boolean") state.sound = v.sound;
  if (oneOf(v.quiet, ["none", "22-7", "21-8", "23-9", "20-8"] as const)) state.quiet = v.quiet;
  if (oneOf(v.source, ["auto", "fi", "lol"] as const)) state.source = v.source;
  if (typeof v.demo === "boolean") state.demo = v.demo;
  if (oneOf(v.clock, ["24", "12"] as const)) state.h24 = v.clock === "24";
  const changed = before !== `${state.lat},${state.lon},${state.radius},${state.source},${state.demo}`;
  if (changed) {
    state.radiusNow = firstRadius(state.radius);
    state.density = 0;
    view.cut = false;
  }
  return changed;
}

// --- The sky ------------------------------------------------------------------------------------------------------------
const sky = newSky(clock().day);

// --- Storage: the day's numbers -----------------------------------------------------------------------------------------
function save(): void {
  if (state.demo) return; // the demo's planes are not counted
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(sky.stats));
  } catch {
    // the day's numbers would start again at the next launch
  }
}
function restore(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORE_KEY);
    if (raw === null) return;
    const d = JSON.parse(raw) as Record<string, unknown>;
    const s = newStats(clock().day);
    const int = (x: unknown, lo: number, hi: number) => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
    const str = (x: unknown) => (typeof x === "string" ? x.replace(/[^A-Za-z0-9-]/g, "").slice(0, 10) : "");
    if (d && d.day === s.day && Array.isArray(d.bits) && d.bits.length === 256 && d.bits.every((b) => int(b, -2147483648, 4294967295))) {
      s.bits = (d.bits as number[]).map((b) => b | 0);
      if (int(d.seen, 0, 8192)) s.seen = d.seen as number;
      if (int(d.bigScore, 0, 1000)) {
        s.bigScore = d.bigScore as number;
        s.bigType = str(d.bigType);
        s.bigCall = str(d.bigCall);
        s.bigAt = int(d.bigAt, -1, 1439) ? (d.bigAt as number) : -1;
      }
      if (int(d.nearD, -1, 100000)) {
        s.nearD = d.nearD as number;
        s.nearCall = str(d.nearCall);
        s.nearType = str(d.nearType);
        s.nearAlt = int(d.nearAlt, -1, 100000) ? (d.nearAlt as number) : -1;
        s.nearAt = int(d.nearAt, -1, 1439) ? (d.nearAt as number) : -1;
      }
    }
    sky.stats = s as DayStats;
    save(); // a damaged or old save is written back clean
  } catch {
    if (raw !== null) save();
  }
}

// --- Sound --------------------------------------------------------------------------------------------------------------
let inFlight = 0;
let lastPlay = -Infinity;
function chime(): void {
  if (!state.sound || stopped || inFlight >= MAX_IN_FLIGHT || isQuiet(clock().hour)) return;
  inFlight++;
  let done = false;
  const free = () => {
    if (!done) {
      done = true;
      inFlight = Math.max(0, inFlight - 1);
    }
  };
  setTimeout(free, 3000); // a request that never answers frees its place
  let call: Promise<unknown>;
  try {
    lastPlay = Date.now();
    call = device.AudioPlay({ application_name: APP, path: "sounds/ding.snd" } as never);
  } catch (e) {
    call = Promise.reject(e);
  }
  Promise.resolve(call).then(() => undefined, report).then(free);
}

// --- Network ------------------------------------------------------------------------------------------------------------
let fetchTimer: ReturnType<typeof setTimeout> | undefined;
let fetching = false;
let fails = 0;
let lolAt = -Infinity;
let gen = 0; // a new place or radius makes answers still on their way useless

function urlOf(src: "fi" | "lol"): string {
  const lat = state.lat.toFixed(4), lon = state.lon.toFixed(4), r = state.radiusNow;
  return src === "fi" ? `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${r}` : `https://api.adsb.lol/v2/point/${lat}/${lon}/${r}`;
}
async function getText(url: string): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_ok, fail) => {
    timer = setTimeout(() => fail(new Error("timeout")), TIMEOUT_MS);
  });
  const read = async () => {
    const res = await fetch(url);
    if (res.status === 429) throw new Error("busy");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  };
  try {
    return await Promise.race([read(), late]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
function schedule(ms: number): void {
  if (stopped) return;
  if (fetchTimer !== undefined) clearTimeout(fetchTimer);
  fetchTimer = setTimeout(() => {
    fetchTimer = undefined;
    void refresh();
  }, ms);
}
function nowText(): string {
  return hhmm(clock(), state.h24);
}

async function refresh(): Promise<void> {
  if (fetching || stopped) return;
  if (state.demo) {
    mergePlanes(sky, demoPlanes(Date.now(), state.radius), Date.now());
    view.net = "ok";
    view.okTime = nowText();
    schedule(DEMO_MS);
    redraw();
    return;
  }
  fetching = true;
  const my = ++gen;
  let next = FI_MS;
  try {
    let text = "";
    let src: "fi" | "lol" = state.source === "lol" ? "lol" : "fi";
    try {
      text = await getText(urlOf(src));
    } catch (e) {
      // adsb.fi did not answer: adsb.lol, sparingly (500 requests a day)
      if (state.source !== "auto" || Date.now() - lolAt < LOL_MS) throw e;
      log("adsb.fi failed, trying adsb.lol", (e as Error)?.message);
      src = "lol";
      lolAt = Date.now();
      text = await getText(urlOf(src));
    }
    if (src === "lol") lolAt = Date.now();
    if (my !== gen || stopped) return;
    const asked = state.radiusNow;
    const scan = scanAircraft(text, state.lat, state.lon, asked, MAX_PLANES);
    const bytes = text.length;
    text = ""; // let the answer go
    if (!scan.ok) throw new Error("bad answer");
    log("answer", src, asked, "NM", bytes, "B, planes", scan.planes.length, "of", scan.total, "ground", scan.ground);
    mergePlanes(sky, scan.planes, Date.now());
    const nr = nextRadius(state.radius, asked, state.radiusNow, bytes, state.density);
    state.density = nr.density;
    state.radiusNow = nr.radius;
    view.cut = state.radiusNow < state.radius; // the sky is busy: a smaller range keeps the answers small
    view.net = "ok";
    view.okTime = nowText();
    view.source = src === "fi" ? "adsb.fi" : "adsb.lol";
    fails = 0;
    next = src === "lol" && state.source === "lol" ? LOL_MS : FI_MS;
  } catch (e) {
    if (my !== gen) return;
    const msg = (e as Error)?.message || String(e);
    view.net = msg === "busy" ? "busy" : /^HTTP|bad answer/.test(msg) ? "error" : "offline";
    fails++;
    next = Math.max(state.source === "lol" ? LOL_MS : 0, RETRY_MS[Math.min(fails, RETRY_MS.length) - 1]);
    log("no answer", msg, "retry in", next);
  } finally {
    if (my === gen) fetching = false;
    if (my === gen && !stopped) {
      schedule(next);
      redraw();
    }
  }
}
/** Starts again from scratch (a new place, radius, source or the demo). */
function restart(): void {
  gen++;
  fetching = false;
  fails = 0;
  sky.tracks = [];
  sky.queue = [];
  sky.pass = null;
  view.selHex = null;
  view.net = "loading";
  view.okTime = "";
  void refresh();
}

// --- Display loop: only what changed, one request at a time --------------------------------------------------------------
const shown: Record<string, El> = {};
function same(a: El, b: El): boolean {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    const x = a[k], y = b[k];
    if (x === y) continue;
    if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => v === y[i])) continue;
    return false;
  }
  return true;
}
let drawing = false;
let again = false;
let stopped = false;
let ready = false;

function syncView(): void {
  view.lang = state.lang;
  view.metric = state.metric;
  view.h24 = state.h24;
  view.radiusNm = state.radiusNow;
  view.demo = state.demo;
}
async function flush(): Promise<void> {
  if (drawing) {
    again = true;
    return;
  }
  drawing = true;
  try {
    do {
      again = false;
      syncView();
      const now = Date.now(), c = clock(now);
      const els = [...frontEls(view, sky, now, c), ...backEls(view, sky, now, c)];
      const ids: Record<string, true> = {};
      const changed: El[] = [];
      for (const e of els) {
        ids[e.id] = true;
        const was = shown[e.id];
        if (!was || !same(was, e)) changed.push(e);
      }
      const gone = Object.keys(shown).filter((id) => !ids[id]);
      for (const e of changed) if (shown[e.id] && shown[e.id].type !== e.type) gone.push(e.id);
      if (gone.length) {
        await device.DisplayClear({ application_name: APP, element_ids: gone } as never);
        for (const id of gone) delete shown[id];
      }
      if (stopped) return;
      if (changed.length) {
        await device.DisplayDraw({ application_name: APP, priority: 50, elements: changed as never });
        for (const e of changed) shown[e.id] = e;
      }
    } while (again && !stopped);
  } catch (e) {
    report(e);
    for (const k in shown) delete shown[k];
  } finally {
    drawing = false;
  }
}
const redraw = () => {
  if (!stopped && ready) void flush();
};

// --- The pass animation: the plane crossing the front is drawn often while it flies -------------------------------------
let animTimer: ReturnType<typeof setInterval> | undefined;
function animate(): void {
  if (animTimer !== undefined || stopped) return;
  animTimer = setInterval(() => {
    const p = sky.pass;
    const k = p ? Date.now() - p.at : -1;
    if (!p || k < 0 || k > FLY_MS + 200) {
      if (animTimer !== undefined) clearInterval(animTimer);
      animTimer = undefined;
    }
    redraw();
  }, 120);
}

// --- Every second -------------------------------------------------------------------------------------------------------
let lastSave = Date.now();
function tick(): void {
  const now = Date.now(), c = clock(now);
  forgetOld(sky, now, FORGET_MS);
  const dayBefore = sky.stats.day;
  if (watch(sky, now, c.day, c.hour * 60 + c.minute, state.near, PASS_MS)) {
    log("pass", sky.pass && sky.pass.p.call);
    chime();
    animate();
  }
  if (sky.stats.day !== dayBefore || Math.abs(now - lastSave) >= SAVE_MS) {
    lastSave = now;
    save();
  }
  // the picked plane has gone: back to the closest
  if (view.selHex && !sky.tracks.some((t) => t.hex === view.selHex)) view.selHex = null;
  redraw();
}

async function checkTime(): Promise<void> {
  try {
    const a = (await device.TimeGet()) as { timestamp?: unknown };
    const off = offsetOf(a && a.timestamp);
    if (off !== null && Math.abs(off) <= 14 * 60) state.off = off;
  } catch (e) {
    report(e);
  }
}
async function readSettings(): Promise<boolean> {
  try {
    return applySettings((await loadValues()) as SettingsValues | null);
  } catch (e) {
    report(e);
    return false;
  }
}

// --- Buttons ------------------------------------------------------------------------------------------------------------
let wheelAt = -Infinity;
let wheelDir = 0;
let wheelPaired = false;
let startAt = -Infinity;

function main(): void {
  restore();
  const intervals: Array<ReturnType<typeof setInterval>> = [];
  let unbind: (() => void) | undefined;
  const quit = () => {
    stopped = true;
    gen++;
    while (intervals.length) clearInterval(intervals.pop() as ReturnType<typeof setInterval>);
    if (fetchTimer !== undefined) clearTimeout(fetchTimer);
    if (animTimer !== undefined) clearInterval(animTimer);
    fetchTimer = animTimer = undefined;
    if (unbind) unbind();
    unbind = undefined;
    save();
    try {
      if (Math.abs(Date.now() - lastPlay) < 1500) device.AudioStop().catch(() => undefined);
      device.DisplayClear({ application_name: APP }).catch(report);
    } catch (e) {
      report(e);
    }
  };
  const onInput = (event: unknown) => {
    if (!ready || stopped) return;
    const ev = (event && typeof event === "object" ? event : {}) as { key?: unknown; action?: unknown; delta?: unknown };
    const key = typeof ev.key === "string" ? ev.key : "";
    if (key !== "encoder" && ev.action !== "short") return;
    const d = typeof ev.delta === "number" && Number.isFinite(ev.delta) && ev.delta !== 0 ? ev.delta : ev.action === "counterclockwise" ? -1 : 1;
    let step = key === "encoder" ? (d > 0 ? 1 : -1) : 0;
    // A mouse wheel on the emulator often turns the knob twice per notch (50 to 270 ms apart): the second step of such
    // a pair is dropped.
    if (step) {
      const now = Date.now(), gap = now - wheelAt;
      if (step === wheelDir && gap >= 0 && gap <= 320 && !wheelPaired) {
        wheelPaired = true;
        wheelAt = now;
        step = 0;
      } else {
        wheelPaired = false;
        wheelAt = now;
        wheelDir = step;
      }
      if (!step) return;
    }
    const now = Date.now();
    if (key === "back") {
      if (sky.pass) {
        sky.pass = null;
        sky.queue = [];
      } else if (view.mode === "stats") view.mode = "radar";
      else if (view.selHex) view.selHex = null;
      else return quit();
    } else if (key === "ok") {
      view.mode = view.mode === "stats" ? "radar" : "stats";
    } else if (key === "start") {
      // shows the picked plane's pass again; a second press within half a second is ignored
      if (now - startAt >= 0 && now - startAt < 500) return;
      startAt = now;
      const list = sorted(sky, now);
      const i = pickIndex(list, view.selHex);
      if (i < 0) return;
      replay(sky, list[i].t, now);
      animate();
    } else if (step) {
      view.mode = "radar";
      const list = sorted(sky, now);
      if (!list.length) return;
      const i = pickIndex(list, view.selHex);
      view.selHex = list[(i + step + list.length) % list.length].t.hex;
    } else return;
    redraw();
  };
  unbind = listen("input", onInput);
  intervals.push(setInterval(() => void checkTime(), TIME_CHECK_MS));
  intervals.push(
    setInterval(
      () =>
        void readSettings().then((changed) => {
          if (stopped) return;
          if (changed) restart();
          redraw();
        }),
      SETTINGS_MS,
    ),
  );
  Promise.all([readSettings(), checkTime()])
    .then(() => {
      if (stopped) return;
      if (sky.stats.day !== clock().day) sky.stats = newStats(clock().day);
      intervals.push(setInterval(tick, 1000));
      ready = true;
      void refresh();
      redraw();
    })
    .catch(report);
}

main();
