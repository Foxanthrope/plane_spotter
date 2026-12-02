// Plane Spotter's tests on a fake BUSY Bar: npx tsx tests/run.ts
// @ts-nocheck
import { FakeBar, answer, plane, settle, px } from "./fakebar.ts";

let passed = 0;
const failed: string[] = [];
function ok(cond: unknown, name: string, extra?: unknown) {
  if (cond) passed++;
  else failed.push(`${name}${extra !== undefined ? `  -> ${JSON.stringify(extra).slice(0, 300)}` : ""}`);
}
function clean(bar: FakeBar, name: string) {
  ok(bar.problems.length === 0, `${name}: no drawing problems`, bar.problems.slice(0, 3));
}
const S = 1000, MIN = 60000;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    failed.push(`${name}: threw ${(e as Error).stack}`);
  }
}

// --- 1. Start, an answer, the front and back ---------------------------------------------------------------------------
await test("basic", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ d: 6, dir: 90, call: "EZY45KX", t: "A20N", hex: "4ca7f1", trk: 0, cat: "A3" }), plane({ d: 4, dir: 180 })]) };
  await bar.start();
  ok(bar.urls[0] === "https://opendata.adsb.fi/api/v2/lat/48.8566/lon/2.3522/dist/10", "asks adsb.fi for Paris, 10 NM", bar.urls[0]);
  const f = bar.texts("front");
  ok(f[0] === "AFR706 4.0NM", "front: the closest plane and its distance", f);
  ok(/^2 planes {2}11:00$/.test(f[1]), "front: count and local time (UTC+1)", f);
  const b = bar.texts("back");
  ok(b.includes("AFR706") && b.includes("Air France") && b.includes("A350-900"), "back: callsign, airline, type", b);
  ok(b.includes("3600FT v") && b.includes("210KT") && b.includes("4.0NM S"), "back: height falling, speed, distance south", b);
  ok(b.some((t) => t.startsWith("1/2")), "back: 1/2", b);
  clean(bar, "basic");
});

// --- 2. A plane passes overhead: the animation, the chime, then its name -------------------------------------------------
await test("pass", async () => {
  const bar = new FakeBar();
  // 2.5 NM east, flying west at 360 kt: 0.1 NM/s, overhead (closer than 2 NM) in about 5 s
  bar.reply = { text: answer([plane({ d: 2.5, dir: 90, trk: 270, gs: 360 })]) };
  await bar.start();
  ok(!bar.screen.f_pl, "no pass yet at 2.5 NM");
  await bar.advance(6 * S);
  ok(bar.sounds.length === 1 && bar.sounds[0] === "sounds/ding.snd", "a chime as it passes", bar.sounds);
  ok(bar.screen.f_pl, "the plane crosses the front");
  const x0 = bar.screen.f_pl.x;
  await bar.advance(500);
  ok(bar.screen.f_pl && bar.screen.f_pl.x < x0, "flying west: it moves left", [x0, bar.screen.f_pl?.x]);
  await bar.advance(2500);
  const f = bar.texts("front");
  ok(f[0] === "Air France" && f[1] === "A350-900 3600FT", "then airline, type and height", f);
  await bar.advance(12 * S);
  ok(bar.texts("front")[0].startsWith("AFR706"), "then back to the closest plane", bar.texts("front"));
  ok(bar.sounds.length === 1, "announced once", bar.sounds.length);
  // stats
  await bar.press("ok");
  const b = bar.texts("back");
  ok(b[0] === "Today" && b.includes("1") && b.includes("A350-900"), "stats: 1 plane, the biggest an A350", b);
  ok(b.some((t) => t.startsWith("AFR706 A350-900")), "stats: closest pass", b);
  clean(bar, "pass");
});

// --- 3. Directions of the crossing ---------------------------------------------------------------------------------------
await test("directions", async () => {
  for (const [trk, want] of [[90, "right"], [270, "left"], [0, "up"], [180, "down"], [45, "right"], [200, "down"]] as const) {
    const bar = new FakeBar();
    bar.reply = { text: answer([plane({ d: 0.5, dir: 0, trk, gs: 200 })]) };
    await bar.start();
    await bar.advance(1100);
    const a = bar.screen.f_pl;
    await bar.advance(600);
    const b = bar.screen.f_pl;
    const moved = !a || !b ? "none" : b.x > a.x ? "right" : b.x < a.x ? "left" : b.y < a.y ? "up" : b.y > a.y ? "down" : "still";
    ok(moved === want, `track ${trk}: the plane goes ${want}`, moved);
    clean(bar, `dir ${trk}`);
  }
});

// --- 4. The wheel, the double events of the emulator, BACK ---------------------------------------------------------------
await test("wheel", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([1, 2, 3, 4].map((k) => plane({ d: 3 + k, dir: k * 80, hex: `40000${k}`, call: `BAW${k}0${k}`, t: "A320", cat: "A3" }))) };
  await bar.start();
  ok(bar.screen.b_n?.text === "BAW101", "closest picked first", bar.texts("back"));
  await bar.wheel(1);
  ok(bar.screen.b_n?.text === "BAW202", "one notch: the next plane", bar.screen.b_n?.text);
  // the emulator's double event: two steps 100 ms apart are one notch
  bar.raw({ key: "encoder", action: "clockwise", delta: 1 });
  await bar.advance(100);
  bar.raw({ key: "encoder", action: "clockwise", delta: 1 });
  await bar.advance(500);
  ok(bar.screen.b_n?.text === "BAW303", "a double event moves one plane only", bar.screen.b_n?.text);
  await bar.wheel(-1);
  ok(bar.screen.b_n?.text === "BAW202", "back one", bar.screen.b_n?.text);
  await bar.wheel(-1);
  await bar.wheel(-1);
  ok(bar.screen.b_n?.text === "BAW404", "wraps around", bar.screen.b_n?.text);
  await bar.press("back");
  ok(bar.screen.b_n?.text === "BAW101", "BACK: back to the closest", bar.screen.b_n?.text);
  await bar.press("ok");
  ok(bar.screen.b_n?.text === "Today", "OK: stats");
  await bar.press("back");
  ok(bar.screen.b_n?.text === "BAW101", "BACK: stats -> radar");
  await bar.press("back");
  ok(bar.unbound && Object.keys(bar.screen).length === 0, "BACK again: quits and clears");
  const timersLeft = bar.timers.length;
  await bar.advance(5 * MIN);
  ok(bar.urls.length <= 2 && timersLeft <= 2, "nothing runs after quitting", [bar.urls.length, timersLeft]);
  clean(bar, "wheel");
});

// --- 5. START replays, and is not spammed --------------------------------------------------------------------------------
await test("start", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ d: 7, dir: 10 })]) };
  await bar.start();
  await bar.press("start");
  await bar.advance(100);
  ok(bar.screen.f_pl, "START: the pass is shown again");
  const at = bar.app.sky.pass.at;
  await bar.press("start");
  ok(bar.app.sky.pass.at === at, "a second START within 500 ms is ignored");
  await bar.advance(600);
  await bar.press("start");
  ok(bar.app.sky.pass.at !== at, "a later START restarts it");
  ok(bar.sounds.length === 0, "a replay has no chime");
  await bar.press("back");
  ok(!bar.app.sky.pass, "BACK stops the pass");
  clean(bar, "start");
});

// --- 6. The network: down, busy, errors, rubbish, hanging; backing off; adsb.lol as a spare -------------------------------
await test("network", async () => {
  const bar = new FakeBar();
  bar.reply = "reject";
  await bar.start();
  ok(bar.urls.length === 2 && bar.urls[1].startsWith("https://api.adsb.lol/v2/point/48.8566/2.3522/10"), "adsb.fi down: adsb.lol tried once", bar.urls);
  ok(bar.texts("front")[0] === "Offline", "front: Offline", bar.texts("front"));
  const n = bar.urls.length;
  await bar.advance(25 * S);
  ok(bar.urls.length === n + 1, "retry after 20 s, adsb.fi only (adsb.lol rests 3 min)", bar.urls.slice(n));
  await bar.advance(10 * MIN);
  const calls = bar.urls.length - n;
  ok(calls < 12, "backs off: few calls in 10 minutes", calls);
  ok(bar.urls.filter((u) => u.includes("adsb.lol")).length <= 5, "adsb.lol used sparingly", bar.urls.filter((u) => u.includes("adsb.lol")).length);
  bar.reply = { text: answer([plane({ d: 3 })]) };
  await bar.advance(6 * MIN);
  ok(bar.texts("front")[0].startsWith("AFR706 "), "back online: planes again", bar.texts("front"));
  bar.reply = { status: 429, text: "rate limit exceeded" };
  await bar.advance(25 * S);
  ok(bar.texts("front")[1].startsWith("Server busy"), "429: server busy, the planes stay", bar.texts("front"));
  ok(bar.texts("front")[0].startsWith("AFR706"), "the last plane is kept");
  bar.reply = { status: 200, text: "<html>oops</html>" };
  await bar.advance(2 * MIN);
  ok(bar.texts("front").join(" ").includes("Server error"), "rubbish: server error", bar.texts("front"));
  bar.reply = "hang";
  await bar.advance(15 * MIN);
  ok(bar.texts("front")[0] === "Offline", "an answer that never comes: offline, planes forgotten after 10 min", bar.texts("front"));
  bar.reply = { text: answer([]) };
  await bar.advance(6 * MIN);
  ok(bar.texts("front")[0] === "No planes", "empty sky", bar.texts("front"));
  ok(bar.texts("front")[1].startsWith("within 10NM"), "empty sky: within 10NM", bar.texts("front"));
  clean(bar, "network");
});

// --- 7. Odd answers ------------------------------------------------------------------------------------------------------
await test("odd answers", async () => {
  const odd = [
    "", "{}", "null", "[]", '{"ac":null}', '{"ac":[', '{"ac":[{"hex":"abc"', '{"aircraft":[{}]}', '{"ac":[1,2,"x",[],{}]}',
    answer([plane({ alt: "ground" })]), answer([plane({ extra: { lat: null, lon: null, dst: null } })]), answer([plane({ extra: { seen_pos: 300 } })]),
    answer([plane({ call: "", r: "", t: "", extra: { flight: undefined } })]), answer([plane({ extra: { flight: 'A\\"Bé\\\\', t: "<b>", hex: "~2a" } })]),
    answer([plane({ extra: { lastPosition: { lat: 1, lon: 2, "}": "{" }, nav_modes: ["a]", "}"], gs: "fast", track: 999, alt_baro: 1e9 } })]),
    answer([plane({ d: 30 })]), '{"ac": "nope"}', JSON.stringify({ ac: [plane({})] }).replace(/,/g, " , "),
  ];
  for (const text of odd) {
    const bar = new FakeBar();
    bar.reply = { text };
    await bar.start();
    await bar.advance(30 * S);
    await bar.wheel(1);
    await bar.press("ok");
    await bar.press("start");
    await bar.advance(15 * S);
    clean(bar, `odd ${text.slice(0, 40)}`);
  }
  // a plane without callsign, registration or type still has a name
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ call: "", r: "", t: "", cat: "A7", hex: "3c6752" })]) };
  await bar.start();
  ok(bar.texts("front")[0] === "3C6752 3.0NM", "no name: its address", bar.texts("front"));
  ok(bar.texts("back").includes("Helicopter"), "category A7: Helicopter", bar.texts("back"));
  // a huge answer: the radius gets smaller
  const many = [];
  for (let k = 0; k < 160; k++) many.push(plane({ d: 1 + (k % 9), dir: k * 13, hex: (0x400000 + k).toString(16), call: `RYR${k}` }));
  const bar2 = new FakeBar();
  bar2.settings = { radius: "25" };
  bar2.reply = { text: answer(many) };
  await bar2.start();
  ok(bar2.app.state.radiusNow < 25, "huge answer: smaller radius next time", bar2.app.state.radiusNow);
  ok(bar2.app.sky.tracks.length === 12, "at most 12 planes kept", bar2.app.sky.tracks.length);
  ok(bar2.texts("back").some((t) => t.startsWith("Busy sky: range")), "says the range was reduced", bar2.texts("back"));
  await bar2.advance(25 * S);
  ok(bar2.urls[0].endsWith("/dist/10") && /\/dist\/[3-6]$/.test(bar2.urls[1]), "asks 10 NM first, then a small range", bar2.urls);
  clean(bar2, "huge");
});

// --- 8. Settings: live changes, places, positions, units, languages -------------------------------------------------------
await test("settings", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ d: 3.2, dir: 45 })]) };
  await bar.start();
  bar.settings = { place: "london", units: "metric", clock: "12", language: "fr" };
  await bar.advance(31 * S);
  ok(bar.urls.some((u) => u.includes("/lat/51.5074/lon/-0.1278/")), "London asked at once", bar.urls.slice(-2));
  bar.reply = { text: answer([plane({ d: 3.2, dir: 45 }, 51.5074, -0.1278)]) };
  await bar.advance(25 * S);
  const f = bar.texts("front");
  ok(/^AFR706 \d\.\dKM$/.test(f[0]) && /^1 avion {2}11:\d\dam$/.test(f[1]), "metric, French, 12-hour", f);
  const b = bar.texts("back");
  ok(b.includes("1100M v") && b.includes("389KM/H") && b.some((t) => /KM N?E$/.test(t)), "back in metric", b);
  for (const [s, want] of [["48.8566, 2.3522", "48.8566/lon/2.3522"], ["45,764; 4,8357", "45.7640/lon/4.8357"], ["-33.8688 151.2093", "-33.8688/lon/151.2093"], ["nonsense", "51.5074/lon/-0.1278"], ["91, 2", "51.5074/lon/-0.1278"]]) {
    bar.settings = { place: "london", position: s };
    bar.urls = [];
    await bar.advance(31 * S);
    await bar.advance(25 * S);
    ok(bar.urls.some((u) => u.includes(`/lat/${want}/`)), `position "${s}"`, bar.urls);
  }
  for (const lang of ["en", "fr", "es", "de", "it"]) {
    bar.settings = { language: lang, units: "aviation" };
    await bar.advance(31 * S);
    ok(bar.app.state.lang === lang, `language ${lang}`);
    await bar.press("ok");
    await bar.press("ok");
  }
  // rubbish settings are ignored
  bar.settings = { language: "xx", radius: 7, near: null, units: 3, sound: "yes", place: "atlantis", source: {}, demo: "true", clock: "13" };
  await bar.advance(31 * S);
  ok(bar.app.state.radius === 10 && bar.app.state.lang === "it", "rubbish settings ignored", bar.app.state);
  bar.settingsFail = true;
  await bar.advance(61 * S);
  ok(bar.texts("front").length === 2, "settings down: still running");
  clean(bar, "settings");
});

// --- 9. Every language and unit on every screen fits (no scrolling) -------------------------------------------------------
await test("fit", async () => {
  const names = [plane({ d: 0.3, call: "SWR1234X", t: "A35K", alt: 39000, gs: 520, cat: "A5", r: "HB-JNA" }), plane({ d: 9.9, dir: 300, call: "QTR8KZ", t: "B77W", hex: "06a1b2", alt: 41000, gs: 999 }), plane({ d: 5, dir: 200, call: "N12345", t: "C172", hex: "a00001", alt: 2500, gs: 95, cat: "A1" })];
  for (const lang of ["en", "fr", "es", "de", "it"]) {
    for (const units of ["aviation", "metric"]) {
      for (const clockS of ["24", "12"]) {
        const bar = new FakeBar(Date.UTC(2026, 11, 2, 22, 58));
        bar.settings = { language: lang, units, clock: clockS, sound: true, quiet: "none" };
        bar.reply = { text: answer(names) };
        await bar.start();
        for (let k = 0; k < 13; k++) {
          await bar.advance(900);
          if (k === 4) await bar.wheel(1);
          if (k === 8) await bar.press("ok");
        }
        await bar.press("ok");
        bar.reply = "reject";
        await bar.advance(11 * MIN);
        bar.reply = { text: answer([]) };
        await bar.advance(6 * MIN);
        await bar.press("ok");
        clean(bar, `fit ${lang} ${units} ${clockS}`);
      }
    }
  }
});

// --- 10. Device troubles: drawing fails, sound fails or hangs, storage fails ----------------------------------------------
await test("device troubles", async () => {
  for (const mode of ["throw", "reject"] as const) {
    const bar = new FakeBar();
    bar.reply = { text: answer([plane({ d: 1 })]) };
    bar.drawFail = mode;
    await bar.start();
    await bar.advance(5 * S);
    bar.drawFail = "";
    await bar.advance(2 * S);
    ok(bar.texts("front").length >= 2, `draw ${mode}: recovers and draws everything again`, bar.texts("front"));
    clean(bar, `draw ${mode}`);
  }
  for (const mode of ["throw", "reject", "hang"] as const) {
    const bar = new FakeBar();
    bar.audioFail = mode;
    let k = 0;
    // a new plane overhead every 20 s
    bar.reply = () => ({ text: answer([plane({ d: 0.5, hex: (0x500000 + k++).toString(16) })]) });
    await bar.start();
    await bar.advance(10 * MIN);
    ok(bar.app.sky.stats.seen > 20, `audio ${mode}: keeps going`, bar.app.sky.stats.seen);
    if (mode === "hang") ok(bar.sounds.length > 4, "a hanging sound frees its place after 3 s", bar.sounds.length);
    clean(bar, `audio ${mode}`);
  }
  const bar = new FakeBar();
  bar.storeFail = true;
  bar.reply = { text: answer([plane({ d: 1 })]) };
  await bar.start();
  await bar.advance(6 * MIN);
  await bar.press("back");
  ok(bar.unbound, "storage failing: runs and quits");
});

// --- 11. Saved day: kept across launches, damaged saves cleaned, a new day starts again ------------------------------------
await test("storage", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ d: 0.8, t: "A388", call: "BAW304", cat: "A5" })]) };
  await bar.start();
  await bar.advance(20 * S);
  await bar.press("back");
  ok(bar.store.spotter_day && JSON.parse(bar.store.spotter_day).seen === 1, "saved on quit");
  const bar2 = new FakeBar(bar.now + MIN);
  bar2.store = { ...bar.store };
  bar2.reply = { text: answer([]) };
  await bar2.start();
  await bar2.press("ok");
  ok(bar2.texts("back").includes("A380") && bar2.texts("back").includes("1"), "the next launch the same day: kept", bar2.texts("back"));
  for (const raw of ["{", "null", "[]", '{"day":1}', JSON.stringify({ ...JSON.parse(bar.store.spotter_day), bits: [1, 2] }), JSON.stringify({ ...JSON.parse(bar.store.spotter_day), seen: -4, bigScore: "x" })]) {
    const b = new FakeBar(bar.now + MIN);
    b.store = { spotter_day: raw };
    await b.start();
    const back = b.store.spotter_day;
    ok(back !== raw && JSON.parse(back).bits.length === 256, `damaged save "${raw.slice(0, 20)}" written back clean`, back?.slice(0, 80));
    clean(b, "damaged");
  }
  const bar3 = new FakeBar(bar.now + 30 * 3600 * S);
  bar3.store = { ...bar.store };
  await bar3.start();
  await bar3.press("ok");
  ok(bar3.app.sky.stats.seen === 0 && bar3.texts("back").includes("none yet"), "a new day: starts at zero", bar3.texts("back"));
});

// --- 12. The clock jumps, a whole day, random buttons --------------------------------------------------------------------
await test("clock jumps", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([plane({ d: 4, trk: 90, gs: 300 })]) };
  await bar.start();
  bar.jump(-3 * 3600 * S); // back three hours
  await bar.advance(30 * S);
  bar.jump(26 * 3600 * S); // forward a day
  await bar.advance(30 * S);
  await bar.press("start");
  await bar.advance(20 * S);
  ok(bar.texts("front").length >= 2, "still drawing after clock jumps", bar.texts("front"));
  ok(bar.timers.length < 12, "timers did not pile up", bar.timers.length);
  clean(bar, "jumps");
});

await test("a whole day", async () => {
  const bar = new FakeBar(Date.UTC(2026, 11, 2, 6, 0));
  bar.settings = { quiet: "22-7" };
  let calls = 0;
  bar.reply = (url) => {
    calls++;
    if (calls % 37 === 0) return "reject";
    if (calls % 53 === 0) return { status: 429, text: "" };
    const t = bar.now / 1000;
    const list = [];
    for (let k = 0; k < 8; k++) {
      const hex = (0x380000 + Math.floor(t / 300) * 8 + k).toString(16);
      list.push(plane({ d: ((t / 30 + k * 1.7) % 12) + 0.2, dir: (k * 47 + t / 10) % 360, hex, call: `AFR${k}${Math.floor(t / 300) % 100}`, trk: (k * 90) % 360 }));
    }
    return { text: answer(list) };
  };
  await bar.start();
  const keys = ["ok", "start", "back", "encoder", "encoder", "ok"];
  let presses = 0;
  for (let h = 0; h < 24 * 6; h++) {
    await bar.advance(10 * MIN);
    if (h % 7 === 3) {
      const k = keys[presses++ % keys.length];
      if (k === "encoder") await bar.wheel(presses % 2 ? 1 : -1);
      else if (k !== "back") await bar.press(k);
    }
  }
  ok(!bar.unbound, "still running after 24 hours");
  ok(bar.app.sky.stats.seen > 100, "counted the day's planes", bar.app.sky.stats.seen);
  ok(bar.timers.length < 12, "timers did not pile up", bar.timers.length);
  ok(bar.app.picCount() <= 9, "few pictures kept", bar.app.picCount());
  ok(bar.maxEls < 50, "few elements on screen", bar.maxEls);
  const quietSounds = bar.sounds.length;
  ok(quietSounds > 0, "chimes during the day", quietSounds);
  const perMin = calls / (24 * 60);
  ok(perMin <= 3.2, "about 3 requests a minute at most", perMin);
  ok(bar.app.sky.stats.day === Math.floor((bar.now + 3600 * S) / 86400000), "the day changed at local midnight");
  clean(bar, "day");
});

await test("random input", async () => {
  const bar = new FakeBar();
  bar.reply = { text: answer([1, 2, 3, 4, 5].map((k) => plane({ d: k * 1.3, dir: k * 70, hex: `4a000${k}`, call: `DLH${k}`, trk: k * 50 }))) };
  await bar.start();
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const weird = [null, undefined, 0, "ok", {}, { key: 5 }, { key: "encoder" }, { key: "encoder", delta: "x" }, { key: "encoder", delta: NaN }, { key: "ok", action: "long" }, { key: "ok", action: "repeat" }, { key: "start", action: "press" }, { key: "zzz", action: "short" }];
  for (let i = 0; i < 3000; i++) {
    const r = rnd();
    if (r < 0.3) bar.raw(weird[Math.floor(rnd() * weird.length)]);
    else if (r < 0.6) bar.raw({ key: "encoder", action: "clockwise", delta: rnd() < 0.5 ? 1 : -1 });
    else if (r < 0.9) bar.raw({ key: ["ok", "start"][Math.floor(rnd() * 2)], action: "short" });
    if (i % 10 === 0) await bar.advance(Math.floor(rnd() * 3000));
  }
  await settle();
  ok(!bar.unbound, "random input never quits (no BACK sent)");
  ok(Object.values(bar.screen).some((e) => e.display === "front"), "still drawing");
  clean(bar, "random");
});

// --- 13. Demo mode ---------------------------------------------------------------------------------------------------------
await test("demo", async () => {
  const bar = new FakeBar();
  bar.settings = { demo: true };
  bar.reply = "reject";
  await bar.start();
  await bar.advance(10 * MIN);
  ok(bar.urls.length === 0 || bar.urls.length <= 2, "demo: no network", bar.urls.length);
  ok(bar.app.sky.tracks.length >= 3, "demo: planes around", bar.app.sky.tracks.length);
  ok(bar.sounds.length >= 2, "demo: passes overhead", bar.sounds.length);
  ok(bar.texts("back").some((t) => t.includes("DEMO")), "demo: says DEMO", bar.texts("back"));
  ok(!bar.store.spotter_day, "demo: the day's numbers are not saved");
  bar.settings = { demo: false };
  bar.reply = { text: answer([plane({ d: 5 })]) };
  await bar.advance(31 * S);
  ok(bar.app.sky.tracks.length === 1, "demo off: the real planes at once", bar.app.sky.tracks.length);
  clean(bar, "demo");
});


// --- 15. The range follows how busy the sky is -----------------------------------------------------------------------------
await test("range", async () => {
  const bar = new FakeBar();
  await bar.start();
  const nr = bar.app.nextRadius;
  let r = nr(25, 10, 10, 8500, 0);
  ok(r.radius === 10, "New York (8.5 KB at 10 NM): stays at 10 NM", r);
  r = nr(25, 10, 10, 4000, 0);
  ok(r.radius === 15, "Paris (4 KB at 10 NM): grows to 15 NM", r);
  r = nr(25, 10, 10, 75, 0);
  ok(r.radius === 25, "empty sky: the full range", r);
  r = nr(10, 10, 10, 75, 0);
  ok(r.radius === 10, "never more than the setting", r);
  r = nr(4, 4, 4, 30000, 0);
  ok(r.radius === 3, "never less than 3 NM", r);
  // a busy hour, then a quiet night: shrinks at once, grows back slowly, never jumps by 1
  const STEPS = [3, 4, 5, 6, 8, 10, 12, 15, 20, 25];
  let now = 10, d = 0, maxBytes = 0, changes = 0;
  for (let k = 0; k < 2000; k++) {
    const density = k < 600 ? 20 + k * 0.3 : k < 1200 ? 200 : 5; // bytes per square NM
    const bytes = Math.round(density * now * now * (0.8 + ((k * 7919) % 41) / 100));
    if (k > 3) maxBytes = Math.max(maxBytes, bytes);
    const n = nr(25, now, now, bytes, d);
    if (!STEPS.includes(n.radius) || n.radius > 25) failed.push(`range step ${n.radius}`);
    if (n.radius !== now) changes++;
    now = n.radius;
    d = n.density;
  }
  ok(maxBytes < 2.2 * 16000, "answers stay near 16 KB", maxBytes);
  ok(now === 25, "the quiet night: back to the full range", now);
  ok(changes < 40, "the range does not keep changing", changes);
  for (const [a, b, c, e] of [[NaN, 10, 10, 100], [25, 0, 10, 100], [25, 10, 10, -5], [25, 10, 10, Infinity]]) {
    const x = nr(a, b, c, e, 0);
    ok(Number.isFinite(x.radius) && x.radius >= 1 && x.radius <= 25, `odd input ${[a, b, c, e]}`, x);
  }
});


// --- 16. A rare plane passes in gold ---------------------------------------------------------------------------------------
await test("rare", async () => {
  for (const [t, gold] of [["A388", true], ["A20N", false], ["", false]] as const) {
    const bar = new FakeBar();
    bar.reply = { text: answer([plane({ d: 0.5, t, call: "BAW304", trk: 90 })]) };
    await bar.start();
    await bar.advance(1500);
    const pic = String(bar.screen.f_pl?.data || "");
    ok(pic.includes("FFD60A") === gold, `${t || "unknown"}: ${gold ? "gold" : "blue"} plane`, pic.slice(0, 60));
    await bar.advance(3000);
    ok((bar.screen.f_t?.color === "#FFD60AFF") === gold, `${t || "unknown"}: name colour`, bar.screen.f_t);
    clean(bar, `rare ${t}`);
  }
});


// --- 17. Races and crowds --------------------------------------------------------------------------------------------------
await test("late answers", async () => {
  // an answer for Paris that arrives after the place changed to London is dropped
  const bar = new FakeBar();
  let release: any = null;
  bar.reply = (url) => (url.includes("48.8566") ? () => undefined : { text: answer([plane({ d: 2, call: "BAW1" }, 51.5074, -0.1278)]) });
  bar.reply = (url) => {
    if (url.includes("48.8566")) return { then: undefined, status: 200, text: answer([plane({ d: 1, call: "PARIS1" })]), slow: true };
    return { text: answer([plane({ d: 5, call: "BAW1" }, 51.5074, -0.1278)]) };
  };
  // slow Paris: a fetch that answers when we say
  const env = bar.env();
  const realFetch = env.fetch;
  bar.start = async function () {
    const e = this.env();
    e.fetch = (url: string) => {
      this.urls.push(url);
      if (url.includes("48.8566")) return new Promise((ok) => (release = () => ok({ status: 200, ok: true, text: async () => answer([plane({ d: 1, call: "PARIS1" })]) })));
      return Promise.resolve({ status: 200, ok: true, text: async () => answer([plane({ d: 5, call: "BAW1" }, 51.5074, -0.1278)]) });
    };
    const { boot } = await import("./app.gen.ts");
    this.app = boot(e);
    await settle();
    await this.advance(10);
    return this;
  };
  await bar.start();
  bar.settings = { place: "london" };
  await bar.advance(31 * S);
  ok(bar.texts("front")[0]?.startsWith("BAW1"), "London's plane", bar.texts("front"));
  release && release();
  await settle();
  await bar.advance(2 * S);
  ok(!bar.texts("front").join(" ").includes("PARIS1"), "the late Paris answer is dropped", bar.texts("front"));
  clean(bar, "late");
  void realFetch;
});

await test("answer after quitting", async () => {
  const bar = new FakeBar();
  bar.reply = "hang";
  await bar.start();
  await bar.press("back");
  const draws = bar.draws;
  bar.reply = { text: answer([plane({ d: 1 })]) };
  await bar.advance(10 * MIN);
  ok(bar.draws === draws && Object.keys(bar.screen).length === 0, "nothing drawn after quitting", bar.draws - draws);
  ok(bar.sounds.length === 0, "no chime after quitting");
});

await test("five planes overhead at once", async () => {
  const bar = new FakeBar(Date.UTC(2026, 11, 2, 12, 0));
  bar.settings = { quiet: "none" };
  bar.reply = { text: answer([1, 2, 3, 4, 5].map((k) => plane({ d: 0.2 * k, dir: k * 60, hex: `50000${k}`, call: `AFR${k}`, gs: 0 }))) };
  await bar.start();
  const seen: string[] = [];
  for (let k = 0; k < 140; k++) {
    await bar.advance(500);
    const p = bar.app.sky.pass;
    if (p && seen[seen.length - 1] !== p.p.call) seen.push(p.p.call);
  }
  ok(seen.length === 5, "all five, one after the other", seen);
  ok(bar.sounds.length === 5, "one chime each", bar.sounds.length);
  await bar.advance(5 * MIN);
  ok(bar.sounds.length === 5, "not announced again while they stay", bar.sounds.length);
  clean(bar, "five");
});

await test("odd clock answers", async () => {
  for (const off of ["", "+99:00", "Z", "-03:30", "garbage", "+05:45"]) {
    const bar = new FakeBar();
    bar.offset = off;
    bar.reply = { text: answer([plane({ d: 3 })]) };
    await bar.start();
    const t = bar.texts("front")[1] || "";
    ok(/\d\d:\d\d$/.test(t), `offset "${off}": a time shown`, t);
    if (off === "-03:30") ok(t.endsWith("06:30"), "UTC-3:30", t);
    if (off === "+05:45") ok(t.endsWith("15:45"), "UTC+5:45", t);
    clean(bar, `offset ${off}`);
  }
});

// --- 14. Fonts: the width table matches -----------------------------------------------------------------------------------
await test("fonts", async () => {
  const bar = new FakeBar();
  await bar.start();
  for (const s of ["AFR706 4.2NM", "Aujourd'hui", "Wq|~ 09"]) for (const f of ["tiny", "small", "bold", "large"]) ok(bar.app.textPx(s, f) === px(s, f), `width ${f} ${s}`);
});

console.log(`\n${passed} passed, ${failed.length} failed`);
for (const f of failed) console.log("  FAIL", f);
process.exit(failed.length ? 1 : 0);
