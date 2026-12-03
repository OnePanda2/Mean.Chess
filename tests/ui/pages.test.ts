import { describe, expect, it } from 'vitest'
import { hrefFor, inviteLinkFor, pageHref, SITE_URL } from '../../src/app/pages.ts'

describe('page links', () => {
  it('keep the clean addresses on the website', () => {
    expect(hrefFor('/play/', '?new=computer', false)).toBe('/play/?new=computer')
    expect(hrefFor('/rules/', '', false)).toBe('/rules/')
    expect(hrefFor('/', '', false)).toBe('/')
    // Tests run as the website.
    expect(pageHref('/online/', '?g=7KQ2MX9FTA')).toBe('/online/?g=7KQ2MX9FTA')
  })

  it('name the page file in the app, where the local server serves the welcome page for /play/', () => {
    expect(hrefFor('/play/', '?new=computer', true)).toBe('/play/index.html?new=computer')
    expect(hrefFor('/tutorial/', '', true)).toBe('/tutorial/index.html')
    expect(hrefFor('/online/', '?g=7KQ2MX9FTA', true)).toBe('/online/index.html?g=7KQ2MX9FTA')
    expect(hrefFor('/', '', true)).toBe('/')
  })

  it('send invites from the app to the public website, never to the app’s own address', () => {
    expect(inviteLinkFor('7KQ2MX9FTA', 'https://localhost', true)).toBe(`${SITE_URL}/online/?g=7KQ2MX9FTA`)
    expect(inviteLinkFor('7KQ2MX9FTA', 'http://localhost:4174', false)).toBe('http://localhost:4174/online/?g=7KQ2MX9FTA')
  })
})
