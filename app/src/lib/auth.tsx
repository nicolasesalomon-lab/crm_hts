/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getApiUrl } from '@/lib/api-base'

export type UserRole = 'ADMIN' | 'USER' | 'BRANCH_MANAGER' | 'READ_ONLY'

export interface AuthUser {
  id: string
  email: string
  fullName: string
  role: UserRole
  departmentId?: string | null
  department?: { id: string; key: string; name: string } | null
  branchId?: string | null
  branch?: { id: string; key: string; name: string } | null
}

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface AuthContextValue {
  status: AuthStatus
  user: AuthUser | null
  token: string | null
  isAuthenticated: boolean
  isAdmin: boolean
  isReadOnly: boolean
  canMutate: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  refreshMe: () => Promise<void>
}

const AUTH_STORAGE_KEY = 'crm-hts-auth'

const AuthContext = createContext<AuthContextValue | null>(null)

function readStoredAuth() {
  if (typeof window === 'undefined') {
    return {
      token: null as string | null,
      user: null as AuthUser | null,
    }
  }

  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY)

  if (!raw) {
    return {
      token: null as string | null,
      user: null as AuthUser | null,
    }
  }

  try {
    const parsed = JSON.parse(raw) as { token?: string; user?: AuthUser }
    return {
      token: parsed.token ?? null,
      user: parsed.user ?? null,
    }
  } catch {
    return {
      token: null as string | null,
      user: null as AuthUser | null,
    }
  }
}

function persistAuth(token: string | null, user: AuthUser | null) {
  if (typeof window === 'undefined') {
    return
  }

  if (!token || !user) {
    window.localStorage.removeItem(AUTH_STORAGE_KEY)
    return
  }

  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }))
}

async function apiRequest<T>(path: string, init?: RequestInit, token?: string | null): Promise<T> {
  const response = await fetch(getApiUrl(path), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  })

  const payload = (await response.json().catch(() => null)) as T & { message?: string }

  if (!response.ok) {
    throw new Error(payload?.message || 'Error de autenticación')
  }

  return payload
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const stored = readStoredAuth()
  const [token, setToken] = useState<string | null>(stored.token)
  const [user, setUser] = useState<AuthUser | null>(stored.user)
  const [status, setStatus] = useState<AuthStatus>(
    stored.token && stored.user ? 'loading' : 'unauthenticated'
  )

  const logout = useCallback(() => {
    setToken(null)
    setUser(null)
    setStatus('unauthenticated')
    persistAuth(null, null)
  }, [])

  const refreshMe = useCallback(async () => {
    if (!token) {
      setStatus('unauthenticated')
      setUser(null)
      return
    }

    try {
      const payload = await apiRequest<{ user: AuthUser | null }>('/api/auth/me', undefined, token)

      if (!payload.user) {
        logout()
        return
      }

      setUser(payload.user)
      setStatus('authenticated')
      persistAuth(token, payload.user)
    } catch {
      logout()
    }
  }, [logout, token])

  useEffect(() => {
    if (token) {
      const timer = window.setTimeout(() => {
        void refreshMe()
      }, 0)

      return () => window.clearTimeout(timer)
    }
  }, [refreshMe, token])

  const login = useCallback(async (email: string, password: string) => {
    const payload = await apiRequest<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    })

    setToken(payload.accessToken)
    setUser(payload.user)
    setStatus('authenticated')
    persistAuth(payload.accessToken, payload.user)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      token,
      isAuthenticated: status === 'authenticated' && Boolean(user && token),
      isAdmin: user?.role === 'ADMIN',
      isReadOnly: user?.role === 'READ_ONLY',
      canMutate: status === 'authenticated' && user?.role !== 'READ_ONLY',
      login,
      logout,
      refreshMe,
    }),
    [login, logout, refreshMe, status, token, user]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider')
  }

  return context
}

export function getRoleLabel(role: UserRole) {
  switch (role) {
    case 'ADMIN':
      return 'Admin'
    case 'BRANCH_MANAGER':
      return 'Gerente de sucursal'
    case 'READ_ONLY':
      return 'Solo lectura'
    default:
      return 'Usuario'
  }
}
