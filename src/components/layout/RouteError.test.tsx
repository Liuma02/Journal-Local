import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isChunkLoadError, RouteError } from './RouteError'

function Boom(): never {
  throw new Error('Cannot read properties of undefined (reading "pair")')
}

function renderAt(children: Parameters<typeof createMemoryRouter>[0]) {
  const router = createMemoryRouter(
    [{ path: '/', element: <div><nav>App navigation</nav><Outlet /></div>, errorElement: <RouteError fullScreen />, children: [{ errorElement: <RouteError />, children }] }],
    { initialEntries: ['/page'] },
  )
  return render(<RouterProvider router={router} />)
}

describe('RouteError', () => {
  afterEach(() => vi.restoreAllMocks())

  it('recognises failed page downloads', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: http://localhost:1420/src/x.tsx'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Something else'))).toBe(false)
  })

  it('shows a page crash inside the shell, keeping the navigation', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderAt([{ path: 'page', element: <Boom /> }])
    expect(await screen.findByText('Something went wrong')).toBeTruthy()
    expect(screen.getByText('App navigation')).toBeTruthy()
    expect(screen.getByRole('button', { name: /reload/i })).toBeTruthy()
    expect(screen.getByText(/reading "pair"/)).toBeTruthy()
  })

  it('offers a reload when a page fails to download', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    sessionStorage.setItem('tj-chunk-reload-at', String(Date.now())) // already reloaded once: no loop
    renderAt([{ path: 'page', lazy: async () => { throw new TypeError('Failed to fetch dynamically imported module') } }])
    expect(await screen.findByText('This page couldn’t load')).toBeTruthy()
    expect(screen.queryByText('Technical details')).toBeNull()
  })
})
