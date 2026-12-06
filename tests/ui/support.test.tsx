import { render, screen } from '@testing-library/react'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { About } from '../../src/components/About.tsx'
import { SupportApp } from '../../src/app/SupportApp.tsx'
import { CONTACT_EMAIL } from '../../src/app/contact.ts'
import { APP_VERSION, versionText } from '../../src/app/version.ts'

describe('the support page (docs/MOBILE-BLUEPRINT.md §5.7)', () => {
  it('says how to get help and what to include', () => {
    render(<SupportApp />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Something broke?')
    expect(screen.getByRole('link', { name: 'GitHub' }).getAttribute('href')).toBe('https://github.com/OnePanda2/Mean.Chess/issues')
    expect(screen.getByRole('link', { name: CONTACT_EMAIL }).getAttribute('href')).toBe(`mailto:${CONTACT_EMAIL}`)
    expect(screen.getByRole('link', { name: 'tutorial' }).getAttribute('href')).toBe('/tutorial/')
    expect(screen.getByRole('link', { name: 'rules' }).getAttribute('href')).toBe('/rules/')
    expect(screen.getByText(/Settings → About shows it/).textContent).toContain(`Version ${APP_VERSION} (build 1)`)
    expect(document.getElementById('licences')?.textContent).toContain('Google Mobile Ads SDK')
  })

  it('is linked from every page footer', () => {
    render(<SupportApp />)
    expect(screen.getByRole('contentinfo').querySelector('a[href="/support/"]')?.textContent).toBe('Support')
  })

  it('and the privacy page are real pages the stores can link to', () => {
    // Vitest runs from the repository root.
    for (const page of ['support/index.html', 'privacy/index.html']) expect(existsSync(join(process.cwd(), page)), page).toBe(true)
    const config = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf8')
    expect(config).toContain("support: resolve(import.meta.dirname, 'support/index.html')")
    expect(config).toContain("privacy: resolve(import.meta.dirname, 'privacy/index.html')")
  })
})

describe('Settings → About, in the app', () => {
  it('shows the version and links to privacy, support and the licences', async () => {
    render(<About />)
    expect(await screen.findByText(`Mean Chess · Version ${APP_VERSION}`)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Privacy policy' }).getAttribute('href')).toBe('/privacy/')
    expect(screen.getByRole('link', { name: 'Help and support' }).getAttribute('href')).toBe('/support/')
    expect(screen.getByRole('link', { name: 'Open-source licences' }).getAttribute('href')).toBe('/support/#licences')
    // Only where Google says the law requires it (never on the website, where these tests run).
    expect(screen.queryByRole('button', { name: 'Privacy choices for ads' })).toBeNull()
  })

  it('quotes the version the same way everywhere', () => {
    const { version } = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }
    expect(APP_VERSION).toBe(version)
    expect(versionText('57')).toBe(`Version ${version} (build 57)`)
    expect(versionText(null)).toBe(`Version ${version}`)
    // The Android build takes its version from the same file.
    expect(readFileSync(join(process.cwd(), 'android/app/build.gradle'), 'utf8')).toContain(
      "versionName new groovy.json.JsonSlurper().parse(file('../../package.json')).version",
    )
  })
})
