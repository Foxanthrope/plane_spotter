// A copy of busy-lib's generateXpm2 (MIT, @busy-app/busy-lib 0.21), for the tests only.
const MAX_COLORS = 32;
const VISUALS = ["m", "g4", "g", "c", "s"];
function normalizeColor(color) {
  if (color.charAt(0) !== "#") return color;
  return color.length === 9 ? color.slice(0, 7) : color;
}
function paletteLine(symbol, entry) {
  if (typeof entry === "string") {
    return `${symbol} c ${normalizeColor(entry)}`;
  }
  const parts = [];
  for (const visual of VISUALS) {
    const value = entry[visual];
    if (value !== void 0) parts.push(`${visual} ${normalizeColor(value)}`);
  }
  if (parts.length === 0) {
    throw new Error(`xpm2: symbol "${symbol}" has an empty palette entry`);
  }
  return `${symbol} ${parts.join(" ")}`;
}
function generateXpm2({ palette, grid }) {
  const symbols = Object.keys(palette);
  const height = grid.length;
  const width = height > 0 ? grid[0].length : 0;
  if (width === 0 || height === 0) {
    throw new Error("xpm2: empty grid");
  }
  if (symbols.length === 0) {
    throw new Error("xpm2: empty palette");
  }
  if (symbols.length > MAX_COLORS) {
    throw new Error(`xpm2: ${symbols.length} colors, maximum is ${MAX_COLORS}`);
  }
  const cpp = symbols[0].length;
  for (const symbol of symbols) {
    if (symbol.length !== cpp) {
      throw new Error(`xpm2: palette symbols differ in length ("${symbols[0]}" and "${symbol}")`);
    }
  }
  if (cpp < 1 || cpp > 4) {
    throw new Error(`xpm2: symbol length ${cpp}, must be 1..4`);
  }
  const lines = ["! XPM2", `${width / cpp} ${height} ${symbols.length} ${cpp}`];
  for (const symbol of symbols) {
    lines.push(paletteLine(symbol, palette[symbol]));
  }
  for (let y = 0; y < height; y++) {
    const row = grid[y];
    if (row.length !== width) {
      throw new Error(`xpm2: row ${y} has length ${row.length}, expected ${width}`);
    }
    for (let x = 0; x < width; x += cpp) {
      const symbol = row.slice(x, x + cpp);
      if (palette[symbol] === void 0) {
        throw new Error(`xpm2: symbol "${symbol}" in row ${y} is not in the palette`);
      }
    }
    lines.push(row);
  }
  return lines.join("\n");
}
function scaleGrid(grid, factor, cpp = 1) {
  if (factor <= 1) return grid;
  const out = [];
  for (const row of grid) {
    let wide = "";
    for (let x = 0; x < row.length; x += cpp) {
      const symbol = row.slice(x, x + cpp);
      for (let i = 0; i < factor; i++) wide += symbol;
    }
    for (let i = 0; i < factor; i++) out.push(wide);
  }
  return out;
}
export {
  generateXpm2,
  scaleGrid
};
