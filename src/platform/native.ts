/**
 * Capacitor calls for the Android app. Loaded only by the app build, through src/platform/index.ts;
 * the website never imports this file.
 */
import { App } from '@capacitor/app'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Share } from '@capacitor/share'
import type { ShareData, Vibration } from './index.ts'

const IMPACT: Record<Vibration, ImpactStyle> = {
  light: ImpactStyle.Light,
  medium: ImpactStyle.Medium,
  heavy: ImpactStyle.Heavy,
}

export function vibrate(strength: Vibration): Promise<void> {
  return Haptics.impact({ style: IMPACT[strength] })
}

export async function share(data: ShareData): Promise<void> {
  await Share.share({ ...data, dialogTitle: data.title })
}

/** SystemBarsStyle.Dark means light icons, for a dark background. */
export function setBarIcons(icons: 'dark-icons' | 'light-icons'): Promise<void> {
  return SystemBars.setStyle({ style: icons === 'dark-icons' ? SystemBarsStyle.Light : SystemBarsStyle.Dark })
}

export async function listenForBack(handler: (canGoBack: boolean) => void): Promise<void> {
  await App.addListener('backButton', ({ canGoBack }) => {
    handler(canGoBack)
  })
}

export function exit(): Promise<void> {
  return App.exitApp()
}
