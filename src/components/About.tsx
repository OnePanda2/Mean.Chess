import { useEffect, useId, useState } from 'react'
import { pageHref } from '../app/pages.ts'
import { versionText } from '../app/version.ts'
import { adPrivacyChoicesNeeded, openAdPrivacyChoices } from '../platform/ads.ts'
import { appBuild } from '../platform/index.ts'

/**
 * Settings → About, in the app (docs/MOBILE-BLUEPRINT.md §5.7): the version a support request quotes,
 * the privacy policy, support, the open-source licences and, where the law asks for it, the ad choices.
 */
export function About() {
  const headingId = useId()
  const [build, setBuild] = useState<string | null>(null)
  // Where the law requires it (the EEA, the UK and Switzerland), players can change their ad consent.
  const [adChoices, setAdChoices] = useState(false)
  useEffect(() => {
    let open = true
    void appBuild().then((value) => {
      if (open) setBuild(value)
    })
    void adPrivacyChoicesNeeded().then((needed) => {
      if (open) setAdChoices(needed)
    })
    return () => {
      open = false
    }
  }, [])
  return (
    <section className="about" aria-labelledby={headingId}>
      <h3 id={headingId}>About</h3>
      <p className="muted small">Mean Chess · {versionText(build)}</p>
      <ul className="about__links">
        <li>
          <a href={pageHref('/privacy/')}>Privacy policy</a>
        </li>
        <li>
          <a href={pageHref('/support/')}>Help and support</a>
        </li>
        <li>
          <a href={pageHref('/support/', '#licences')}>Open-source licences</a>
        </li>
      </ul>
      {adChoices && (
        <p>
          <button type="button" className="button" onClick={openAdPrivacyChoices}>
            Privacy choices for ads
          </button>
        </p>
      )}
    </section>
  )
}
