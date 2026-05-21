import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import { AlertTriangle, ArrowRight, Bell } from 'lucide-react';

type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

interface ApiNotification {
  id: string;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string | null;
  dueAt: string | null;
  activityId?: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  task?: { id: string; title: string } | null;
  activity?: { id: string; subject: string; nextAction: string | null } | null;
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function getNotificationLink(notification: ApiNotification) {
  if (notification.task) return `/solicitudes/${notification.task.id}`;
  if (notification.activity) return `/actividades/${notification.activity.id}`;
  if (notification.projectId) return `/proyectos/${notification.projectId}`;
  if (notification.opportunityId) return `/oportunidades/${notification.opportunityId}`;
  return '/alertas';
}

export function DashboardAlertsPanel() {
  const { token } = useAuth();
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [criticalCount, setCriticalCount] = useState(0);

  const loadAlerts = useCallback(async () => {
    if (!token) {
      setNotifications([]);
      setActiveCount(0);
      setCriticalCount(0);
      return;
    }

    const payload = await apiRequest<{
      notifications: ApiNotification[];
      activeCount: number;
      criticalCount: number;
    }>('/api/notifications?status=ACTIVE&limit=5', token);

    setNotifications(payload.notifications);
    setActiveCount(payload.activeCount);
    setCriticalCount(payload.criticalCount);
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAlerts().catch(() => {
        setNotifications([]);
        setActiveCount(0);
        setCriticalCount(0);
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadAlerts]);

  if (activeCount === 0) {
    return null;
  }

  return (
    <Card className="border-primary/25 bg-primary/5 shadow-none">
      <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <Bell className="h-4 w-4 text-primary" />
            Alertas operativas
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeCount} activas · {criticalCount} críticas
          </p>
        </div>
        <Button asChild variant="outline" className="rounded-xl">
          <Link to="/alertas">
            Ver centro
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
        {notifications.map((notification) => (
          <Link
            key={notification.id}
            to={getNotificationLink(notification)}
            className="rounded-xl border border-border/80 bg-card/85 p-3 transition-colors hover:border-primary/40 hover:bg-card"
          >
            <div className="flex items-center justify-between gap-2">
              <Badge variant={notification.severity === 'CRITICAL' ? 'destructive' : 'outline'}>
                {notification.severity === 'CRITICAL' ? 'Crítica' : 'Atención'}
              </Badge>
              {notification.severity === 'CRITICAL' ? (
                <AlertTriangle className="h-4 w-4 text-destructive" />
              ) : null}
            </div>
            <p className="mt-2 line-clamp-2 text-sm font-medium">{notification.title}</p>
            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
              {notification.message ?? 'Sin detalle'}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">Ref: {formatDate(notification.dueAt)}</p>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
