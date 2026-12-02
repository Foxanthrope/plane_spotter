// A fake BUSY Bar for the tests: device, input, fetch, timers, clock and storage, all under the test's control.
// @ts-nocheck
import { generateXpm2 } from "./xpm2.js";
import { boot } from "./app.gen.ts";

const W: Record<string, string> = {
  tiny: "32464552334424254444444444224444444444444445465545444566465353443444443342242644443444464444245",
  small: "22464552334423234344444444234444555555555245465555554546444333444444443442342644443434464444245",
  bold: "54489982444734467777777777235757:777766775676:877777778;777464755666666665565866665666787665456",
  large: "63498:92446634467577777777235656:877877884777:887877888:8873636666666656644648666656566:6664248",
};
const H: Record<string, number> = { tiny: 6, small: 9, bold: 11, large: 13 };
export const px = (s: string, font: string) => [...s].reduce((a, ch) => a + (W[font].charCodeAt(ch.charCodeAt(0) - 32) - 48), 0);

const realImmediate = (globalThis as any).setImmediate as (f: () => void) => void;
export const settle = async (n = 30) => {
  for (let i = 0; i < n; i++) await new Promise<void>((r) => realImmediate(r));
};

type Timer = { id: number; due: number; fn: () => void; every: number };
export type Reply = { status?: number; text?: string } | "reject" | "hang" | ((url: string) => any);

export class FakeBar {
  now: number;
  timers: Timer[] = [];
  nextId = 1;
  screen: Record<string, any> = {};
  draws = 0;
  clears = 0;
  sounds: string[] = [];
  errors: string[] = [];
  logs: string[] = [];
  urls: string[] = [];
  handler: ((e: any) => void) | null = null;
  unbound = false;
  settings: Record<string, unknown> = {};
  settingsFail = false;
  store: Record<string, string> = {};
  storeFail = false;
  offset = "+01:00";
  reply: Reply = { status: 200, text: '{"now":1,"aircraft":[]}' };
  drawFail: "" | "throw" | "reject" = "";
  audioFail: "" | "throw" | "reject" | "hang" = "";
  problems: string[] = [];
  app: any;
  maxEls = 0;

  constructor(start = Date.UTC(2026, 11, 2, 10, 0, 0)) {
    this.now = start;
  }

  env() {
    const bar = this;
    const FakeDate = class extends Date {
      constructor(...a: any[]) {
        if (a.length) super(...(a as [])); else super(bar.now);
      }
      static now() {
        return bar.now;
      }
    };
    const device = {
      DisplayDraw: async (req: any) => {
        if (bar.drawFail === "throw") throw new Error("draw failed");
        await settle(1);
        if (bar.drawFail === "reject") throw new Error("draw rejected");
        bar.draws++;
        for (const e of req.elements) bar.check(e), (bar.screen[e.id] = e);
        bar.maxEls = Math.max(bar.maxEls, Object.keys(bar.screen).length);
      },
      DisplayClear: async (req: any) => {
        bar.clears++;
        if (!req.element_ids) bar.screen = {};
        else for (const id of req.element_ids) delete bar.screen[id];
      },
      AudioPlay: (req: any) => {
        if (bar.audioFail === "throw") throw new Error("audio throw");
        bar.sounds.push(req.path);
        if (bar.audioFail === "reject") return Promise.reject(new Error("audio reject"));
        if (bar.audioFail === "hang") return new Promise(() => undefined);
        return Promise.resolve({});
      },
      AudioStop: () => Promise.resolve({}),
      TimeGet: async () => ({ timestamp: `2026-12-02T11:00:00${bar.offset}` }),
      AppsSettingsGet: async () => {
        if (bar.settingsFail) throw new Error("settings down");
        return { values: { ...bar.settings } };
      },
    };
    return {
      device,
      listen: (type: string, h: any) => {
        if (type !== "input") throw new TypeError("bad type");
        if (bar.handler) throw new TypeError("already");
        bar.handler = h;
        return () => {
          bar.handler = null;
          bar.unbound = true;
        };
      },
      fetch: (url: string) => {
        bar.urls.push(url);
        let r: any = bar.reply;
        if (typeof r === "function") r = r(url);
        if (r === "reject") return Promise.reject(new TypeError("network down"));
        if (r === "hang") return new Promise(() => undefined);
        const status = r.status ?? 200;
        return Promise.resolve({ status, ok: status >= 200 && status < 300, text: async () => r.text ?? "" });
      },
      generateXpm2,
      localStorage: {
        getItem: (k: string) => {
          if (bar.storeFail) throw new Error("storage");
          return k in bar.store ? bar.store[k] : null;
        },
        setItem: (k: string, v: string) => {
          if (bar.storeFail) throw new Error("storage");
          bar.store[k] = String(v);
        },
      },
      setTimeout: (fn: () => void, ms = 0) => bar.add(fn, ms, 0),
      setInterval: (fn: () => void, ms = 0) => bar.add(fn, ms, Math.max(1, ms)),
      clearTimeout: (id: number) => bar.remove(id),
      clearInterval: (id: number) => bar.remove(id),
      Date: FakeDate,
      console: { log: (...a: any[]) => bar.logs.push(a.join(" ")), error: (...a: any[]) => bar.errors.push(a.join(" ")) },
    };
  }

  add(fn: () => void, ms: number, every: number) {
    const id = this.nextId++;
    this.timers.push({ id, due: this.now + Math.max(0, Number(ms) || 0), fn, every });
    return id;
  }
  remove(id: number) {
    this.timers = this.timers.filter((t) => t.id !== id);
  }

  async start() {
    this.app = boot(this.env());
    await settle();
    await this.advance(10);
    return this;
  }

  /** Time passes: timers fire in order, promises settle after each. */
  async advance(ms: number) {
    const end = this.now + ms;
    for (let guard = 0; guard < 200000; guard++) {
      this.timers.sort((a, b) => a.due - b.due || a.id - b.id);
      const t = this.timers[0];
      if (!t || t.due > end) break;
      this.now = Math.max(this.now, t.due);
      if (t.every) t.due += t.every;
      else this.remove(t.id);
      try {
        t.fn();
      } catch (e) {
        this.problems.push(`timer threw: ${(e as Error).message}`);
      }
      await settle(6);
    }
    this.now = end;
    await settle();
  }
  /** The clock jumps (the bar sets its time): timers keep what they had left, nothing is caught up. */
  jump(ms: number) {
    this.now += ms;
    for (const t of this.timers) t.due += ms;
  }

  async press(key: string, action = "short") {
    if (this.handler) this.handler({ key, action });
    await settle();
  }
  async wheel(delta: number, gap = 400) {
    if (this.handler) this.handler({ key: "encoder", action: delta > 0 ? "clockwise" : "counterclockwise", delta });
    await this.advance(gap);
  }
  raw(e: any) {
    if (this.handler) this.handler(e);
  }

  /** Every element drawn must fit its display, in ASCII, with whole numbers. */
  check(e: any) {
    const front = e.display === "front";
    const Wd = front ? 72 : 148, Hd = front ? 16 : 80;
    const bad = (m: string) => this.problems.push(`${e.id}: ${m} ${JSON.stringify(e).slice(0, 160)}`);
    for (const k of ["x", "y", "width", "height"]) if (k in e && (!Number.isInteger(e[k]))) bad(`${k} not an integer`);
    if (e.display !== "front" && e.display !== "back") bad("no display");
    if (e.type === "text") {
      if (!/^[\x20-\x7e]+$/.test(e.text)) bad("not ASCII");
      if (!W[e.font]) bad("unknown font");
      if (e.width || e.scroll_rate) bad("scrolls");
      const w = px(e.text, e.font);
      if (e.x < 0 || e.x + w > Wd) bad(`too wide (${e.x}+${w} > ${Wd})`);
      if (e.y < 0 || e.y + H[e.font] > Hd) bad(`too low (${e.y}+${H[e.font]} > ${Hd})`);
    } else if (e.type === "rectangle") {
      if (e.width < 1 || e.height < 1) bad("empty rectangle");
      if (e.x + e.width <= 0 || e.y + e.height <= 0 || e.x >= Wd || e.y >= Hd) {
        // fully off screen is allowed only for the plane crossing the front
        if (e.id !== "f_tr") bad("off screen");
      }
    } else if (e.type === "xpmbitmap") {
      const lines = String(e.data).split("\n");
      if (lines[0] !== "! XPM2") bad("not XPM2");
      const [w, h] = lines[1].split(" ").map(Number);
      if (e.id !== "f_pl" && (e.x < 0 || e.y < 0 || e.x + w > Wd || e.y + h > Hd)) bad(`bitmap out (${e.x},${e.y} ${w}x${h})`);
    } else bad("unknown type");
  }

  /** The texts on a display, top to bottom. */
  texts(display: "front" | "back") {
    return Object.values(this.screen)
      .filter((e: any) => e.display === display && e.type === "text")
      .sort((a: any, b: any) => a.y - b.y || a.x - b.x)
      .map((e: any) => e.text);
  }
}

/** A server answer in adsb.fi's shape. */
export function answer(planes: any[], key = "aircraft") {
  return JSON.stringify({ now: 1796146240, [key]: planes, resultCount: planes.length, ptime: 3 });
}
/** A plane at `dNm` from (lat0, lon0), in the direction `dirDeg`. */
export function plane(o: any, lat0 = 48.8566, lon0 = 2.3522) {
  const d = o.d ?? 3, dir = o.dir ?? 90;
  const lat = lat0 + (d * Math.cos((dir * Math.PI) / 180)) / 60;
  const lon = lon0 + (d * Math.sin((dir * Math.PI) / 180)) / 60 / Math.cos((lat0 * Math.PI) / 180);
  return {
    hex: o.hex ?? "39c4a2", type: "adsb_icao", flight: (o.call ?? "AFR706") + "  ", r: o.r ?? "F-HTYA", t: o.t ?? "A359",
    alt_baro: o.alt ?? 3600, alt_geom: 3700, gs: o.gs ?? 210, track: o.trk ?? 270, baro_rate: o.rate ?? -704,
    category: o.cat ?? "A5", lat, lon, nic: 8, mlat: [], tisb: [], nav_modes: ["autopilot", "tcas"], seen_pos: 0.2, seen: 0.1,
    dst: d, dir, ...(o.extra || {}),
  };
}
