import { useSyncExternalStore } from 'react'

function subscribe(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

/** Browser/webview connectivity. Works identically in web, Windows and Android builds. */
export function useNetworkStatus(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}
