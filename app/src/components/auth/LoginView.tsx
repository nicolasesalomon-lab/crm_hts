import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Lock, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { useAuth } from '@/lib/auth'
import { isPasswordResetEnabled } from '@/lib/features'

export function LoginView() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isAuthenticated, status } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const redirectTo = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/dashboard'

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      await login(email, password)
      navigate(redirectTo, { replace: true })
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo iniciar sesión')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="hts-auth-screen relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <Card className="crm-panel relative z-10 w-full max-w-md border-border/70 bg-card/95 shadow-xl backdrop-blur">
        <CardHeader className="space-y-4">
          <div className="hts-logo-tile flex h-16 w-32 items-center justify-center rounded-2xl px-4">
            <img src="/brand/logo-hts.webp" alt="HTS" className="relative z-10 h-10 w-full object-contain" />
          </div>
          <div>
            <CardTitle className="text-2xl">Ingresar al CRM</CardTitle>
            <CardDescription className="mt-1">
              Gestión comercial HTS para oportunidades, proyectos y clientes.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form className="space-y-4" onSubmit={handleSubmit}>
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

            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="pl-9"
                  autoComplete="current-password"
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

            <Button className="w-full gap-2" type="submit" disabled={submitting || status === 'loading'}>
              {submitting || status === 'loading' ? <Spinner className="size-4" /> : null}
              Ingresar
            </Button>

            {isPasswordResetEnabled ? (
              <Button asChild variant="ghost" className="w-full">
                <Link to="/reset-password">Olvidé mi contraseña</Link>
              </Button>
            ) : null}
          </form>

        </CardContent>
      </Card>
    </div>
  )
}
