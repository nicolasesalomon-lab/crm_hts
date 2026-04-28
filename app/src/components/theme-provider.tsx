import { useEffect } from 'react'
import { ThemeProvider as NextThemesProvider, useTheme, type ThemeProviderProps } from 'next-themes'
import type { AppTheme } from '@/lib/theme'

function ThemeClassSync() {
  const { theme } = useTheme()

  useEffect(() => {
    const root = document.documentElement
    const activeTheme = (theme ?? 'light') as AppTheme

    root.classList.toggle('dark', activeTheme === 'dark' || activeTheme === 'cyberpunk')
    root.classList.toggle('cyberpunk', activeTheme === 'cyberpunk')
    root.style.colorScheme = activeTheme === 'light' ? 'light' : 'dark'
  }, [theme])

  return null
}

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      disableTransitionOnChange
      enableSystem={false}
      storageKey="crm-hts-theme"
      themes={['light', 'dark', 'cyberpunk']}
      {...props}
    >
      <ThemeClassSync />
      {children}
    </NextThemesProvider>
  )
}
