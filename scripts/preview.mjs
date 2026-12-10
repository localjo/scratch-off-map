// Renders the map to SVG for a quick visual check:  node scripts/preview.mjs out.svg gold dark FR,DE
import fs from "node:fs";
import { PALETTES, visitedColor } from "../src/mapStyle.ts";
const [, , outFile = "preview.svg", style = "gold", scheme = "dark", visitedArg = ""] = process.argv;
const world = JSON.parse(fs.readFileSync(new URL("../assets/world.json", import.meta.url)));
const visited = new Set(visitedArg.split(","));
const p = PALETTES[style][scheme];
const d = (c) => c.r.filter((r) => r.length >= 6).map((r) => "M" + r.join(" ") + "Z").join("");
const pxPerUnit = 364 / world.w; // large iPhone widget is about 364pt wide
let land = "", vis = "", dots = "";
for (const c of world.c) {
  const on = visited.has(c.id);
  const fill = on ? visitedColor(p, c.k, c.m, scheme) : "url(#foil)";
  const el = `<path d="${d(c)}" fill="${fill}" fill-rule="evenodd" stroke="${on ? p.border : p.landBorder}" stroke-width="${(on ? 0.35 : 0.5) / pxPerUnit}" stroke-linejoin="round"/>`;
  if (d(c)) { if (on) vis += el; else land += el; }
  if (on ? c.s * pxPerUnit < 2.2 : c.s * pxPerUnit < 1.2 && c.id) {
    const r = (on ? 1.8 : 0.7) / pxPerUnit;
    dots += `<circle cx="${c.x}" cy="${c.y}" r="${r}" fill="${on ? visitedColor(p, c.k, c.m, scheme) : p.land[0]}"/>`;
  }
}
fs.writeFileSync(outFile, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 ${world.w + 120} ${world.h + 120}" width="1456"><defs><linearGradient id="foil" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${world.w}" y2="${world.h}"><stop offset="0" stop-color="${p.land[0]}"/><stop offset="1" stop-color="${p.land[1]}"/></linearGradient></defs><rect x="-60" y="-60" width="${world.w + 120}" height="${world.h + 120}" fill="${p.background}"/>${land}${vis}${dots}</svg>`);
