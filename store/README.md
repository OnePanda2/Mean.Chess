# Store pictures and text (docs/MOBILE-STORES.md §3–§4)

Everything here goes into Play Console's **Grow users → Store presence → Main store listing**.

| What | File | Play Console field |
|---|---|---|
| App icon (512×512, 32-bit PNG) | `play-icon-512.png` | App icon |
| Feature graphic (1024×500) | `feature-graphic.png` | Feature graphic |
| Phone screenshots (7, 1080×1920) | `screenshots/phone/` | Phone screenshots |
| 7-inch tablet screenshots (7, 1200×1920) | `screenshots/tablet7/` | 7-inch tablet screenshots |
| 10-inch tablet screenshots (7, 2560×1600) | `screenshots/tablet10/` | 10-inch tablet screenshots |
| App name | `listing/en-US/title.txt` | App name |
| Short description | `listing/en-US/short_description.txt` | Short description |
| Full description | `listing/en-US/full_description.txt` | Full description |
| Release notes | `listing/en-US/changelogs/default.txt` | Release notes (in each release) |

Upload the screenshots in their number order. Toybox stays out of every picture (D-68).

To make the pictures again after the app changes: `node tools/store-screenshots.mjs` (it starts its
own app site and game server; Chrome must be installed), and `node tools/make-app-icon.ts` for the
icon. The listing folder follows fastlane's layout, so automatic uploads (runbook §2.8) can use it.
