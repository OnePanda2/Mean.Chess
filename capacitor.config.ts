import type { CapacitorConfig } from '@capacitor/cli'

// The Android app (docs/MOBILE-BLUEPRINT.md §5.3). The app ID can never change after the first upload (M6).
const config: CapacitorConfig = {
  appId: 'com.siddheshthapa.meanchess',
  appName: 'Mean Chess',
  webDir: 'dist-app',
  backgroundColor: '#0b0b0d',
  android: { allowMixedContent: false },
  plugins: {
    // Capacitor's default ("css") writes the safe-area sizes into each page as it loads and can run
    // before the page exists (a console error on every page). "native" leaves the insets to Android
    // and to CSS env(safe-area-inset-*).
    SystemBars: { insetsHandling: 'native' },
  },
}

export default config
