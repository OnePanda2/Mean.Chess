# Third-party notices

The Mean Chess piece artwork (vector and pixel sets) is original to this project and covered by its
MIT licence.

## Fonts shipped with the site

All are self-hosted through the [Fontsource](https://fontsource.org) packages and licensed under the
[SIL Open Font License 1.1](https://openfontlicense.org). Each font file keeps its copyright and
licence metadata.

| Font | Designer | Used by |
|---|---|---|
| Cormorant Garamond | Christian Thalmann | Mean theme |
| Pacifico | Vernon Adams | Sugar theme |
| Press Start 2P | CodeMan38 | Arcade theme |
| Fredoka | Milena Brandão, Hafontia | Picnic and Toybox themes |

## Libraries shipped with the site

| Library | Licence |
|---|---|
| React, React DOM | MIT |

## Libraries shipped only in the Android app

The app's Support page lists the same (`src/app/SupportApp.tsx`, "Open-source licences").

| Library | Licence |
|---|---|
| Capacitor (core, Android) and its App, Haptics and Share plugins | MIT |
| `@capacitor-community/admob`, `@capacitor-community/in-app-review` | MIT |
| WebView Native UI Engine (`io.github.webview-native-ui:engine`, used by the AdMob plugin) | MIT |
| Apache Cordova (Android framework, used by Capacitor), AndroidX libraries, Kotlin standard library | Apache-2.0 |
| Google Mobile Ads SDK, User Messaging Platform, Play In-App Review | Google's own terms (not open source) |

## Ideas borrowed by the computer opponent

The computer opponent's piece-square tables follow Tomasz Michniewski's *Simplified Evaluation
Function*, as published on the [Chess Programming Wiki](https://www.chessprogramming.org). The pawn
tables, and everything Mean Chess adds, are this project's own.

## Development-only tools (not shipped)

Vite, Vitest, TypeScript, ESLint, Testing Library and jsdom are MIT or Apache-2.0. chess.js (BSD-2-Clause)
is used only in tests, as an independent standard-chess oracle.
