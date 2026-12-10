# Scratch Off Map

An iOS app with a large Home Screen widget that shows a world map of the places you have visited.
Unvisited land is gold. Visited countries get one colour per continent.

- **App** (React Native, Expo SDK 58): a searchable list of countries grouped by continent, each with a flag and a switch, plus a purchase screen.
- **Widget** (Swift, WidgetKit): medium (the map alone), large and extra large (map plus counts per continent). The layout follows the size; there is no setting for it. Three styles (Scratch Gold, Atlas, Minimal), each in light and dark, and all of them work on tinted and clear Home Screens.
- **Purchase** (StoreKit 2): the app is free. The widget works during a 3-day free trial, then a one-time purchase unlocks it for good. No subscription.
- **Storage**: on the device, shared with the widget through an app group, and synced through iCloud key-value storage. No server and no account.

## Layout

| Path | What it is |
| --- | --- |
| `config.json` | App name, bundle identifier, trial length, legal links |
| `app.config.js` | Expo config. App group and iCloud entitlements are derived from the bundle identifier |
| `src/` | App screens (`App.tsx`, `Paywall.tsx`), map preview, palette |
| `modules/scratch-map-native/` | Swift module: visited list, iCloud sync, purchases |
| `targets/widget/` | The widget (Swift). Linked into Xcode by `@bacons/apple-targets` |
| `scripts/build-map.mjs` | Builds `assets/world.json` and `targets/widget/WorldData.swift` from Natural Earth |

The palette exists twice: `src/mapStyle.ts` (app) and `targets/widget/MapStyle.swift` (widget). Change both together.

## Setup, GitHub, EAS and TestFlight

See [HANDOFF.md](HANDOFF.md).

The screens also open in Expo Go (`npx expo start`), with the list kept in memory only. The widget and purchases need a real build.

## Before release

1. **App Store Connect**: create the app, then two in-app purchases, both of type Non-Consumable:
   - `<bundle id>.trial`, price free (tier 0), reference and display name "3-Day Trial". Apple requires this name pattern for trials of non-subscription apps (App Store Review Guideline 3.1.1).
   - `<bundle id>.unlock`, your price, display name for example "Unlock Widget".

   The trial runs from the moment the free purchase is made and is tied to the Apple Account, so reinstalling does not restart it. To change its length, change `trialDays` in `config.json` and the name of the trial purchase together.
2. **Privacy policy**: replace `privacyPolicyUrl` in `config.json`.
3. **Capabilities**: EAS registers the app group and iCloud capability on the first build. If you sign by hand in Xcode, enable App Groups (app and widget) and iCloud > Key-value storage (app).
   Release builds must use the `production` profile. The `testflight` profile adds a link that unlocks the widget without paying.
4. **Name**: the app is called "Scratch Off Map" (set in `config.json`). "Scratch Map" on its own is a registered trademark of Luckies of London, so keep that exact pair of words out of the name, subtitle and keyword field.
5. **Icon**: `assets/icon.png` is a generated placeholder.

## Map data

Natural Earth 1:50m (public domain). 242 selectable countries and territories.

- Crimea is drawn as part of Ukraine, Northern Cyprus as part of Cyprus and Somaliland as part of Somalia, following the UN member list.
- French Guiana, Guadeloupe, Martinique, Réunion and Mayotte are separate entries, split from France in `scripts/build-map.mjs`.
- Places too small to see get a dot.

To rebuild after changing the script: `npm run build-map`.
