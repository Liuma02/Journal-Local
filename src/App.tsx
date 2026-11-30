import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { ToastProvider } from '@/contexts/ToastContext'
import { AppShell, FullScreenSpinner } from '@/components/layout/AppShell'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage, SetupRequired } from '@/features/auth/AuthPages'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { EmptyState, GlassCard } from '@/components/ui'
import { Compass } from 'lucide-react'
import { RouteError } from '@/components/layout/RouteError'

function NotFound() {
  return (
    <GlassCard className="mt-6">
      <EmptyState icon={Compass} title="Page not found" action={<Link to="/" className="text-sm text-accent hover:underline">Go to Overview</Link>} />
    </GlassCard>
  )
}

/**
 * Modules load on first visit (route-level code splitting), so the start-up bundle
 * stays small. The report exporters (PDF, PowerPoint, Excel) load only when used.
 */
const page = <M,>(load: () => Promise<M>, pick: (m: M) => React.ComponentType) => ({ lazy: async () => ({ Component: pick(await load()) }) })

const journal = () => import('@/features/journal/JournalPage')
const tradeForm = () => import('@/features/journal/TradeFormPage')
const tradeDetail = () => import('@/features/journal/TradeDetailPage')
const strategies = () => import('@/features/strategies/StrategyPages')
const reports = () => import('@/features/reports/ReportsPages')

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <RouteError fullScreen /> },
  { path: '/register', element: <RegisterPage />, errorElement: <RouteError fullScreen /> },
  { path: '/forgot-password', element: <ForgotPasswordPage />, errorElement: <RouteError fullScreen /> },
  { path: '/reset-password', element: <ResetPasswordPage />, errorElement: <RouteError fullScreen /> },
  {
    path: '/',
    element: isSupabaseConfigured ? <AppShell /> : <SetupRequired />,
    hydrateFallbackElement: <FullScreenSpinner />,
    errorElement: <RouteError fullScreen />,
    children: [
      {
        // A page error renders inside the shell, so the navigation stays usable.
        errorElement: <RouteError />,
        children: [
          { index: true, ...page(() => import('@/features/dashboard/OverviewPage'), (m) => m.OverviewPage) },
          { path: 'settings', ...page(() => import('@/features/settings/SettingsPage'), (m) => m.SettingsPage) },
          { path: 'journal', ...page(journal, (m) => m.JournalPage) },
          { path: 'journal/new', ...page(tradeForm, (m) => m.TradeFormPage) },
          { path: 'journal/import', ...page(() => import('@/features/imports/ImportsPage'), (m) => m.ImportsPage) },
          { path: 'journal/mt5', ...page(() => import('@/features/mt5/Mt5Page'), (m) => m.Mt5Page) },
          { path: 'journal/import/:id', ...page(() => import('@/features/imports/ImportReviewPage'), (m) => m.ImportReviewPage) },
          { path: 'journal/:id', ...page(tradeDetail, (m) => m.TradeDetailPage) },
          { path: 'journal/:id/edit', ...page(tradeForm, (m) => m.TradeFormPage) },
          { path: 'calendar', ...page(() => import('@/features/calendar/CalendarPage'), (m) => m.CalendarPage) },
          { path: 'goals', ...page(() => import('@/features/goals/GoalsPage'), (m) => m.GoalsPage) },
          { path: 'screenshots', ...page(() => import('@/features/gallery/ScreenshotsPage'), (m) => m.ScreenshotsPage) },
          { path: 'strategies', ...page(strategies, (m) => m.StrategiesPage) },
          { path: 'strategies/new', ...page(strategies, (m) => m.StrategyFormPage) },
          { path: 'strategies/:id', ...page(strategies, (m) => m.StrategyDetailPage) },
          { path: 'strategies/:id/edit', ...page(strategies, (m) => m.StrategyFormPage) },
          { path: 'mistakes', ...page(() => import('@/features/mistakes/MistakesPage'), (m) => m.MistakesPage) },
          { path: 'reports', ...page(reports, (m) => m.ReportsPage) },
          { path: 'reports/:category', ...page(reports, (m) => m.ReportBuilderPage) },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ThemeProvider>
    </AuthProvider>
  )
}
