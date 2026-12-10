import * as Haptics from "expo-haptics";
import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  Pressable,
  SectionList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import config from "../config.json";
import { hsbToHex, PALETTES, visitedHSB, type ContinentId } from "./mapStyle";
import { Paywall } from "./Paywall";
import { ScratchMap } from "./ScratchMap";
import { useTheme, type Theme } from "./theme";
import { useEntitlement, useVisited } from "./useStore";
import { MAP_HEIGHT, MAP_WIDTH, normalize, SECTIONS, TOTAL, type Country, type Section } from "./world";

export default function App() {
  return (
    <SafeAreaProvider>
      <Home />
    </SafeAreaProvider>
  );
}

/** Asks iOS for an orientation. iOS may refuse (for example on iPad), and the layout works either way. */
function setOrientation(lock: ScreenOrientation.OrientationLock) {
  ScreenOrientation.lockAsync(lock).catch(() => {});
}

function Home() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { visited, toggle } = useVisited();
  const entitlement = useEntitlement();
  const [query, setQuery] = useState("");
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  // Continent groups start closed.
  const [open, setOpen] = useState<ReadonlySet<ContinentId>>(() => new Set());

  useEffect(() => {
    setOrientation(
      fullScreen ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP
    );
  }, [fullScreen]);

  const onScratched = useCallback((code: string) => toggle(code, true), [toggle]);

  const onToggle = useCallback(
    (code: string, value: boolean) => {
      Haptics.selectionAsync().catch(() => {});
      toggle(code, value);
    },
    [toggle]
  );

  const toggleGroup = useCallback((id: ContinentId) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const searching = normalize(query) !== "";

  // A closed group keeps its header and shows no rows. Searching shows every match.
  const sections = useMemo(() => {
    const key = normalize(query);
    if (key) {
      return SECTIONS.map((section) => ({
        ...section,
        total: section.data.length,
        all: section.data,
        data: section.data.filter((c) => c.searchKey.includes(key) || c.id.toLowerCase() === key),
      })).filter((section) => section.data.length > 0);
    }
    return SECTIONS.map((section) => ({
      ...section,
      total: section.data.length,
      all: section.data,
      data: open.has(section.id) ? section.data : [],
    }));
  }, [query, open]);

  const percent = Math.round((visited.size / TOTAL) * 100);
  const palette = PALETTES.gold[theme.scheme];

  // Inline, the map is as wide as the screen and exactly as tall as the world needs.
  const inlineHeight = Math.min((window.width * MAP_HEIGHT) / MAP_WIDTH, window.height * 0.55);

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: fullScreen ? palette.background : theme.background, paddingTop: fullScreen ? 0 : insets.top },
      ]}
    >
      <StatusBar style="auto" hidden={fullScreen} />

      {fullScreen ? null : (
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>{config.name}</Text>
            <Text style={[styles.subtitle, { color: theme.subtext }]}>
              {visited.size} of {TOTAL} places · {percent}% of the world
            </Text>
          </View>
          <Pressable
            onPress={() => setPaywallOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={entitlement.active ? "Widget is on" : "Get the widget"}
            style={[styles.widgetButton, { backgroundColor: entitlement.active ? theme.field : theme.accent }]}
          >
            <Text style={[styles.widgetButtonText, { color: entitlement.active ? theme.text : theme.onAccent }]}>
              {entitlement.owned ? "Widget on" : entitlement.active ? "Free trial" : "Get widget"}
            </Text>
          </Pressable>
        </View>
      )}

      {/* The map stays mounted when it goes full screen, so zoom and half-finished scratches are kept. */}
      <View
        style={fullScreen ? styles.mapFull : { height: inlineHeight }}
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          setMapSize({ width: w, height: h });
        }}
      >
        {mapSize.width > 0 ? (
          <ScratchMap
            width={mapSize.width}
            height={mapSize.height}
            visited={visited}
            scheme={theme.scheme}
            onScratched={onScratched}
            showHint={fullScreen}
          />
        ) : null}
        <Pressable
          onPress={() => setFullScreen((value) => !value)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={fullScreen ? "Close full screen map" : "Open map in full screen"}
          style={[
            styles.mapButton,
            { backgroundColor: palette.background, borderColor: palette.landBorder },
            fullScreen
              ? { top: Math.max(insets.top, 12), right: Math.max(insets.right, 12) }
              : { bottom: 10, right: 10 },
          ]}
        >
          <Text style={[styles.mapButtonText, { color: palette.text }]}>{fullScreen ? "✕" : "⤢"}</Text>
        </Pressable>
      </View>

      {fullScreen ? null : (
        <>
          <View style={styles.searchWrap}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search countries"
              placeholderTextColor={theme.subtext}
              clearButtonMode="while-editing"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              style={[styles.search, { backgroundColor: theme.field, color: theme.text }]}
            />
          </View>

          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            extraData={visited}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            initialNumToRender={16}
            stickySectionHeadersEnabled
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.subtext }]}>No country matches “{query.trim()}”.</Text>
            }
            renderSectionHeader={({ section }) => (
              <GroupHeader
                id={section.id}
                title={section.title}
                countries={section.all}
                visited={visited}
                open={searching || open.has(section.id)}
                // While searching, every match is shown and the groups cannot be closed.
                onPress={searching ? undefined : toggleGroup}
                theme={theme}
              />
            )}
            renderItem={({ item }) => (
              <Row country={item} value={visited.has(item.id)} onToggle={onToggle} theme={theme} />
            )}
          />
        </>
      )}

      <Paywall
        visible={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        visited={visited}
        entitlement={entitlement}
      />
    </View>
  );
}

function GroupHeader(props: {
  id: Section["id"];
  title: string;
  countries: Country[];
  visited: ReadonlySet<string>;
  open: boolean;
  onPress?: (id: Section["id"]) => void;
  theme: Theme;
}) {
  const { id, title, countries, visited, open, onPress, theme } = props;
  const count = countries.reduce((sum, c) => sum + (visited.has(c.id) ? 1 : 0), 0);
  const color = hsbToHex(visitedHSB(id, 4, theme.scheme));
  return (
    <Pressable
      onPress={onPress ? () => onPress(id) : undefined}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}, ${count} of ${countries.length} visited`}
      style={[styles.groupHeader, { backgroundColor: theme.background, borderBottomColor: theme.separator }]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.groupTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.groupCount, { color: theme.subtext }]}>
        {count}/{countries.length}
      </Text>
      <Text style={[styles.chevron, { color: theme.subtext }]}>{open ? "▾" : "▸"}</Text>
    </Pressable>
  );
}

const Row = memo(function Row(props: {
  country: Country;
  value: boolean;
  onToggle: (code: string, value: boolean) => void;
  theme: Theme;
}) {
  const { country, value, onToggle, theme } = props;
  const color = hsbToHex(visitedHSB(country.continent, country.shade, theme.scheme));
  return (
    <View style={[styles.row, { borderBottomColor: theme.separator }]}>
      <Text style={styles.flag}>{country.flag}</Text>
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
        {country.name}
      </Text>
      <Switch
        value={value}
        onValueChange={(next) => onToggle(country.id, next)}
        trackColor={{ true: color }}
        accessibilityLabel={country.name}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  title: { fontSize: 26, fontWeight: "700" },
  subtitle: { fontSize: 14, marginTop: 2 },
  widgetButton: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  widgetButtonText: { fontSize: 15, fontWeight: "600" },
  mapFull: { flex: 1 },
  mapButton: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.92,
  },
  mapButtonText: { fontSize: 20, fontWeight: "600" },
  searchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
  search: { height: 40, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingHorizontal: 16,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  groupTitle: { flex: 1, fontSize: 17, fontWeight: "700" },
  groupCount: { fontSize: 15, fontVariant: ["tabular-nums"] },
  chevron: { fontSize: 16, width: 18, textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flag: { fontSize: 26, width: 34, textAlign: "center" },
  name: { flex: 1, fontSize: 17 },
  empty: { textAlign: "center", padding: 32, fontSize: 15 },
});
