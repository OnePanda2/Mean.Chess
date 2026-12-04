/**
 * Loads the app's native code (src/platform/native.ts) on first use. The website build never does:
 * the check is on the build mode itself, so Vite drops the import, and native.ts with every Capacitor
 * plugin stays out of the website.
 */
type NativeModule = typeof import('./native.ts')

let loaded: Promise<NativeModule> | null = null

export function native(): Promise<NativeModule> | null {
  if (import.meta.env.MODE !== 'app') return null
  loaded ??= import('./native.ts')
  return loaded
}

/** Runs a native task in the background. A failure on the native side never reaches the player. */
export function run(task: (module: NativeModule) => Promise<unknown>): void {
  void native()
    ?.then(task)
    .catch(() => undefined)
}
