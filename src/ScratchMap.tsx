// The map you scratch with a finger.
//
// One finger scratches the gold off the country where the touch started. Two fingers
// zoom and move the map. When enough of a country is scratched, it counts as visited.
//
// Drawing uses two SVG layers so that scratching stays cheap: the base layer holds the
// whole world and is redrawn only when the view or the visited list changes. The cover
// layer holds only the gold of countries that are partly scratched.

import * as Haptics from "expo-haptics";
import { memo, useEffect, useMemo, useReducer, useRef } from "react";
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Rect, Stop } from "react-native-svg";

import { PALETTES, visitedColor, type Palette, type Scheme } from "./mapStyle";
import { COUNTRIES, MAP_HEIGHT, MAP_WIDTH, SHAPES, type Country } from "./world";

/** Share of a country that must be scratched before it counts as visited. */
const THRESHOLD = 0.8;
/** Width of the scratch line, in screen points. */
const BRUSH = 26;
const MAX_ZOOM = 48;
/** A touch becomes a scratch after this distance or time. This keeps the first finger of a pinch from scratching. */
const START_DISTANCE = 6;
const START_DELAY = 120;

type Props = {
  width: number;
  height: number;
  visited: ReadonlySet<string>;
  scheme: Scheme;
  /** Called when a country has been scratched off. */
  onScratched: (code: string) => void;
  /** Show the "how to use" line while nothing is being scratched. */
  showHint?: boolean;
};

type View2D = { k: number; ox: number; oy: number };
type Stroke = { d: string; width: number };
type Coverage = { xs: Float32Array; ys: Float32Array; done: Uint8Array; scratched: number };
type Point = { x: number; y: number };

// ------------------------------------------------------------------ geometry

function pointInRings(x: number, y: number, rings: number[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i];
      const yi = ring[i + 1];
      const xj = ring[j];
      const yj = ring[j + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

type Box = { minX: number; minY: number; maxX: number; maxY: number };
const boxes = new Map<string, Box>();

function boxOf(country: Country): Box {
  let box = boxes.get(country.id);
  if (!box) {
    box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const ring of country.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        box.minX = Math.min(box.minX, ring[i]);
        box.maxX = Math.max(box.maxX, ring[i]);
        box.minY = Math.min(box.minY, ring[i + 1]);
        box.maxY = Math.max(box.maxY, ring[i + 1]);
      }
    }
    boxes.set(country.id, box);
  }
  return box;
}

/** The country at a map position. `reach` (map units) lets a touch pick up small islands nearby. */
function countryAt(x: number, y: number, reach: number): Country | null {
  for (const country of COUNTRIES) {
    const box = boxOf(country);
    if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
    if (pointInRings(x, y, country.rings)) return country;
  }
  let best: Country | null = null;
  let bestDistance = reach;
  for (const country of COUNTRIES) {
    if (country.size > reach * 2) continue;
    const distance = Math.hypot(country.x - x, country.y - y);
    if (distance < bestDistance) {
      best = country;
      bestDistance = distance;
    }
  }
  return best;
}

/** Sample points inside a country, used to measure how much of it has been scratched. */
function makeCoverage(country: Country): Coverage | null {
  const box = boxOf(country);
  const step = Math.max(box.maxX - box.minX, box.maxY - box.minY) / 36;
  if (!(step > 0)) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = box.minY + step / 2; y < box.maxY; y += step) {
    for (let x = box.minX + step / 2; x < box.maxX; x += step) {
      if (pointInRings(x, y, country.rings)) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  // Too small to measure: the first touch scratches it off.
  if (xs.length < 4) return null;
  return { xs: Float32Array.from(xs), ys: Float32Array.from(ys), done: new Uint8Array(xs.length), scratched: 0 };
}

function markSegment(coverage: Coverage, a: Point, b: Point, radius: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const r2 = radius * radius;
  const { xs, ys, done } = coverage;
  for (let i = 0; i < xs.length; i++) {
    if (done[i]) continue;
    const px = xs[i] - a.x;
    const py = ys[i] - a.y;
    const t = lengthSquared > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared)) : 0;
    const ex = px - t * dx;
    const ey = py - t * dy;
    if (ex * ex + ey * ey <= r2) {
      done[i] = 1;
      coverage.scratched++;
    }
  }
}

const round1 = (value: number) => Math.round(value * 10) / 10;

// ------------------------------------------------------------------ drawing

const BaseLayer = memo(function BaseLayer(props: {
  visited: ReadonlySet<string>;
  /** Codes of partly scratched countries, joined with commas. They show their colour under the cover layer. */
  uncovered: string;
  palette: Palette;
  scheme: Scheme;
  /** Screen points per map unit, rounded to steps so this layer is not rebuilt on every frame of a zoom. */
  dotScale: number;
}) {
  const { visited, palette, scheme, dotScale } = props;
  const uncovered = new Set(props.uncovered.split(","));
  const land: React.ReactNode[] = [];
  const colored: React.ReactNode[] = [];
  const dots: React.ReactNode[] = [];
  for (const shape of SHAPES) {
    const key = shape.id || `${shape.x},${shape.y}`;
    const isVisited = shape.id !== "" && visited.has(shape.id);
    const showColor = isVisited || (shape.id !== "" && uncovered.has(shape.id));
    const color = visitedColor(palette, shape.continent, shape.shade, scheme);
    // Islands too small to have an outline are drawn as dots only. An empty path must not
    // be drawn at all: with a gradient fill it would paint the whole map.
    if (shape.d) {
      (showColor ? colored : land).push(
        <Path
          key={key}
          d={shape.d}
          fill={showColor ? color : "url(#foil)"}
          fillRule="evenodd"
          stroke={showColor ? palette.border : palette.landBorder}
          strokeWidth={showColor ? 0.5 : 0.7}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      );
    }
    const onScreen = shape.size * dotScale;
    if (shape.id !== "" && (isVisited ? onScreen < 3 : onScreen < 1.6)) {
      dots.push(
        <Circle
          key={`dot-${key}`}
          cx={shape.x}
          cy={shape.y}
          r={(isVisited ? 2.4 : 1.2) / dotScale}
          fill={isVisited ? color : palette.land[0]}
        />
      );
    }
  }
  return (
    <G>
      {land}
      {colored}
      {dots}
    </G>
  );
});

function Foil({ palette }: { palette: Palette }) {
  return (
    <LinearGradient id="foil" gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={MAP_WIDTH} y2={MAP_HEIGHT}>
      <Stop offset="0" stopColor={palette.land[0]} />
      <Stop offset="1" stopColor={palette.land[1]} />
    </LinearGradient>
  );
}

// ------------------------------------------------------------------ component

export function ScratchMap({ width, height, visited, scheme, onScratched, showHint = false }: Props) {
  const palette = PALETTES.gold[scheme];
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // Screen points per map unit when the whole map fits the screen.
  const base = Math.min(width / MAP_WIDTH, height / MAP_HEIGHT) || 1;

  const view = useRef<View2D>({ k: 1, ox: 0, oy: 0 });
  const strokes = useRef(new Map<string, Stroke[]>());
  const coverage = useRef(new Map<string, Coverage | null>());
  const origin = useRef<Point>({ x: 0, y: 0 });
  const container = useRef<React.ComponentRef<typeof View>>(null);
  const frame = useRef<number | null>(null);
  const label = useRef<string | null>(null);

  // Latest props for the gesture handlers, which are created once.
  const latest = useRef({ width, height, base, visited, onScratched });
  latest.current = { width, height, base, visited, onScratched };

  const scheduleRedraw = () => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      redraw();
    });
  };

  useEffect(
    () => () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
    },
    []
  );

  /** Keeps the map on screen: centred while it is smaller than the screen, edge to edge once it is larger. */
  const clamp = (next: View2D): View2D => {
    const { width: w, height: h, base: b } = latest.current;
    const k = Math.max(1, Math.min(MAX_ZOOM, next.k));
    const visibleW = w / (b * k);
    const visibleH = h / (b * k);
    const ox = visibleW >= MAP_WIDTH ? (MAP_WIDTH - visibleW) / 2 : Math.max(0, Math.min(MAP_WIDTH - visibleW, next.ox));
    const oy =
      visibleH >= MAP_HEIGHT ? (MAP_HEIGHT - visibleH) / 2 : Math.max(0, Math.min(MAP_HEIGHT - visibleH, next.oy));
    return { k, ox, oy };
  };

  // Fit again when the screen size changes, for example after rotating.
  useEffect(() => {
    view.current = clamp(view.current);
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  // A country that became visited (scratched here or switched on in the list) loses its
  // partial scratches. If it is switched off later, it gets a fresh gold cover.
  useEffect(() => {
    let changed = false;
    for (const code of [...strokes.current.keys()]) {
      if (visited.has(code)) {
        strokes.current.delete(code);
        coverage.current.delete(code);
        changed = true;
      }
    }
    if (changed) redraw();
  }, [visited]);

  const responder = useMemo(() => {
    type Mode =
      | { type: "idle" }
      | { type: "pending"; start: Point; time: number }
      | { type: "scratch"; country: Country; last: Point; radius: number; cover: Coverage | null }
      | { type: "transform"; distance: number; anchor: Point; k: number }
      | { type: "done" };
    let mode: Mode = { type: "idle" };

    const screenPoint = (touch: { pageX: number; pageY: number }): Point => ({
      x: touch.pageX - origin.current.x,
      y: touch.pageY - origin.current.y,
    });

    const toMap = (p: Point): Point => {
      const scale = latest.current.base * view.current.k;
      return { x: view.current.ox + p.x / scale, y: view.current.oy + p.y / scale };
    };

    const complete = (country: Country) => {
      strokes.current.delete(country.id);
      coverage.current.delete(country.id);
      label.current = null;
      mode = { type: "done" };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      latest.current.onScratched(country.id);
    };

    /** Starts scratching at a screen point. Only the country under this point can be scratched until the finger lifts. */
    const startScratch = (start: Point) => {
      const scale = latest.current.base * view.current.k;
      const at = toMap(start);
      const country = countryAt(at.x, at.y, BRUSH / 2 / scale);
      if (!country || latest.current.visited.has(country.id)) {
        mode = { type: "done" };
        return;
      }
      if (!coverage.current.has(country.id)) coverage.current.set(country.id, makeCoverage(country));
      const cover = coverage.current.get(country.id) ?? null;
      if (!cover) {
        complete(country);
        scheduleRedraw();
        return;
      }
      const list = strokes.current.get(country.id) ?? [];
      // "M x y L x y" with the same point draws a round dot, so a tap leaves a mark too.
      list.push({ d: `M${round1(at.x)} ${round1(at.y)}L${round1(at.x)} ${round1(at.y)}`, width: BRUSH / scale });
      strokes.current.set(country.id, list);
      mode = { type: "scratch", country, last: at, radius: BRUSH / 2 / scale, cover };
      scratchTo(start);
    };

    const scratchTo = (p: Point) => {
      if (mode.type !== "scratch") return;
      const { country, cover, last, radius } = mode;
      const at = toMap(p);
      const list = strokes.current.get(country.id);
      if (list && list.length > 0) list[list.length - 1].d += `L${round1(at.x)} ${round1(at.y)}`;
      mode.last = at;
      if (cover) {
        markSegment(cover, last, at, radius);
        const share = cover.scratched / cover.xs.length;
        label.current = `${country.flag} ${country.name} · ${Math.round((share / THRESHOLD) * 100)}%`;
        if (share >= THRESHOLD) complete(country);
      }
      scheduleRedraw();
    };

    const startTransform = (a: Point, b: Point) => {
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      mode = {
        type: "transform",
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        anchor: toMap(middle),
        k: view.current.k,
      };
      label.current = null;
    };

    const onTouch = (event: GestureResponderEvent) => {
      const touches = event.nativeEvent.touches;
      if (touches.length >= 2) {
        const a = screenPoint(touches[0]);
        const b = screenPoint(touches[1]);
        if (mode.type !== "transform") startTransform(a, b);
        if (mode.type !== "transform") return;
        // Keep the map position that was between the fingers at the start between the fingers now.
        const k = Math.max(1, Math.min(MAX_ZOOM, (mode.k * Math.hypot(a.x - b.x, a.y - b.y)) / mode.distance));
        const scale = latest.current.base * k;
        view.current = clamp({
          k,
          ox: mode.anchor.x - (a.x + b.x) / 2 / scale,
          oy: mode.anchor.y - (a.y + b.y) / 2 / scale,
        });
        scheduleRedraw();
        return;
      }
      if (touches.length !== 1) return;
      const p = screenPoint(touches[0]);
      if (mode.type === "idle") {
        mode = { type: "pending", start: p, time: Date.now() };
      } else if (mode.type === "pending") {
        const moved = Math.hypot(p.x - mode.start.x, p.y - mode.start.y);
        if (moved > START_DISTANCE || Date.now() - mode.time > START_DELAY) {
          startScratch(mode.start);
          scratchTo(p);
        }
      } else if (mode.type === "scratch") {
        scratchTo(p);
      } else if (mode.type === "transform") {
        // One finger lifted after a pinch. Wait for the other one before doing anything else.
        mode = { type: "done" };
      }
    };

    const onEnd = () => {
      // A short tap never left "pending". Scratch a dot where it landed.
      if (mode.type === "pending") startScratch(mode.start);
      mode = { type: "idle" };
      label.current = null;
      scheduleRedraw();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        // The map can move on screen (full screen, rotation), so check where it is at each touch.
        container.current?.measureInWindow((x: number, y: number) => {
          origin.current = { x, y };
        });
        onTouch(event);
      },
      onPanResponderStart: onTouch,
      onPanResponderMove: onTouch,
      onPanResponderRelease: onEnd,
      onPanResponderTerminate: onEnd,
    });
    // The handlers read everything through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { k, ox, oy } = view.current;
  const scale = base * k;
  const viewBox = `${ox} ${oy} ${width / scale} ${height / scale}`;
  // Rebuild the dots only when the zoom has roughly doubled or halved.
  const dotScale = base * Math.pow(2, Math.round(Math.log2(k)));
  const partly = [...strokes.current.keys()];

  return (
    <View
      ref={container}
      style={[styles.container, { width, height, backgroundColor: palette.background }]}
      onLayout={() => {
        container.current?.measureInWindow((x: number, y: number) => {
          origin.current = { x, y };
        });
      }}
      {...responder.panHandlers}
    >
      <Svg width={width} height={height} viewBox={viewBox} pointerEvents="none">
        <Defs>
          <Foil palette={palette} />
        </Defs>
        <BaseLayer
          visited={visited}
          uncovered={partly.join(",")}
          palette={palette}
          scheme={scheme}
          dotScale={dotScale}
        />
      </Svg>

      {partly.length > 0 ? (
        <Svg width={width} height={height} viewBox={viewBox} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <Foil palette={palette} />
            {partly.map((code) => (
              <Mask
                key={code}
                id={`scratch-${code}`}
                maskUnits="userSpaceOnUse"
                x={0}
                y={0}
                width={MAP_WIDTH}
                height={MAP_HEIGHT}
              >
                <Rect x={0} y={0} width={MAP_WIDTH} height={MAP_HEIGHT} fill="white" />
                {(strokes.current.get(code) ?? []).map((stroke, index) => (
                  <Path
                    key={index}
                    d={stroke.d}
                    stroke="black"
                    strokeWidth={stroke.width}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                ))}
              </Mask>
            ))}
          </Defs>
          {partly.map((code) => {
            const country = COUNTRIES.find((c) => c.id === code);
            return country && country.d ? (
              <Path
                key={code}
                d={country.d}
                fill="url(#foil)"
                fillRule="evenodd"
                stroke={palette.landBorder}
                strokeWidth={0.7}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                mask={`url(#scratch-${code})`}
              />
            ) : null;
          })}
        </Svg>
      ) : null}

      {label.current || showHint ? (
        <View style={styles.overlay} pointerEvents="none">
          <Text style={[styles.pill, { color: palette.text, backgroundColor: palette.background }]}>
            {label.current ?? "Scratch with one finger · Zoom and move with two"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: "hidden" },
  overlay: { position: "absolute", left: 0, right: 0, bottom: 12, alignItems: "center" },
  pill: {
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    overflow: "hidden",
    opacity: 0.92,
  },
});
