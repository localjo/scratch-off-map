# Scratch Off Map: setup, GitHub, EAS and TestFlight

Same route as the isochrone app, with two additions: a GitHub repo for automatic builds, and a widget, which gives Apple signing one more target.

Run everything from the project folder on your Mac.

## 1. Unpack and commit

```sh
unzip scratch-map.zip && cd scratch-map
npm install
git init && git add -A && git commit -m "Scratch Off Map v1"
```

## 2. Fill in `config.json`

- `appleTeamId`: your 10-character Team ID, from https://developer.apple.com/account under Membership details.
- `bundleId`: `com.d5n5.scratchmap`. It cannot change after the first upload to Apple. The widget, app group and in-app purchase IDs are all derived from it.
- `name`: "Scratch Off Map".

## 3. Create the Expo project

```sh
npx eas-cli@latest login     # Expo account: localjo
npx eas-cli@latest init
```

This project uses `app.config.js`, so `init` cannot write the project ID itself. It prints the ID. Paste it into `config.json` as `easProjectId`, then:

```sh
git commit -am "Add Apple team and EAS project IDs"
```

## 4. Put it on GitHub

1. Create an empty private repo at https://github.com/new, for example `scratch-off-map`.
2. Push:

```sh
git branch -M main
git remote add origin git@github.com:localjo/scratch-off-map.git
git push -u origin main
```

## 5. First build, from your terminal

The first build has to be started by hand, because Apple sign-in is interactive.

```sh
npx eas-cli@latest build --platform ios --profile testflight --auto-submit
```

- Sign in with your Apple ID when asked.
- Answer yes to every "generate" or "set up" question. They come twice, once for the app and once for the widget (`com.d5n5.scratchmap.widget`).
- EAS also switches on App Groups and iCloud for the bundle ID. Nothing to do by hand.
- Answer yes to creating the App Store Connect app and API key.

The build takes about 15 to 25 minutes, then Apple processes it for 10 to 30 more.

This is also the first time the Swift code is compiled. If the build fails, send me the error from the build page.

## 6. Open it in TestFlight

1. https://appstoreconnect.apple.com/ > Apps > Scratch Off Map > TestFlight.
2. Under Internal Testing, create a group, add yourself, and leave automatic distribution on.
3. Accept the invite in the TestFlight app on your iPhone.

## 7. Automatic builds

1. Open the project on https://expo.dev/, go to its GitHub settings, install the Expo GitHub app and connect the `scratch-off-map` repo.
2. During step 5, EAS shows the App Store Connect app's numeric ID (also in App Store Connect under App Information > Apple ID). Add it to `eas.json` so later uploads need no questions:

```json
"submit": { "production": { "ios": { "ascAppId": "1234567890" } } }
```

3. Commit and push.

From then on, every push to `main` runs `.eas/workflows/testflight.yml`: it builds with the `testflight` profile and sends the build to TestFlight. Build numbers increase by themselves. Each push uses one build from your Expo plan's monthly allowance, so collect changes on a branch and merge when you want a build.

Connecting the repo is also what lets me start builds and push fixes from a chat: give the chat access to the repo and say so.

## 8. First things to test

Builds made with the `testflight` profile show a link at the bottom of the purchase screen: "Test build: unlock the widget for 24 hours". Use it, because the real purchases do not exist yet.

- The list: search, toggles, counts per continent.
- The scratch map tab: scratching, pinch, two-finger move, a country flipping to colour at 80%. Check that zooming stays smooth.
- Unlock with the test link, then add the widget in medium and large. Check light, dark and tinted Home Screens.
- Toggle a country and confirm the widget updates.
- Delete and reinstall the app: the list should come back from iCloud.

## 9. Later, before release

- In-app purchases: two Non-Consumables, `com.d5n5.scratchmap.trial` (free, named "3-Day Trial") and `com.d5n5.scratchmap.unlock` (paid). They only load once the Paid Apps agreement, tax and banking forms are active in App Store Connect under Business.
- Release builds use the `production` profile, which has no test unlock link: change `profile` in `.eas/workflows/testflight.yml` or build by hand.
- Privacy policy URL in `config.json`, screenshots, App Privacy answers.
