import { isTauri } from './platform'

/**
 * Getting generated files to the user. On the web (and in the desktop/Android
 * WebView) a download link is used; where the platform supports sharing files
 * (Android, some desktop browsers) the native share sheet is offered too.
 */

/**
 * Saves a generated file. In the Windows/Android apps the native "Save as" dialog is
 * used (Tauri dialog + fs plugins); if that isn't available it falls back to a normal
 * browser download. Returns false only when the user cancelled the native dialog.
 */
export async function saveFile(blob: Blob, filename: string): Promise<boolean> {
  if (isTauri()) {
    try {
      const [{ save }, { writeFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')])
      const ext = filename.split('.').pop() ?? ''
      const path = await save({ defaultPath: filename, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined })
      if (!path) return false
      await writeFile(path, new Uint8Array(await blob.arrayBuffer()))
      return true
    } catch {
      // Plugin not available in this build: use the WebView's own download handling.
    }
  }
  saveBlob(blob, filename)
  return true
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser time to start the download before releasing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export function canShareFiles(): boolean {
  try {
    const probe = new File(['x'], 'probe.txt', { type: 'text/plain' })
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

/** Opens the system share sheet. Returns false when sharing isn't possible (the caller can download instead). */
export async function shareBlob(blob: Blob, filename: string, title: string): Promise<boolean> {
  const file = new File([blob], filename, { type: blob.type })
  if (!canShareFiles() || !navigator.canShare({ files: [file] })) return false
  try {
    await navigator.share({ files: [file], title })
    return true
  } catch (e) {
    // The user closing the share sheet is not an error.
    if ((e as Error)?.name === 'AbortError') return true
    return false
  }
}
