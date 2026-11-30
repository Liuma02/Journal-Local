// Applies the saved theme before first paint to avoid a flash. Kept as a file (not inline) for the strict CSP.
try {
  var p = JSON.parse(localStorage.getItem('tj.preferences') || '{}')
  var mode = p.theme || 'dark'
  if (mode === 'system') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.dataset.theme = mode
  if (/^#[0-9a-f]{6}$/i.test(p.accent || '')) document.documentElement.style.setProperty('--tj-accent', p.accent)
} catch {}
