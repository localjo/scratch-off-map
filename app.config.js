// Identifiers live in config.json. The app group and iCloud container are derived
// from the bundle identifier, and the Swift code derives them the same way.
const {
  name: NAME,
  bundleId: BUNDLE_ID,
  appleTeamId: APPLE_TEAM_ID,
  easProjectId: EAS_PROJECT_ID,
  trialDays: TRIAL_DAYS,
} = require("./config.json");

// Test builds (the "testflight" profile in eas.json) show a link on the purchase screen
// that unlocks the widget without a purchase. App Store builds never have it.
const TEST_UNLOCK = process.env.EXPO_PUBLIC_TEST_UNLOCK === "1";
const APP_GROUP = `group.${BUNDLE_ID}`;

/** @type {import('expo/config').ExpoConfig} */
module.exports = {
  name: NAME,
  slug: "scratch-map",
  owner: "localjo",
  version: "1.0.0",
  // Portrait by default. The full screen map switches to landscape (see src/App.tsx).
  orientation: "default",
  icon: "./assets/icon.png",
  scheme: "scratchmap",
  userInterfaceStyle: "automatic",
  platforms: ["ios"],
  ios: {
    bundleIdentifier: BUNDLE_ID,
    deploymentTarget: "17.0",
    supportsTablet: true,
    requireFullScreen: true, // needed for the orientation lock on iPad
    ...(APPLE_TEAM_ID ? { appleTeamId: APPLE_TEAM_ID } : {}),
    config: { usesNonExemptEncryption: false },
    // Read by the Swift module. Must match the free "N-Day Trial" in-app purchase.
    infoPlist: { ScratchMapTrialDays: TRIAL_DAYS, ScratchMapTestUnlock: TEST_UNLOCK },
    entitlements: {
      "com.apple.security.application-groups": [APP_GROUP],
      // iCloud key-value storage: keeps the visited list across devices and reinstalls
      "com.apple.developer.ubiquity-kvstore-identifier": `$(TeamIdentifierPrefix)${BUNDLE_ID}`,
    },
  },
  plugins: ["@bacons/apple-targets", ["expo-screen-orientation", { initialOrientation: "PORTRAIT_UP" }]],
  ...(EAS_PROJECT_ID ? { extra: { eas: { projectId: EAS_PROJECT_ID } } } : {}),
};
