import { useState } from 'react'
import { Footer, TopBar } from '../components/Chrome.tsx'
import { ThemeDialog } from '../components/ThemeDialog.tsx'
import { PieceStyleContext } from '../components/pieces/pieceStyle.ts'
import { useAppearance } from './appearance.ts'
import { CONTACT_EMAIL, ISSUES_URL, REPOSITORY_URL } from './contact.ts'
import { pageHref } from './pages.ts'
import { themeById } from './themes.ts'
import { versionText } from './version.ts'

/** What ships inside the website and the Android app, and under which licence (THIRD_PARTY_NOTICES.md). */
const LICENCES: readonly { readonly name: string; readonly licence: string; readonly where: string }[] = [
  { name: 'React and React DOM', licence: 'MIT', where: 'Website and app' },
  { name: 'Cormorant Garamond, Pacifico, Press Start 2P and Fredoka (fonts)', licence: 'SIL Open Font License 1.1', where: 'Website and app' },
  { name: 'Capacitor, with its App, Haptics and Share plugins', licence: 'MIT', where: 'App' },
  { name: 'Capacitor Community AdMob and In-App Review plugins', licence: 'MIT', where: 'App' },
  { name: 'WebView Native UI Engine', licence: 'MIT', where: 'App' },
  { name: 'Apache Cordova, AndroidX libraries and the Kotlin standard library', licence: 'Apache 2.0', where: 'App' },
  { name: 'Google Mobile Ads SDK, User Messaging Platform and Play In-App Review', licence: "Google's own terms", where: 'App' },
]

/** The support page (docs/MOBILE-BLUEPRINT.md §5.7): both stores link to it. */
export function SupportApp() {
  const [appearance, setAppearance] = useAppearance()
  const [themeOpen, setThemeOpen] = useState(false)
  return (
    <PieceStyleContext value={themeById(appearance.theme).pieceStyle}>
      <TopBar current="support" onTheme={() => setThemeOpen(true)} />
      <main id="main" className="rules privacy">
        <header className="rules__header">
          <p className="hero__eyebrow">Support</p>
          <h1 className="hero__title">Something broke?</h1>
          <p className="hero__lede">Tell us and we'll fix it. Mean Chess is made by one person, so a reply can take a few days.</p>
        </header>

        <section className="rule">
          <h2>Learning the game</h2>
          <p>
            The <a href={pageHref('/tutorial/')}>tutorial</a> teaches every mean rule in a few minutes, and the{' '}
            <a href={pageHref('/rules/')}>rules</a> page has all of them in one place.
          </p>
        </section>

        <section className="rule">
          <h2>Reporting a problem</h2>
          <p>
            Open an issue on <a href={ISSUES_URL} rel="noopener noreferrer">GitHub</a>, or email{' '}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. Say what happened and what you expected, and add:
          </p>
          <ul>
            <li>your device, for example "Android 15 on a Pixel 7" or "Chrome on Windows";</li>
            <li>
              in the Android app, its version: Settings → About shows it, for example "{versionText('1')}";
            </li>
            <li>for an online game, its code, for example 7KQ2M-X9FTA.</li>
          </ul>
          <p>GitHub issues are public, so please don't post personal details there. Email anything private.</p>
        </section>

        <section className="rule">
          <h2>Deleting an online game</h2>
          <p>
            Online games delete themselves (the <a href={pageHref('/privacy/')}>privacy page</a> says when). To have one
            deleted sooner, email its code.
          </p>
        </section>

        <section className="rule" id="licences">
          <h2>Open-source licences</h2>
          <p>
            Mean Chess is <a href={REPOSITORY_URL} rel="noopener noreferrer">open source</a> under the MIT licence, and
            its piece artwork is its own. It's built with:
          </p>
          <ul>
            {LICENCES.map((item) => (
              <li key={item.name}>
                {item.name}: {item.licence} ({item.where.toLowerCase()}).
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
      {themeOpen && <ThemeDialog appearance={appearance} onChange={setAppearance} onClose={() => setThemeOpen(false)} />}
    </PieceStyleContext>
  )
}
