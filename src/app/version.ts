import { version } from '../../package.json'

/**
 * The version of the website and the app: one number for both, package.json's
 * (docs/MOBILE-BLUEPRINT.md §5.8). The Android build reads the same file (android/app/build.gradle).
 */
export const APP_VERSION: string = version

/** What Settings → About shows, and what a support request quotes: "Version 1.0.0 (build 57)". */
export function versionText(build: string | null): string {
  return build ? `Version ${APP_VERSION} (build ${build})` : `Version ${APP_VERSION}`
}
