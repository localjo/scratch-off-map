import { memo } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { PALETTES, visitedColor, type MapStyleId, type Scheme } from "./mapStyle";
import { MAP_HEIGHT, MAP_WIDTH, SHAPES } from "./world";

const Shape = memo(function Shape(props: { d: string; fill: string; stroke: string; strokeWidth: number }) {
  // Islands too small to have an outline are drawn as dots only. An empty path must not
  // be drawn at all: with a gradient fill it would paint the whole map.
  if (!props.d) return null;
  return (
    <Path
      d={props.d}
      fill={props.fill}
      fillRule="evenodd"
      stroke={props.stroke}
      strokeWidth={props.strokeWidth}
      strokeLinejoin="round"
    />
  );
});

type Props = {
  visited: ReadonlySet<string>;
  scheme: Scheme;
  style?: MapStyleId;
  /** Width on screen in points. Used to keep borders and dots the same size as in the widget. */
  width: number;
};

/** The same map that the widget draws, for use inside the app. */
export const MapPreview = memo(function MapPreview({ visited, scheme, style = "gold", width }: Props) {
  const palette = PALETTES[style][scheme];
  const unit = MAP_WIDTH / width; // map units per point
  const pad = 12 * unit;
  const strokeWidth = 0.35 * unit;

  const land: React.ReactNode[] = [];
  const colored: React.ReactNode[] = [];
  const dots: React.ReactNode[] = [];

  for (const shape of SHAPES) {
    const key = shape.id || shape.name || `${shape.x},${shape.y}`;
    const isVisited = shape.id !== "" && visited.has(shape.id);
    const fill = isVisited ? visitedColor(palette, shape.continent, shape.shade, scheme) : "url(#foil)";
    (isVisited ? colored : land).push(
      <Shape
        key={key}
        d={shape.d}
        fill={fill}
        stroke={isVisited ? palette.border : palette.landBorder}
        strokeWidth={isVisited ? strokeWidth : strokeWidth * 1.4}
      />
    );
    const onScreen = shape.size / unit;
    if (isVisited ? onScreen < 2.2 : onScreen < 1.2 && shape.id !== "") {
      dots.push(
        <Circle
          key={`dot-${key}`}
          cx={shape.x}
          cy={shape.y}
          r={(isVisited ? 1.8 : 0.7) * unit}
          fill={isVisited ? fill : palette.land[0]}
        />
      );
    }
  }

  return (
    <View style={{ width, borderRadius: 18, overflow: "hidden" }}>
      <Svg
        width={width}
        height={(width * (MAP_HEIGHT + pad * 2)) / (MAP_WIDTH + pad * 2)}
        viewBox={`${-pad} ${-pad} ${MAP_WIDTH + pad * 2} ${MAP_HEIGHT + pad * 2}`}
      >
        <Defs>
          <LinearGradient id="foil" gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={MAP_WIDTH} y2={MAP_HEIGHT}>
            <Stop offset="0" stopColor={palette.land[0]} />
            <Stop offset="1" stopColor={palette.land[1]} />
          </LinearGradient>
        </Defs>
        <Rect x={-pad} y={-pad} width={MAP_WIDTH + pad * 2} height={MAP_HEIGHT + pad * 2} fill={palette.background} />
        {land}
        {colored}
        {dots}
      </Svg>
    </View>
  );
});
