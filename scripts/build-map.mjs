#!/usr/bin/env node
// Builds the map data used by both the app (assets/world.json) and the widget
// (targets/widget/WorldData.swift) from Natural Earth 1:50m country polygons.
//
//   node scripts/build-map.mjs
//
// Needs network access the first time (downloads Natural Earth, runs mapshaper via npx).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cache = path.join(root, "scripts", ".cache");
const SRC =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";

// Map canvas. Coordinates are stored as integers in a W x H box.
const W = 2000;
const LAT_MAX = 84;
const LAT_MIN = -72; // keeps a strip of Antarctica without letting it dominate
const SIMPLIFY = "9%";

fs.mkdirSync(cache, { recursive: true });
const raw = path.join(cache, "ne50.geojson");
if (!fs.existsSync(raw)) {
  execFileSync("curl", ["-sL", "-o", raw, SRC], { stdio: "inherit" });
}

const geo = JSON.parse(fs.readFileSync(raw, "utf8"));

// ---------------------------------------------------------------- attributes

const CONTINENTS = {
  Africa: "AF",
  Asia: "AS",
  Europe: "EU",
  "North America": "NA",
  "South America": "SA",
  Oceania: "OC",
  Antarctica: "AN",
};
// Natural Earth files some islands under "Seven seas (open ocean)".
const CONTINENT_FIX = { SC: "AF", MU: "AF", SH: "AF", MV: "AS", IO: "AS", GS: "SA", TF: "AN", HM: "AN" };
// Territories that have no ISO code of their own are merged into the state that
// the United Nations lists them under.
const MERGE = { SOL: "SO", CYN: "CY" };

const NAME_FIX = {
  CD: "DR Congo",
  CG: "Republic of the Congo",
  MM: "Myanmar",
  CZ: "Czechia",
  HK: "Hong Kong",
  MO: "Macao",
  PS: "Palestine",
  CI: "Côte d'Ivoire",
  BA: "Bosnia and Herzegovina",
  AG: "Antigua and Barbuda",
  KN: "Saint Kitts and Nevis",
  LC: "Saint Lucia",
  VC: "Saint Vincent and the Grenadines",
  TT: "Trinidad and Tobago",
  ST: "São Tomé and Príncipe",
  TC: "Turks and Caicos Islands",
  PM: "Saint Pierre and Miquelon",
  WF: "Wallis and Futuna",
  SH: "Saint Helena",
  MF: "Saint Martin",
  BL: "Saint Barthélemy",
  SX: "Sint Maarten",
  VI: "US Virgin Islands",
  VG: "British Virgin Islands",
  GS: "South Georgia and the South Sandwich Islands",
  HM: "Heard and McDonald Islands",
  TF: "French Southern Territories",
  IO: "British Indian Ocean Territory",
  XK: "Kosovo",
};
const regionNames = new Intl.DisplayNames("en", { type: "region" });

for (const f of geo.features) {
  const p = f.properties;
  let id = /^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : MERGE[p.ADM0_A3] ?? "";
  f.properties = { id, mc: p.MAPCOLOR7, cont: p.CONTINENT, a3: p.ADM0_A3 };
}

// Natural Earth draws de facto control. Follow the UN position for Crimea instead:
// move the peninsula polygon from Russia to Ukraine.
{
  const ru = geo.features.find((f) => f.properties.id === "RU");
  const ua = geo.features.find((f) => f.properties.id === "UA");
  const inRing = (pt, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const simferopol = [34.1, 44.95];
  const idx = ru.geometry.coordinates.findIndex((poly) => inRing(simferopol, poly[0]));
  if (idx >= 0) {
    const [crimea] = ru.geometry.coordinates.splice(idx, 1);
    if (ua.geometry.type === "Polygon") {
      ua.geometry = { type: "MultiPolygon", coordinates: [ua.geometry.coordinates] };
    }
    ua.geometry.coordinates.push(crimea);
    console.log("Crimea polygon moved to UA");
  }
}

// Natural Earth draws France's overseas departments as part of France. For a travel
// map they are separate places, so give each one its own entry.
{
  const fr = geo.features.find((f) => f.properties.id === "FR");
  const parts = [
    { id: "GF", cont: "South America", box: [-56, 1, -50, 7] }, // French Guiana
    { id: "GP", cont: "North America", box: [-62.5, 15.7, -60.5, 16.7] }, // Guadeloupe
    { id: "MQ", cont: "North America", box: [-61.5, 14.2, -60.5, 15.0] }, // Martinique
    { id: "RE", cont: "Africa", box: [55, -21.6, 56, -20.6] }, // Réunion
    { id: "YT", cont: "Africa", box: [44.8, -13.2, 45.5, -12.4] }, // Mayotte
  ];
  for (const part of parts) {
    const [x0, y0, x1, y1] = part.box;
    const inside = (poly) => poly[0].every(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
    const moved = fr.geometry.coordinates.filter(inside);
    if (moved.length === 0) {
      console.warn(`No polygon found for ${part.id}`);
      continue;
    }
    fr.geometry.coordinates = fr.geometry.coordinates.filter((poly) => !inside(poly));
    geo.features.push({
      type: "Feature",
      properties: { id: part.id, mc: fr.properties.mc + 2, cont: part.cont, a3: part.id },
      geometry: { type: "MultiPolygon", coordinates: moved },
    });
    console.log(`${part.id} split from FR (${moved.length} polygon${moved.length > 1 ? "s" : ""})`);
  }
}

const prepared = path.join(cache, "prepared.geojson");
const simplified = path.join(cache, "simplified.geojson");
fs.writeFileSync(prepared, JSON.stringify(geo));

// Topology-aware simplification, then merge shapes that share a code.
execFileSync(
  "npx",
  [
    "--yes",
    "mapshaper@0.6",
    prepared,
    "-simplify",
    "weighted",
    SIMPLIFY,
    "keep-shapes",
    "-each",
    'key = id || a3',
    "-dissolve2",
    "key",
    "copy-fields=id,mc,cont,a3",
    "-o",
    "precision=0.001",
    simplified,
  ],
  { stdio: "inherit" }
);

// ---------------------------------------------------------------- projection

// Miller cylindrical: close to the look of a classic wall map, and it gives
// Europe and other dense regions more room than an equal-area projection.
const rad = Math.PI / 180;
const millerY = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * rad));
const yTop = millerY(LAT_MAX);
const yBottom = millerY(LAT_MIN);
const scale = W / (2 * Math.PI);
const H = Math.round((yTop - yBottom) * scale);
const project = ([lon, lat]) => {
  const la = Math.max(LAT_MIN, Math.min(LAT_MAX, lat));
  return [Math.round((lon * rad + Math.PI) * scale), Math.round((yTop - millerY(la)) * scale)];
};

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    a += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return Math.abs(a / 2);
};

const out = [];
const simp = JSON.parse(fs.readFileSync(simplified, "utf8"));
for (const f of simp.features) {
  if (!f.geometry) continue;
  const { id, mc, cont } = f.properties;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let rings = [];
  for (const poly of polys) {
    for (const ring of poly) {
      const flat = [];
      for (const pt of ring) {
        const [x, y] = project(pt);
        const n = flat.length;
        if (n >= 2 && flat[n - 2] === x && flat[n - 1] === y) continue;
        flat.push(x, y);
      }
      // drop the closing point; paths are closed when drawn
      if (flat.length >= 4 && flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1]) {
        flat.length -= 2;
      }
      rings.push({ flat, area: flat.length >= 6 ? ringArea(flat) : 0 });
    }
  }
  rings.sort((a, b) => b.area - a.area);
  // Keep the largest ring always; drop specks that would never be visible.
  const kept = rings.filter((r, i) => i === 0 || r.area >= 1.5).map((r) => r.flat);
  const main = rings[0].flat;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < main.length; i += 2) {
    minX = Math.min(minX, main[i]);
    maxX = Math.max(maxX, main[i]);
    minY = Math.min(minY, main[i + 1]);
    maxY = Math.max(maxY, main[i + 1]);
  }
  const continent = CONTINENT_FIX[id] ?? CONTINENTS[cont] ?? "AN";
  out.push({
    id,
    n: id ? NAME_FIX[id] ?? regionNames.of(id) : "",
    k: continent,
    m: mc ?? 1,
    // marker position and size, used to draw a dot for places too small to see
    x: Math.round((minX + maxX) / 2),
    y: Math.round((minY + maxY) / 2),
    s: Math.round(Math.sqrt(rings.reduce((a, r) => a + r.area, 0)) * 10) / 10,
    r: kept,
  });
}
out.sort((a, b) => a.n.localeCompare(b.n, "en"));

const world = { w: W, h: H, c: out };
const json = JSON.stringify(world);
fs.mkdirSync(path.join(root, "assets"), { recursive: true });
fs.writeFileSync(path.join(root, "assets", "world.json"), json);

if (json.includes('"#') || json.includes("\\")) throw new Error("JSON is not safe for a Swift raw string");
fs.mkdirSync(path.join(root, "targets", "widget"), { recursive: true });
fs.writeFileSync(
  path.join(root, "targets", "widget", "WorldData.swift"),
  `// Generated by scripts/build-map.mjs. Do not edit by hand.\n// Map data: Natural Earth (public domain), naturalearthdata.com\n\nenum WorldData {\n  static let json: String = #"${json}"#\n}\n`
);

const points = out.reduce((a, c) => a + c.r.reduce((b, r) => b + r.length / 2, 0), 0);
console.log(
  `${out.length} shapes (${out.filter((c) => c.id).length} selectable), ${points} points, ${W}x${H}, ${(json.length / 1024).toFixed(0)} KB`
);
