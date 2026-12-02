// Prints the advance width of ASCII 32..126 for the bar's fonts, from busy-lib's fonts.d.ts.
import fs from "fs";
const src = fs.readFileSync(process.argv[2], "utf8");
const out = {};
for (const name of ["tiny", "small", "bold", "large", "normal"]) {
  const i = src.indexOf(`export declare const ${name}:`);
  const j = src.indexOf("export declare const", i + 10);
  let block = src.slice(i, j < 0 ? undefined : j); block = block.slice(0, block.indexOf("\n};") + 2);
  const json = block.slice(block.indexOf("{"), block.lastIndexOf("}") + 1).replace(/;\s*$/, "");
  const raw = JSON.parse(json).fonts[name];
  let prev = raw.firstCode; const runs = [];
  for (let k = 0; k < raw.runs.length; k += 5) { const a = prev + raw.runs[k], b = a + raw.runs[k + 1]; runs.push([a, b, raw.runs[k + 2]]); prev = b; }
  let s = "";
  for (let c = 32; c < 127; c++) { const r = runs.find(([a, b]) => c >= a && c <= b); s += String.fromCharCode(48 + (r ? r[2] : raw.fallback[0])); }
  out[name] = { w: s, h: raw.lineHeight, asc: raw.ascent };
}
console.log(JSON.stringify(out, null, 1));
