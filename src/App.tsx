import * as Haptics from "expo-haptics";
import { StatusBar } from "expo-status-bar";
import { memo, useCallback, useMemo, useState } from "react";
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
import { MapPreview } from "./MapPreview";
import { hsbToHex, visitedHSB } from "./mapStyle";
import { Paywall } from "./Paywall";
import { ScratchMap } from "./ScratchMap";
import { useTheme, type Theme } from "./theme";
import { useEntitlement, useVisited } from "./useStore";
import { normalize, SECTIONS, TOTAL, type Country, type Section } from "./world";

export default function App() {
  return (
    <SafeAreaProvider>
      <Home />
    </SafeAreaProvider>
  );
}

function Home() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { visited, toggle } = useVisited();
  const entitlement = useEntitlement();
  const [query, setQuery] = useState("");
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [screen, setScreen] = useState<"list" | "map">("list");
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });

  const onScratched = useCallback((code: string) => toggle(code, true), [toggle]);

  const sections = useMemo(() => {
    const key = normalize(query);
    if (!key) return SECTIONS;
    return SECTIONS.map((section) => ({
      ...section,
      data: section.data.filter((c) => c.searchKey.includes(key) || c.id.toLowerCase() === key),
    })).filter((section) => section.data.length > 0);
  }, [query]);

  const onToggle = useCallback(
    (code: string, value: boolean) => {
      Haptics.selectionAsync().catch(() => {});
      toggle(code, value);
    },
    [toggle]
  );

  const percent = Math.round((visited.size / TOTAL) * 100);
  const mapWidth = Math.min(width, 700) - 32;

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <StatusBar style="auto" />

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

      <View style={[styles.segments, { backgroundColor: theme.field }]}>
        {(["list", "map"] as const).map((id) => (
          <Pressable
            key={id}
            onPress={() => setScreen(id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: screen === id }}
            style={[styles.segment, screen === id && { backgroundColor: theme.card }]}
          >
            <Text style={[styles.segmentText, { color: screen === id ? theme.text : theme.subtext }]}>
              {id === "list" ? "List" : "Scratch map"}
            </Text>
          </Pressable>
        ))}
      </View>

      {screen === "map" ? (
        <View
          style={styles.mapScreen}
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
            />
          ) : null}
        </View>
      ) : (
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
          ListHeaderComponent={
            query ? undefined : (
              <View style={styles.mapWrap}>
                <MapPreview visited={visited} scheme={theme.scheme} width={mapWidth} />
              </View>
            )
          }
          ListEmptyComponent={
            <Text style={[styles.empty, { color: theme.subtext }]}>No country matches “{query.trim()}”.</Text>
          }
          renderSectionHeader={({ section }) => (
            <SectionHeader section={section as Section} visited={visited} theme={theme} />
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

function SectionHeader(props: { section: Section; visited: ReadonlySet<string>; theme: Theme }) {
  const { section, visited, theme } = props;
  const count = section.data.reduce((sum, c) => sum + (visited.has(c.id) ? 1 : 0), 0);
  const color = hsbToHex(visitedHSB(section.id, 4, theme.scheme));
  return (
    <View style={[styles.sectionHeader, { backgroundColor: theme.background, borderBottomColor: theme.separator }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.sectionTitle, { color: theme.text }]}>{section.title}</Text>
      <Text style={[styles.sectionCount, { color: theme.subtext }]}>
        {count}/{section.data.length}
      </Text>
    </View>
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
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  title: { fontSize: 26, fontWeight: "700" },
  subtitle: { fontSize: 14, marginTop: 2 },
  widgetButton: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  widgetButtonText: { fontSize: 15, fontWeight: "600" },
  segments: { flexDirection: "row", marginHorizontal: 16, marginTop: 10, borderRadius: 10, padding: 2 },
  segment: { flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: "center" },
  segmentText: { fontSize: 14, fontWeight: "600" },
  mapScreen: { flex: 1, marginTop: 10 },
  searchWrap: { paddingHorizontal: 16, paddingVertical: 10 },
  search: { height: 40, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  mapWrap: { alignItems: "center", paddingBottom: 8 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: "700" },
  sectionCount: { fontSize: 14, fontVariant: ["tabular-nums"] },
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
