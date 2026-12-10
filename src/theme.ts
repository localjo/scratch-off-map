import { useColorScheme } from "react-native";
import type { Scheme } from "./mapStyle";

export type Theme = {
  scheme: Scheme;
  background: string;
  card: string;
  text: string;
  subtext: string;
  separator: string;
  field: string;
  accent: string;
  onAccent: string;
};

const light: Theme = {
  scheme: "light",
  background: "#F6F2E8",
  card: "#FFFFFF",
  text: "#1B1A17",
  subtext: "#6F6A5E",
  separator: "#E4DFD2",
  field: "#ECE7DA",
  accent: "#C98F1D",
  onAccent: "#FFFFFF",
};

const dark: Theme = {
  scheme: "dark",
  background: "#0E0F12",
  card: "#1A1B20",
  text: "#F5F1E6",
  subtext: "#9C978A",
  separator: "#2A2B31",
  field: "#22232A",
  accent: "#E9B949",
  onAccent: "#1B1503",
};

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
