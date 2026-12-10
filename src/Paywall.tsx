import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import config from "../config.json";
import { MapPreview } from "./MapPreview";
import * as Native from "./native";
import type { Product } from "./native";
import { useTheme, type Theme } from "./theme";
import type { Entitlement } from "./useStore";

type Props = {
  visible: boolean;
  onClose: () => void;
  visited: ReadonlySet<string>;
  entitlement: Entitlement;
};

const SAMPLE = new Set("US CA MX CR CO PE BR AR GB IE FR ES PT DE NL IT CH AT HU GR SE NO IS MA EG KE ZA TR AE IN TH VN ID JP KR AU NZ".split(" "));

function timeLeft(until: number): string {
  const hours = Math.max(1, Math.ceil((until - Date.now()) / 3_600_000));
  if (hours <= 24) return hours === 1 ? "1 hour" : `${hours} hours`;
  const days = Math.ceil(hours / 24);
  return `${days} days`;
}

export function Paywall({ visible, onClose, visited, entitlement }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const { unlockId, trialId, trialDays, owned, active, trialEnded, trialEndsAt } = entitlement;
  const inTrial = active && !owned;
  const trialAvailable = !owned && trialEndsAt === 0;

  const load = useCallback(() => {
    setProducts(null);
    Native.getProducts([unlockId, trialId]).then(setProducts, () => setProducts([]));
  }, [unlockId, trialId]);

  useEffect(() => {
    if (visible) {
      setMessage(null);
      load();
    }
  }, [visible, load]);

  const unlock = products?.find((p) => p.id === unlockId) ?? null;
  const trial = products?.find((p) => p.id === trialId) ?? null;

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage(await action());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const buy = (id: string) =>
    run(async () => {
      const result = await Native.purchase(id);
      return result === "pending" ? "Your purchase is waiting for approval." : null;
    });

  const restore = () =>
    run(async () => {
      const status = await Native.restore();
      return status.owned ? null : "No purchase was found for this Apple Account.";
    });

  // Show the person's own map once they have marked a few places.
  const previewVisited = visited.size >= 3 ? visited : SAMPLE;
  const mapWidth = Math.min(width, 560) - 40;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
            <Text style={[styles.close, { color: theme.accent }]}>Close</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.heading, { color: theme.text }]}>
            {owned
              ? "Your widget is unlocked"
              : inTrial
                ? `Your free trial ends in ${timeLeft(trialEndsAt)}`
                : trialEnded
                  ? "Your free trial has ended"
                  : "Your map on your Home Screen"}
          </Text>
          <Text style={[styles.lead, { color: theme.subtext }]}>
            {active
              ? "Add the widget to your Home Screen. It updates each time you change your list."
              : "A widget that shows every place you have visited. Gold for the places still to see, one colour for each continent you have explored."}
          </Text>

          <View style={styles.preview}>
            <MapPreview visited={previewVisited} scheme={theme.scheme} width={mapWidth} />
          </View>

          {active ? (
            <HowToAdd theme={theme} />
          ) : (
            <>
              <Bullet theme={theme} text="Medium and large widgets on iPhone, extra large on iPad" />
              <Bullet theme={theme} text="Three map styles, in light, dark and tinted Home Screens" />
              <Bullet theme={theme} text="Pay once. No subscription." />
            </>
          )}

          {owned ? null : products === null ? (
            <ActivityIndicator style={styles.loading} color={theme.accent} />
          ) : !unlock ? (
            <View style={styles.unavailable}>
              <Text style={[styles.lead, { color: theme.subtext }]}>
                The purchase is not available at the moment. Check your connection and try again.
              </Text>
              <Pressable onPress={load} accessibilityRole="button">
                <Text style={[styles.link, { color: theme.accent }]}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {trialAvailable && trial ? (
                <Button
                  theme={theme}
                  busy={busy}
                  label={`Try free for ${trialDays} days`}
                  onPress={() => buy(trial.id)}
                />
              ) : null}
              <Button
                theme={theme}
                busy={busy}
                secondary={trialAvailable && trial != null}
                label={`Unlock forever for ${unlock.displayPrice}`}
                onPress={() => buy(unlock.id)}
              />
              <Text style={[styles.terms, { color: theme.subtext }]}>
                {trialAvailable && trial
                  ? `The trial is free and ends by itself after ${trialDays} days. Nothing is charged unless you choose to unlock. `
                  : ""}
                Unlocking is a one-time purchase of {unlock.displayPrice}. It is linked to your Apple Account and
                works on all your devices.
              </Text>
            </>
          )}

          {message ? <Text style={[styles.message, { color: theme.text }]}>{message}</Text> : null}

          <View style={styles.links}>
            {owned ? null : (
              <Pressable onPress={restore} disabled={busy} accessibilityRole="button">
                <Text style={[styles.link, { color: theme.accent }]}>Restore purchases</Text>
              </Pressable>
            )}
            <Pressable onPress={() => Linking.openURL(config.termsUrl)} accessibilityRole="link">
              <Text style={[styles.link, { color: theme.accent }]}>Terms of use</Text>
            </Pressable>
            <Pressable onPress={() => Linking.openURL(config.privacyPolicyUrl)} accessibilityRole="link">
              <Text style={[styles.link, { color: theme.accent }]}>Privacy policy</Text>
            </Pressable>
          </View>

          {__DEV__ || process.env.EXPO_PUBLIC_TEST_UNLOCK === "1" ? (
            <Pressable
              onPress={() => Native.debugUnlock(active ? 0 : 24)}
              style={styles.dev}
              accessibilityRole="button"
            >
              <Text style={[styles.link, { color: theme.subtext }]}>
                {active ? "Test build: remove the test unlock" : "Test build: unlock the widget for 24 hours"}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function Bullet({ theme, text }: { theme: Theme; text: string }) {
  return (
    <View style={styles.bullet}>
      <Text style={[styles.bulletMark, { color: theme.accent }]}>✓</Text>
      <Text style={[styles.bulletText, { color: theme.text }]}>{text}</Text>
    </View>
  );
}

function Button(props: { theme: Theme; label: string; onPress: () => void; busy: boolean; secondary?: boolean }) {
  const { theme, label, onPress, busy, secondary } = props;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={[
        styles.cta,
        secondary
          ? { backgroundColor: "transparent", borderWidth: 2, borderColor: theme.accent }
          : { backgroundColor: theme.accent },
        { opacity: busy ? 0.6 : 1 },
      ]}
    >
      <Text style={[styles.ctaText, { color: secondary ? theme.accent : theme.onAccent }]}>{label}</Text>
    </Pressable>
  );
}

function HowToAdd({ theme }: { theme: Theme }) {
  const steps = [
    "Touch and hold an empty area of your Home Screen.",
    "Tap Edit, then Add Widget.",
    `Search for ${config.name} and choose a size. Medium shows the map alone. Large adds your counts for each continent.`,
    "To change the style, touch and hold the widget and tap Edit Widget.",
  ];
  return (
    <View style={[styles.steps, { backgroundColor: theme.card }]}>
      {steps.map((step, index) => (
        <View key={step} style={styles.bullet}>
          <Text style={[styles.bulletMark, { color: theme.accent }]}>{index + 1}</Text>
          <Text style={[styles.bulletText, { color: theme.text }]}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  topBar: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 20, paddingTop: 16 },
  close: { fontSize: 17, fontWeight: "600" },
  content: { padding: 20, paddingBottom: 48, maxWidth: 560, width: "100%", alignSelf: "center" },
  heading: { fontSize: 28, fontWeight: "700" },
  lead: { fontSize: 16, lineHeight: 22, marginTop: 8 },
  preview: { alignItems: "center", marginVertical: 20 },
  bullet: { flexDirection: "row", gap: 10, paddingVertical: 5 },
  bulletMark: { fontSize: 16, fontWeight: "700", width: 18, textAlign: "center" },
  bulletText: { flex: 1, fontSize: 16, lineHeight: 22 },
  loading: { marginVertical: 32 },
  unavailable: { marginTop: 16, gap: 8 },
  cta: { height: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 16 },
  ctaText: { fontSize: 18, fontWeight: "700" },
  terms: { fontSize: 12, lineHeight: 17, marginTop: 12 },
  message: { fontSize: 15, marginTop: 16, textAlign: "center" },
  links: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 20, marginTop: 24 },
  link: { fontSize: 15, fontWeight: "500" },
  steps: { borderRadius: 14, padding: 14 },
  dev: { marginTop: 24, alignItems: "center" },
});
