import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import { ArrowRight, Bell, CheckCircle2, CheckCheck, PauseCircle } from 'lucide-react';

type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
type NotificationStatus = 'ACTIVE' | 'SNOOZED' | 'RESOLVED';

interface ApiNotification {
  id: string;
  type: string;
  severity: NotificationSeverity;
  status: NotificationStatus;
  title: string;
  message: string | null;
  dueAt: string | null;
  readAt: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  activityId?: string | null;
  commitmentId?: string | null;
  changeProposalId?: string | null;
  task?: { id: string; title: string; status: string; neededBy: string | null } | null;
  activity?: { id: string; subject: string; nextAction: string | null; nextActionDate: string | null } | null;
  changeProposal?: { id: string; entityType: string; status: string; title: string } | null;
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function addDaysIso(days: number) {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate.toISOString();
}

function getNotificationLink(notification: ApiNotification) {
  if (notification.task) {
    return { to: `/solicitudes/${notification.task.id}`, label: 'Abrir solicitud' };
  }

  if (notification.changeProposal) {
    if (notification.projectId) {
      return { to: `/proyectos/${notification.projectId}`, label: 'Revisar propuesta' };
    }

    if (notification.opportunityId) {
      return { to: `/oportunidades/${notification.opportunityId}`, label: 'Revisar propuesta' };
    }
  }

  if (notification.activity) {
    return { to: `/actividades/${notification.activity.id}`, label: 'Abrir actividad' };
  }

  if (notification.projectId) {
    return { to: `/proyectos/${notification.projectId}`, label: 'Abrir proyecto' };
  }

  if (notification.opportunityId) {
    return { to: `/oportunidades/${notification.opportunityId}`, label: 'Abrir oportunidad' };
  }

  if (notification.commitmentId) {
    return { to: '/solicitudes', label: 'Abrir solicitudes' };
  }

  return null;
}

export function NotificationBell() {
  const { token, canMutate } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [criticalCount, setCriticalCount] = useState(0);

  const loadNotifications = useCallback(async () => {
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
    }>('/api/notifications?status=ACTIVE&limit=10', token);
    setNotifications(payload.notifications);
    setActiveCount(payload.activeCount);
    setCriticalCount(payload.criticalCount);
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotifications().catch(() => {
        setNotifications([]);
        setActiveCount(0);
        setCriticalCount(0);
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadNotifications]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOpen(false);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [location.hash, location.pathname, location.search]);

  const markAsRead = async (notificationId: string) => {
    if (!token || !canMutate) {
      return;
    }

    await apiRequest(`/api/notifications/${notificationId}/read`, token, { method: 'PATCH' });
    await loadNotifications();
  };

  const updateNotificationStatus = async (
    notificationId: string,
    status: NotificationStatus,
    snoozedUntil?: string
  ) => {
    if (!token || !canMutate) {
      return;
    }

    await apiRequest(`/api/notifications/${notificationId}/status`, token, {
      method: 'PATCH',
      body: JSON.stringify({ status, snoozedUntil }),
    });
    await loadNotifications();
  };

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) {
        void loadNotifications();
      }
    },
    [loadNotifications]
  );

  const closeMenu = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className="relative rounded-2xl" aria-label="Alertas">
          <Bell className="h-4 w-4" />
          {activeCount > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {activeCount > 9 ? '9+' : activeCount}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(92vw,26rem)]">
        <DropdownMenuLabel className="flex items-center justify-between gap-3">
          <span>Alertas activas</span>
          <div className="flex items-center gap-2">
            {criticalCount > 0 ? <Badge variant="destructive">{criticalCount} críticas</Badge> : null}
            <Badge variant={activeCount > 0 ? 'default' : 'secondary'}>{activeCount}</Badge>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="px-3 pb-2">
          <Button asChild variant="outline" size="sm" className="w-full">
            <Link to="/alertas" onClick={closeMenu}>
              Ver centro de alertas
            </Link>
          </Button>
        </div>
        {notifications.length > 0 ? (
          notifications.map((notification) => {
            const notificationLink = getNotificationLink(notification);

            return (
              <DropdownMenuItem key={notification.id} className="items-start gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={notification.severity === 'CRITICAL' ? 'destructive' : 'outline'}
                      className="text-[10px]"
                    >
                      {notification.severity}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDate(notification.dueAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium">{notification.title}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {notification.message ??
                      notification.activity?.nextAction ??
                      notification.activity?.subject ??
                      notification.changeProposal?.title ??
                      notification.task?.title ??
                      'Sin detalle'}
                  </p>
                  {notificationLink ? (
                    <Button asChild variant="outline" size="sm" className="mt-2 h-8 rounded-xl text-xs">
                      <Link to={notificationLink.to} onClick={closeMenu}>
                        {notificationLink.label}
                        <ArrowRight className="ml-1 h-3 w-3" />
                      </Link>
                    </Button>
                  ) : null}
                </div>
                {canMutate ? (
                  <div className="flex shrink-0 flex-col gap-1">
                    {!notification.readAt ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Marcar vista"
                        onClick={(event) => {
                          event.preventDefault();
                          void markAsRead(notification.id);
                        }}
                      >
                        <CheckCheck className="h-4 w-4" />
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="Posponer 24 h"
                      onClick={(event) => {
                        event.preventDefault();
                        void updateNotificationStatus(notification.id, 'SNOOZED', addDaysIso(1));
                      }}
                    >
                      <PauseCircle className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      title="Resolver"
                      onClick={(event) => {
                        event.preventDefault();
                        void updateNotificationStatus(notification.id, 'RESOLVED');
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </DropdownMenuItem>
            );
          })
        ) : (
          <div className="p-4 text-sm text-muted-foreground">No hay alertas activas.</div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
