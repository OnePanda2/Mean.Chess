import type { CapacitorConfig } from '@capacitor/cli'

// The Android app (docs/MOBILE-BLUEPRINT.md §5.3). The app ID can never change after the first upload (M6).
const config: CapacitorConfig = {
  appId: 'com.siddheshthapa.meanchess',
  appName: 'Mean Chess',
  webDir: 'dist-app',
  backgroundColor: '#0b0b0d',
  android: { allowMixedContent: false },
}

export default config
