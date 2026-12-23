import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { forgetExpiredCodeStep } from './account/codeStep.ts'
import App from './App.tsx'
import { ErrorPage } from './components/ErrorPage.tsx'
import { deviceStore } from './store/deviceStore.ts'
import { moveOutOfLocalStorage } from './store/takeover.ts'

/**
 * Starts the app in `container`, and gives back what it is drawn into. The device store is loaded first,
 * and has taken over what an older version left in localStorage, so the first screen is drawn with
 * everything: a list never shows empty first and filled a moment later (rule D2).
 */
export async function start(container: HTMLElement) {
  forgetExpiredCodeStep(Date.now())
  const store = deviceStore()
  await store.load()
  // The store has it at once. Removing the old keys waits until it is stored, and nothing waits for that.
  void moveOutOfLocalStorage(store, Date.now())
  const router = createBrowserRouter([{ path: '*', Component: App, ErrorBoundary: ErrorPage }])
  const root = createRoot(container)
  root.render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
  return root
}
