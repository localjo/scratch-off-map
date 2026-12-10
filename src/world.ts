import worldData from "../assets/world.json";
import { CONTINENTS, type ContinentId } from "./mapStyle";

export type Country = {
  /** ISO 3166-1 alpha-2 code. Empty for land that cannot be selected. */
  id: string;
  name: string;
  continent: ContinentId;
  shade: number;
  x: number;
  y: number;
  size: number;
  /** SVG path in map units */
  d: string;
  /** Outlines as flat [x, y, x, y, ...] arrays in map units */
  rings: number[][];
  flag: string;
  searchKey: string;
};

type Raw = { id: string; n: string; k: string; m: number; x: number; y: number; s: number; r: number[][] };

const raw = worldData as { w: number; h: number; c: Raw[] };

export const MAP_WIDTH = raw.w;
export const MAP_HEIGHT = raw.h;

function flagEmoji(code: string): string {
  if (code.length !== 2) return "";
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Every shape on the map, including land that cannot be selected. */
export const SHAPES: Country[] = raw.c.map((c) => ({
  id: c.id,
  name: c.n,
  continent: c.k as ContinentId,
  shade: c.m,
  x: c.x,
  y: c.y,
  size: c.s,
  d: c.r
    .filter((ring) => ring.length >= 6)
    .map((ring) => `M${ring.join(" ")}Z`)
    .join(""),
  rings: c.r.filter((ring) => ring.length >= 6),
  flag: flagEmoji(c.id),
  searchKey: normalize(c.n),
}));

/** Selectable countries and territories, in alphabetical order. */
export const COUNTRIES: Country[] = SHAPES.filter((c) => c.id !== "").sort((a, b) =>
  a.searchKey.localeCompare(b.searchKey)
);

export const TOTAL = COUNTRIES.length;

export type Section = { id: ContinentId; title: string; data: Country[] };

export const SECTIONS: Section[] = CONTINENTS.map((continent) => ({
  id: continent.id,
  title: continent.name,
  data: COUNTRIES.filter((c) => c.continent === continent.id),
})).filter((section) => section.data.length > 0);
