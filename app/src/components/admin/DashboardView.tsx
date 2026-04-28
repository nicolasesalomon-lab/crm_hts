import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { Activity, RefreshCw, ShieldCheck, UserCog, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { ViewToolbar } from '@/components/ViewToolbar';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

interface AdminStatsResponse {
  users: {
    total: number;
    active: number;
    admins: number;
    readOnly: number;
  };
  audit: {
    total: number;
    lastNDays: number;
    auditsByDay: Array<{
      date: string;
      count: number;
    }>;
    latest: Array<{
      id: string;
      action: string;
      entityType: string;
      createdAt: string;
      actorName: string;
    }>;
  };
}

export function AdminDashboardView() {
  const { token } = useAuth();
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!token) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await apiRequest<AdminStatsResponse>('/api/admin/stats?days=7', token);
      setStats(response);
    } catch (loadError) {
      const nextError =
        loadError instanceof Error ? loadError.message : 'No se pudieron cargar las estadísticas';
      setError(nextError);
      toast.error(nextError);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const chartData = useMemo(
    () =>
      (stats?.audit.auditsByDay ?? []).map((item) => ({
        ...item,
        shortDate: new Date(`${item.date}T00:00:00`).toLocaleDateString('es-AR', {
          day: '2-digit',
          month: '2-digit',
        }),
      })),
    [stats]
  );

  return (
    <div className="space-y-6">
      <ViewToolbar
        icon={<ShieldCheck className="h-5 w-5" />}
        title="Estadísticas admin"
        description="Usuarios y actividad reciente."
        summary={
          stats
            ? `${stats.users.total} usuarios · ${stats.audit.total} eventos auditados · ${stats.audit.lastNDays} en los últimos 7 días`
            : 'Cargando estadísticas administrativas'
        }
        actions={
          <Button variant="outline" className="gap-2" onClick={() => void loadStats()} disabled={loading}>
            {loading ? <Spinner className="size-4" /> : <RefreshCw className="h-4 w-4" />}
            Recargar
          </Button>
        }
      />

      {error ? (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      ) : null}

      {loading && !stats ? (
        <div className="flex min-h-[28vh] items-center justify-center">
          <Spinner className="size-5" />
        </div>
      ) : null}

      {stats ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Usuarios
                  </p>
                  <p className="mt-2 text-2xl font-semibold">{stats.users.total}</p>
                </div>
                <Users className="h-5 w-5 text-primary" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Activos
                  </p>
                  <p className="mt-2 text-2xl font-semibold">{stats.users.active}</p>
                </div>
                <UserCog className="h-5 w-5 text-sky-500" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Admins
                  </p>
                  <p className="mt-2 text-2xl font-semibold">{stats.users.admins}</p>
                </div>
                <ShieldCheck className="h-5 w-5 text-emerald-500" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Auditoría 7d
                  </p>
                  <p className="mt-2 text-2xl font-semibold">{stats.audit.lastNDays}</p>
                </div>
                <Activity className="h-5 w-5 text-amber-500" />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Auditorías por día</CardTitle>
              </CardHeader>
              <CardContent className="h-[280px] min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="shortDate" tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                    <Tooltip
                      formatter={(value: number) => [`${value}`, 'Eventos']}
                      labelFormatter={(value) => `Día ${value}`}
                    />
                    <Bar dataKey="count" radius={[8, 8, 0, 0]} fill="hsl(var(--primary))" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Últimos eventos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {stats.audit.latest.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Todavía no hay eventos auditados.</p>
                ) : (
                  stats.audit.latest.map((item) => (
                    <div key={item.id} className="rounded-2xl border border-border/70 bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium uppercase tracking-[0.14em] text-xs text-muted-foreground">
                          {item.entityType}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(item.createdAt).toLocaleString('es-AR')}
                        </p>
                      </div>
                      <p className="mt-2 text-sm font-semibold">{item.action}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{item.actorName}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
