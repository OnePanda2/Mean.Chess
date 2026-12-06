import { useState } from 'react'
import { Footer, TopBar } from '../components/Chrome.tsx'
import { ThemeDialog } from '../components/ThemeDialog.tsx'
import { PieceStyleContext } from '../components/pieces/pieceStyle.ts'
import { useAppearance } from './appearance.ts'
import { CONTACT_EMAIL, ISSUES_URL } from './contact.ts'
import { themeById } from './themes.ts'

/**
 * The privacy policy for the website and the Android app (docs/ONLINE-SECURITY.md §8,
 * docs/MOBILE-STORES.md §6.3). It must describe only what actually runs.
 */
export function PrivacyApp() {
  const [appearance, setAppearance] = useAppearance()
  const [themeOpen, setThemeOpen] = useState(false)
  const email = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
  return (
    <PieceStyleContext value={themeById(appearance.theme).pieceStyle}>
      <TopBar current="privacy" onTheme={() => setThemeOpen(true)} />
      <main id="main" className="rules privacy">
        <header className="rules__header">
          <p className="hero__eyebrow">Privacy</p>
          <h1 className="hero__title">What Mean Chess keeps</h1>
          <p className="hero__lede">
            Very little. There are no accounts, no names and no cookies, and nothing is ever sold. The website has no
            ads; the Android app shows some, from Google.
          </p>
          <p className="muted">
            Last updated 6 December 2026. Mean Chess is made by Siddhesh Thapa: {email}.
          </p>
        </header>

        <section className="rule">
          <h2>On your device</h2>
          <p>
            The website keeps a few things in your browser's storage, and the Android app in its own storage on your
            phone, so they're remembered for you: the game you're playing, your theme and settings, your tutorial
            progress, and how you've been doing against the computer (for the Auto difficulty). The app also notes how
            many games you've finished and when it last showed an ad, so ads and the request to rate the app stay rare.
            None of it leaves your device. Clearing the site's data, or uninstalling the app, deletes it.
          </p>
          <p>
            When you play online, your device also keeps a private key for each game, so it can rejoin if your
            connection drops. Keys are deleted after 30 days.
          </p>
        </section>

        <section className="rule">
          <h2>Online games</h2>
          <p>
            An online game is stored on our game server while it's played: the moves, when they were made, and the
            result. That's what lets you reconnect and share the link to a finished game. Nothing about who you are is
            stored with it.
          </p>
          <ul>
            <li>An invite nobody joins is deleted after 24 hours.</li>
            <li>A finished game is deleted 30 days after it ends.</li>
            <li>A game left untouched for 7 days is closed, then deleted 30 days later.</li>
          </ul>
        </section>

        <section className="rule">
          <h2>Internet addresses</h2>
          <p>
            Like every website and app, the services that deliver Mean Chess see your internet (IP) address. Our own
            code never stores it. To stop one address from using up everyone's daily share of free online games, the
            game server keeps a scrambled, one-way fingerprint of the address (a hash with a random value that changes
            every day). It can't be turned back into the address, and it's deleted 48 hours after the day ends.
          </p>
        </section>

        <section className="rule">
          <h2>Usage counts</h2>
          <p>
            To learn whether the tutorial helps, Mean Chess counts five moments: a tutorial started, a tutorial
            finished, and a game begun against the computer, face to face, or online. Only one page visit in four sends its counts, in
            one message holding just the names of those moments and whether they came from the website or the Android
            app. There's no identifier and nothing about your device, so one visit can't be linked to another. Each
            count is kept with its date, and deleted after three months.
          </p>
        </section>

        <section className="rule">
          <h2>Ads in the Android app</h2>
          <p>
            The website has no ads. The Android app shows a banner on some menu pages and, now and then, a full-screen
            ad after a game has ended, never during one. Google AdMob provides them. To choose ads, measure them and
            stop fraud, Google's software in the app collects your phone's advertising ID, your IP address (which gives
            your rough location), how you interact with the ads, and diagnostic data. Mean Chess never sees or stores
            any of it; Google handles it under its own policies.
          </p>
          <p>
            Where the law requires it (for example in the European Economic Area, the UK and Switzerland), the app asks
            you before any ad loads and shows personalised ads only if you agree. You can change your answer at any
            time in Settings → About → Privacy choices for ads. Anywhere, you can reset or delete your advertising ID
            in your phone's settings (on most phones, Settings → Privacy → Ads, or Settings → Google → Ads). Ads are
            limited to those Google rates suitable for teens.
          </p>
          <ul>
            <li>
              <a href="https://policies.google.com/technologies/partner-sites" rel="noopener noreferrer">
                How Google uses information from apps that use its services
              </a>
            </li>
            <li>
              <a href="https://policies.google.com/privacy" rel="noopener noreferrer">
                Google's privacy policy
              </a>
            </li>
          </ul>
        </section>

        <section className="rule">
          <h2>Logs</h2>
          <p>
            The game server writes short technical log lines (for example "game created", with the game's code) so we
            can fix problems. They contain no addresses or keys and are deleted automatically after a few days.
          </p>
        </section>

        <section className="rule">
          <h2>Who handles the data</h2>
          <ul>
            <li>
              <strong>GitHub</strong> hosts this website (GitHub Pages).{' '}
              <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener noreferrer">
                GitHub's privacy statement
              </a>
            </li>
            <li>
              <strong>Cloudflare</strong> runs the online game server and keeps the usage counts.{' '}
              <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener noreferrer">
                Cloudflare's privacy policy
              </a>
            </li>
            <li>
              <strong>Google</strong> provides the app's ads (AdMob) and Google Play, which installs and updates the
              app and may show its own box asking you to rate it.
            </li>
          </ul>
        </section>

        <section className="rule">
          <h2>Children</h2>
          <p>
            The Android app is meant for people aged 13 and over. Mean Chess has no chat and no names, and asks nobody
            for personal details. If you think a child's data has reached us, email us and we'll delete it.
          </p>
        </section>

        <section className="rule">
          <h2>Questions, or deleting a game</h2>
          <p>
            Email {email}, or open an issue on <a href={ISSUES_URL} rel="noopener noreferrer">GitHub</a>. To have an
            online game deleted early, give its code (for example 7KQ2M-X9FTA). Issues are public, so please don't
            post personal details there.
          </p>
        </section>

        <section className="rule">
          <h2>Changes</h2>
          <p>If anything on this page changes, the date at the top changes with it.</p>
          <ul>
            <li>6 December 2026: the Android app (its storage and ads), usage counts, and an email address.</li>
            <li>28 October 2026: the first version, for online play.</li>
          </ul>
        </section>
      </main>
      <Footer />
      {themeOpen && <ThemeDialog appearance={appearance} onChange={setAppearance} onClose={() => setThemeOpen(false)} />}
    </PieceStyleContext>
  )
}
