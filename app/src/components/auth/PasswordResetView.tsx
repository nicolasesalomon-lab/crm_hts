import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Building2, KeyRound, Link as LinkIcon, Lock, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { getApiUrl } from '@/lib/api-base'
import { useAuth } from '@/lib/auth'

interface PasswordResetRequestResponse {
  message: string
  resetToken?: string
  resetUrl?: string
  expiresAt?: string
}

interface PasswordResetValidationResponse {
  valid: boolean
  email: string
  expiresAt: string
}

async function authRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(getApiUrl(path), {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  const payload = (await response.json().catch(() => null)) as T & { message?: string }

  if (!response.ok) {
    throw new Error(payload?.message || 'No se pudo completar la operación')
  }

  return payload
}

export function PasswordResetView() {
  const { isAuthenticated } = useAuth()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const isResetMode = token.length > 0
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [validatingToken, setValidatingToken] = useState(false)
  const [requestSuccess, setRequestSuccess] = useState<PasswordResetRequestResponse | null>(null)
  const [tokenMeta, setTokenMeta] = useState<PasswordResetValidationResponse | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isResetMode) {
      setTokenMeta(null)
      return
    }

    let cancelled = false

    const validateToken = async () => {
      setValidatingToken(true)
      setError(null)

      try {
        const payload = await authRequest<PasswordResetValidationResponse>(
          `/api/auth/password-reset/validate?token=${encodeURIComponent(token)}`
        )

        if (!cancelled) {
          setTokenMeta(payload)
        }
      } catch (validationError) {
        if (!cancelled) {
          setTokenMeta(null)
          setError(
            validationError instanceof Error
              ? validationError.message
              : 'No se pudo validar el enlace de recuperación'
          )
        }
      } finally {
        if (!cancelled) {
          setValidatingToken(false)
        }
      }
    }

    void validateToken()

    return () => {
      cancelled = true
    }
  }, [isResetMode, token])

  const passwordValidation = useMemo(() => {
    if (!isResetMode) {
      return null
    }

    if (password.length === 0 && confirmPassword.length === 0) {
      return null
    }

    if (password.length < 8) {
      return 'La contraseña debe tener al menos 8 caracteres'
    }

    if (confirmPassword.length > 0 && password !== confirmPassword) {
      return 'Las contraseñas no coinciden'
    }

    return null
  }, [confirmPassword, isResetMode, password])

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  const handleRequestSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    setRequestSuccess(null)

    try {
      const payload = await authRequest<PasswordResetRequestResponse>('/api/auth/password-reset/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      setRequestSuccess(payload)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo generar el reset')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (passwordValidation) {
      setError(passwordValidation)
      return
    }

    setSubmitting(true)
    setError(null)
    setSuccessMessage(null)

    try {
      const payload = await authRequest<{ message: string }>('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, password, confirmPassword }),
      })
      setSuccessMessage(payload.message)
      setPassword('')
      setConfirmPassword('')
      setTokenMeta(null)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'No se pudo actualizar la contraseña'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.14),transparent_30%),radial-gradient(circle_at_85%_15%,hsl(var(--accent)/0.12),transparent_22%)]" />
      <Card className="relative z-10 w-full max-w-md border-border/70 bg-card/95 shadow-xl backdrop-blur">
        <CardHeader className="space-y-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-2xl">
              {isResetMode ? 'Restablecer contraseña' : 'Recuperar acceso'}
            </CardTitle>
            <CardDescription className="mt-1">
              {isResetMode
                ? 'Ingresá una nueva contraseña para completar el cambio.'
                : 'Generá un enlace de recuperación de un solo uso.'}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isResetMode ? (
            <form className="space-y-4" onSubmit={handleConfirmSubmit}>
              <div className="rounded-xl border border-border/70 bg-muted/40 p-3 text-sm text-muted-foreground">
                {validatingToken ? (
                  <span className="flex items-center gap-2">
                    <Spinner className="size-4" />
                    Validando enlace...
                  </span>
                ) : tokenMeta ? (
                  <>
                    <p>
                      Restableciendo contraseña para <span className="font-medium text-foreground">{tokenMeta.email}</span>
                    </p>
                    <p className="mt-1 text-xs">
                      Vence: {new Date(tokenMeta.expiresAt).toLocaleString('es-AR')}
                    </p>
                  </>
                ) : (
                  <p>Necesitás un enlace válido para continuar.</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Nueva contraseña</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pl-9"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    disabled={validatingToken || !tokenMeta || Boolean(successMessage)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className="pl-9"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    disabled={validatingToken || !tokenMeta || Boolean(successMessage)}
                  />
                </div>
              </div>

              {passwordValidation ? (
                <p className="text-sm text-amber-600 dark:text-amber-400">{passwordValidation}</p>
              ) : null}

              {error ? (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {successMessage ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
                  {successMessage}
                </div>
              ) : null}

              <Button
                className="w-full gap-2"
                type="submit"
                disabled={
                  submitting || validatingToken || !tokenMeta || Boolean(passwordValidation) || Boolean(successMessage)
                }
              >
                {submitting ? <Spinner className="size-4" /> : null}
                Actualizar contraseña
              </Button>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={handleRequestSubmit}>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="pl-9"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              {error ? (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}

              {requestSuccess ? (
                <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-700 dark:text-emerald-300">
                  <p>{requestSuccess.message}</p>
                  {requestSuccess.resetUrl ? (
                    <>
                      <p className="text-xs">
                        En este entorno local te dejo el enlace para completar el flujo.
                      </p>
                      <a
                        href={requestSuccess.resetUrl}
                        className="inline-flex items-center gap-2 break-all font-medium text-foreground underline-offset-4 hover:underline"
                      >
                        <LinkIcon className="h-4 w-4" />
                        {requestSuccess.resetUrl}
                      </a>
                    </>
                  ) : null}
                </div>
              ) : null}

              <Button className="w-full gap-2" type="submit" disabled={submitting}>
                {submitting ? <Spinner className="size-4" /> : null}
                Generar enlace
              </Button>
            </form>
          )}

          <Button asChild variant="ghost" className="w-full gap-2">
            <Link to="/login">
              <ArrowLeft className="h-4 w-4" />
              Volver al login
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
