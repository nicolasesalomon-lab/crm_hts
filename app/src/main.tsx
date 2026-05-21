import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/lib/auth'
import { CrmProvider } from '@/lib/crm-store'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <CrmProvider>
          <BrowserRouter unstable_useTransitions={false}>
            <App />
            <Toaster richColors position="top-right" />
          </BrowserRouter>
        </CrmProvider>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
)
