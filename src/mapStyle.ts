// Colours for the map. The widget has the same palette in
// targets/widget/MapStyle.swift. Keep the two files in step.

export type MapStyleId = "gold" | "atlas" | "minimal";
export type Scheme = "light" | "dark";
export type ContinentId = "AF" | "AS" | "EU" | "NA" | "SA" | "OC" | "AN";

export type Palette = {
  background: string;
  /** Unvisited land. Two stops: drawn as a diagonal gradient for a foil look. */
  land: [string, string];
  /** Line between visited countries, and around them. */
  border: string;
  /** Line between unvisited countries: a darker tone of the land colour. */
  landBorder: string;
  text: string;
  subtext: string;
  /** null = one colour per continent */
  visited: string | null;
};

export const PALETTES: Record<MapStyleId, Record<Scheme, Palette>> = {
  gold: {
    dark: { background: "#15161A", land: ["#F0CE6E", "#B5832A"], border: "#15161A", landBorder: "#8A6218", text: "#F4E3B0", subtext: "#A99C7C", visited: null },
    light: { background: "#FBF5E6", land: ["#EBC560", "#BF8C2C"], border: "#FBF5E6", landBorder: "#94691A", text: "#4A3A12", subtext: "#8A7A52", visited: null },
  },
  atlas: {
    dark: { background: "#0F2233", land: ["#42566B", "#364759"], border: "#0F2233", landBorder: "#27364A", text: "#E8F1F8", subtext: "#8FA6B8", visited: null },
    light: { background: "#D3E8F3", land: ["#F7F0DE", "#EDE3CB"], border: "#D3E8F3", landBorder: "#CFC3A2", text: "#17324A", subtext: "#5B7890", visited: null },
  },
  minimal: {
    dark: { background: "#1C1C1E", land: ["#3F3F45", "#3A3A3F"], border: "#1C1C1E", landBorder: "#2C2C31", text: "#FFFFFF", subtext: "#98989F", visited: "#F2C14E" },
    light: { background: "#FFFFFF", land: ["#DDDDE2", "#D6D6DB"], border: "#FFFFFF", landBorder: "#C2C2C8", text: "#111111", subtext: "#6C6C70", visited: "#D99A1C" },
  },
};

export const CONTINENTS: { id: ContinentId; name: string; hue: number }[] = [
  { id: "AF", name: "Africa", hue: 332 },
  { id: "AS", name: "Asia", hue: 8 },
  { id: "EU", name: "Europe", hue: 135 },
  { id: "NA", name: "North America", hue: 212 },
  { id: "OC", name: "Oceania", hue: 178 },
  { id: "SA", name: "South America", hue: 272 },
  { id: "AN", name: "Antarctica", hue: 196 },
];

const HUE: Record<string, number> = Object.fromEntries(CONTINENTS.map((c) => [c.id, c.hue]));

/** Hue, saturation, brightness (HSB) for a visited country. `shade` is 1...7. */
export function visitedHSB(continent: string, shade: number, scheme: Scheme): [number, number, number] {
  const step = ((shade - 1) % 7) - 3; // -3...3
  const hue = (HUE[continent] + step * 5 + 360) % 360;
  let sat = 0.74 - Math.abs(step) * 0.05;
  let bri = (scheme === "dark" ? 0.94 : 0.86) + step * 0.025;
  if (continent === "AN") {
    sat = 0.28;
    bri = scheme === "dark" ? 0.97 : 0.9;
  }
  return [hue, Math.max(0, Math.min(1, sat)), Math.max(0, Math.min(1, bri))];
}

export function hsbToHex([h, s, v]: [number, number, number]): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    const c = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}

export function visitedColor(palette: Palette, continent: string, shade: number, scheme: Scheme): string {
  return palette.visited ?? hsbToHex(visitedHSB(continent, shade, scheme));
}
