# Plane Spotter

**The planes flying over you, live. When one passes close, it crosses your BUSY Bar the way it really flies, then its airline, type and height appear: look up, it is there.**

<p align="center">
  <img src="screenshots/front-pass@8x.png" alt="Front: a blue plane crossing the display from left to right, leaving a trail" width="576"><br>
  <img src="screenshots/back-radar@8x.png" alt="Back: a round radar with the planes around, and the picked plane's callsign, airline, type, height, speed and distance" width="640">
</p>

Category: Info & Feeds · Five languages · Live open data · No account, no key

## At a glance

- ✈️ **A pass overhead**: when a plane comes closer than 2 NM (you choose), it flies across the front display in its real direction, with a soft airport chime. Then its airline, type and height: "Air France / A350-900 3600FT".
- 🌟 **Rare planes in gold**: an A380, a 747, a Beluga, an Antonov or an A400M crosses in gold.
- 🧭 **The closest plane, always**: an arrow points to it, with its callsign, its distance, how many planes are around and the time.
- 📡 **A radar on the back**: seen from above, you in the middle, every plane moving along its track. The wheel picks one: airline, type, height (climbing or descending), speed, distance and direction, registration.
- 📊 **Your day**: the planes seen today, the biggest one and the closest pass.
- 🌍 **Anywhere**: 28 ready-made cities or your exact position, aviation or metric units, five languages (English, French, Spanish, German, Italian).

## Why it works on a BUSY Bar

A flight-tracking map is something you open when you already wonder about a plane. The BUSY Bar sits on the desk all day: it can tell you *as it happens* that a plane is passing over your roof, which way it goes and what it is. It is the only feed you can check by looking out of the window.

## The screens

| Screen | Front | Back |
| --- | --- | --- |
| **A pass.** The plane crosses the front the way it flies (north is up), then who it is. | ![Front: a blue plane crossing the display, with a trail](screenshots/front-pass@8x.png) | ![Back: the radar, the picked plane in white with its details](screenshots/back-radar@8x.png) |
| **Who it is.** Its airline, its type and its height. | ![Front: a plane icon, Air France, A350-900 3600FT](screenshots/front-name@8x.png) | ![Back: another plane picked with the wheel, a helicopter, its height and speed](screenshots/back-plane@8x.png) |
| **A rare plane.** The giants and the odd ones cross in gold. | ![Front: a gold plane icon, Emirates in gold, A380 9200FT](screenshots/front-rare@8x.png) | ![Back: Today, the planes seen, the biggest (A380) and the closest pass](screenshots/back-today@8x.png) |
| **The rest of the time.** An arrow to the closest plane, its distance, how many planes, the time. | ![Front: an arrow, AFR706 1.4NM, 5 planes and the time](screenshots/front-closest@8x.png) | |

## How to use it

1. In the settings, pick the city closest to you, or type your position (latitude, longitude: on most online maps, a right-click on a place shows it).
2. Start the app and leave it on: the front shows the closest plane, and every plane that passes overhead crosses it.
3. Turn the wheel to look at the planes on the radar; START shows the picked plane's pass again. OK shows today's numbers.

No internet? Turn on the demo mode: made-up planes fly around, nothing is sent.

## Controls

- **Wheel**: pick a plane on the radar.
- **OK**: today's numbers; again for the radar.
- **START**: show the picked plane's pass again.
- **BACK**: stop a pass; back to the radar or to the closest plane; then quit.

## Settings

| Setting | |
| --- | --- |
| Language | English (default), French, Spanish, German, Italian. |
| Your city | 28 cities (Paris by default), from London to Sydney. |
| Or your position: lat, lon | Latitude, longitude, e.g. `48.8566, 2.3522` (`48,8566; 2,3522` works too). Used instead of the city. |
| Radar range | 5, 10 (default), 15 or 25 NM. |
| Overhead when closer than | 1, 2 (default), 3 or 5 NM. |
| Units | Aviation: feet, knots, nautical miles (default); or metric: metres, km/h, km. |
| Chime when a plane passes | On (default) or off. |
| Quiet hours | None, 22:00 to 7:00 (default), 21:00 to 8:00, 23:00 to 9:00, 20:00 to 8:00. |
| Data source | adsb.fi, with adsb.lol when it does not answer (default); adsb.fi only; adsb.lol only (an update every 3 minutes). |
| Clock | 24-hour (default) or 12-hour. |
| Demo mode (made-up planes) | Planes made up, no internet needed (off by default). |

## The data

The planes come from open, community-fed ADS-B networks: [adsb.fi](https://adsb.fi) every 20 seconds, and [adsb.lol](https://adsb.lol) if adsb.fi does not answer (adsb.lol allows 500 requests a day, so it is used once every 3 minutes at most). Both are free and need no key. Planes on the ground and positions older than a minute are left out; the 12 closest planes in the air are kept.

Between two answers, each plane moves on along its track at its speed, so the radar and the passes stay smooth.

## Made for a small bar

- **Answers read without building them**: an answer near a big airport can hold 100 planes and 50 KB of text. `src/adsb.ts` walks the text once and keeps ten fields of the closest planes, instead of `JSON.parse`. It was checked against `JSON.parse` on live answers from Paris, Roissy, Heathrow, Frankfurt and New York: the same planes.
- **A range that follows the sky**: every answer tells how busy the sky is, and the next range is chosen so that answers stay near 16 KB (a 50 KB answer took the heap to 178 of 192 KB on the emulator). Near JFK the 25 NM range becomes 6 to 10 NM, and the radar says so; on a quiet night it grows back.
- **Names, not codes**: about 100 airlines (from the callsign) and 115 aircraft types (`B38M` is a 737 MAX 8) are known, in a few kilobytes (`src/tables.ts`).
- **Text that fits**: the width of every text is measured with the bar's own font metrics (`src/fonts.ts`), so nothing scrolls, in any language.

## Privacy

Only your position (as set) and the range are sent, to adsb.fi or adsb.lol, to ask for the planes around it. No account, no key, nothing else. Only today's numbers are kept on the bar.

## Tests

`python3 tools/build.py && npx tsx tests/run.ts` runs the app on a simulated BUSY Bar (device, buttons, network, clock and storage): 225 checks, including the network down, busy or answering rubbish, answers that are empty, broken or huge, five planes overhead at once, the clock jumping, a whole day with random buttons, every language and unit fitting the displays, and the range staying small through a busy hour.

## Build

Made with the BUSY Bar Emulator and its official TypeScript template. Source in [`src/`](src): the app in `main.ts`, the answer reader and the range in `adsb.ts`, the planes, passes and day's numbers in `sky.ts`, the two displays in `view.ts`, airlines and types in `tables.ts`, font widths in `fonts.ts`, the texts in `texts.ts`; the chime in `src/sounds/` (made by [`tools/make_sounds.py`](tools/make_sounds.py)); settings in [`src/appmeta/settings.json`](src/appmeta/settings.json).
