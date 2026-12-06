import { RULES_VERSION } from '../engine/index.ts'
import { BackIcon, CrownIcon, GearIcon, PaletteIcon } from './Icons.tsx'
import { REPOSITORY_URL as REPOSITORY } from '../app/contact.ts'
import { IN_APP, pageHref } from '../app/pages.ts'

export function TopBar({
  current,
  onTheme,
  game = false,
}: {
  readonly current: 'welcome' | 'play' | 'tutorial' | 'rules' | 'privacy' | 'support'
  readonly onTheme: () => void
  /** The game screen on a phone: ← home, the name, settings, as other chess apps have it (D-60). */
  readonly game?: boolean
}) {
  if (game) {
    return (
      <header className="topbar topbar--game">
        <a className="topbar__icon" href="/" aria-label="Home">
          <BackIcon />
        </a>
        <span className="topbar__brand">
          <span className="topbar__logo">
            <CrownIcon />
          </span>
          <span className="topbar__title">Mean Chess</span>
        </span>
        <button type="button" className="topbar__icon" aria-label="Settings" onClick={onTheme}>
          <GearIcon />
        </button>
      </header>
    )
  }
  return (
    <header className="topbar">
      <a className="topbar__brand" href="/" aria-label="Mean Chess home">
        <span className="topbar__logo">
          <CrownIcon />
        </span>
        <span className="topbar__name">Mean Chess</span>
      </a>
      <nav aria-label="Main">
        <ul className="topbar__nav">
          <li>
            <a href={pageHref('/play/')} aria-current={current === 'play' ? 'page' : undefined}>
              Play
            </a>
          </li>
          <li>
            <a href={pageHref('/tutorial/')} aria-current={current === 'tutorial' ? 'page' : undefined}>
              Tutorial
            </a>
          </li>
          <li>
            <a href={pageHref('/rules/')} aria-current={current === 'rules' ? 'page' : undefined}>
              Rules
            </a>
          </li>
          <li className="topbar__source">
            <a href={REPOSITORY} rel="noopener noreferrer">
              Source
            </a>
          </li>
          <li>
            {/* In the app the same dialog holds About too, and is called Settings (ThemeDialog). */}
            <button type="button" className="topbar__theme" onClick={onTheme}>
              {IN_APP ? <GearIcon /> : <PaletteIcon />}
              <span>{IN_APP ? 'Settings' : 'Theme'}</span>
            </button>
          </li>
        </ul>
      </nav>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="footer">
      <p>
        Mean Chess · Rules v{RULES_VERSION} · An independent chess variant ·{' '}
        <a href={REPOSITORY} rel="noopener noreferrer">
          Open source (MIT)
        </a>{' '}
        · <a href={pageHref('/privacy/')}>Privacy</a> · <a href={pageHref('/support/')}>Support</a>
      </p>
      <p className="muted">
        Original piece artwork. Display type: Cormorant Garamond, Pacifico, Press Start 2P and Fredoka (SIL Open
        Font License).
      </p>
    </footer>
  )
}
