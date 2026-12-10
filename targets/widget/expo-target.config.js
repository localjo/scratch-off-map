/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "widget",
  name: "ScratchMapWidget",
  displayName: "Scratch Map",
  // The Swift code finds the app group by removing ".widget" from this identifier.
  bundleIdentifier: ".widget",
  deploymentTarget: "17.0",
  frameworks: ["SwiftUI", "WidgetKit", "AppIntents", "StoreKit"],
  colors: {
    $accent: "#E0A82E",
    $widgetBackground: { light: "#FBF5E6", dark: "#15161A" },
  },
  entitlements: {
    "com.apple.security.application-groups": config.ios.entitlements["com.apple.security.application-groups"],
  },
});
