import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import { ArrowRight, Bell, CheckCheck, CheckCircle2, Eye, PauseCircle, RefreshCw } from 'lucide-react';

type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
type NotificationStatus = 'ACTIVE' | 'SNOOZED' | 'RESOLVED';
type StatusFilter = NotificationStatus | 'ALL';
type ScopeFilter = 'mine' | 'all';
type NotificationTypeFilter =
  | 'ALL'
  | 'TASK_ASSIGNED'
  | 'TASK_DUE'
  | 'ACTIVITY_DUE'
  | 'COMMITMENT_DUE'
  | 'CHANGE_PROPOSAL'
  | 'PROJECT_CONVERSION_REQUEST'
  | 'PROJECT_CLOSURE_REQUEST'
  | 'PROJECT_FIDELIZATION_FOLLOW_UP'
  | 'PROJECT_PENDING_COLLECTION'
  | 'PROJECT_COLLECTION_OVERDUE'
  | 'PROJECT_DELIVERY_OVERDUE'
  | 'PROJECT_MISSING_PURCHASE_ORDER'
  | 'PROJECT_MISSING_INVOICE'
  | 'OPPORTUNITY_WON_WITHOUT_PROJECT'
  | 'OPPORTUNITY_STALE'
  | 'PROJECT_STALE'
  | 'OPPORTUNITY_MISSING_CONTACT'
  | 'OPPORTUNITY_MISSING_OWNER';

interface ApiNotification {
  id: string;
  type: string;
  severity: NotificationSeverity;
  status: NotificationStatus;
  title: string;
  message: string | null;
  dueAt: string | null;
  readAt: string | null;
  snoozedUntil: string | null;
  resolvedAt: string | null;
  projectId?: string | null;
  opportunityId?: string | null;
  activityId?: string | null;
  commitmentId?: string | null;
  changeProposalId?: string | null;
  user?: { id: string; fullName: string; email: string } | null;
  task?: { id: string; title: string; status: string; neededBy: string | null } | null;
  activity?: { id: string; subject: string; nextAction: string | null; nextActionDate: string | null } | null;
  commitment?: { id: string; title: string; value: string; dueDate: string | null } | null;
  changeProposal?: { id: string; entityType: string; status: string; title: string } | null;
  department?: { id: string; name: string; key: string } | null;
}

const severityLabels: Record<NotificationSeverity, string> = {
  INFO: 'Info',
  WARNING: 'Atención',
  CRITICAL: 'Crítica',
};

const severityColors: Record<NotificationSeverity, string> = {
  INFO: 'border-slate-300 bg-slate-50 text-slate-700',
  WARNING: 'border-amber-300 bg-amber-50 text-amber-700',
  CRITICAL: 'border-rose-300 bg-rose-50 text-rose-700',
};

const statusLabels: Record<NotificationStatus, string> = {
  ACTIVE: 'Activa',
  SNOOZED: 'Pospuesta',
  RESOLVED: 'Resuelta',
};

const statusColors: Record<NotificationStatus, string> = {
  ACTIVE: 'border-primary/30 bg-primary/10 text-primary',
  SNOOZED: 'border-sky-300 bg-sky-50 text-sky-700',
  RESOLVED: 'border-emerald-300 bg-emerald-50 text-emerald-700',
};

const typeLabels: Record<string, string> = {
  TASK_ASSIGNED: 'Solicitud asignada',
  TASK_DUE: 'Solicitud por vencer',
  ACTIVITY_DUE: 'Actividad vencida',
  COMMITMENT_DUE: 'Compromiso por vencer',
  CHANGE_PROPOSAL: 'Propuesta de cambio',
  PROJECT_CONVERSION_REQUEST: 'Conversión a proyecto',
  PROJECT_CLOSURE_REQUEST: 'Cierre de proyecto',
  PROJECT_FIDELIZATION_FOLLOW_UP: 'Fidelización',
  PROJECT_PENDING_COLLECTION: 'Cobro pendiente',
  PROJECT_COLLECTION_OVERDUE: 'Cobro vencido',
  PROJECT_DELIVERY_OVERDUE: 'Entrega vencida',
  PROJECT_MISSING_PURCHASE_ORDER: 'OC incompleta',
  PROJECT_MISSING_INVOICE: 'Factura incompleta',
  OPPORTUNITY_WON_WITHOUT_PROJECT: 'OC sin proyecto',
  OPPORTUNITY_STALE: 'Oportunidad quieta',
  PROJECT_STALE: 'Proyecto quieto',
  OPPORTUNITY_MISSING_CONTACT: 'Sin contacto',
  OPPORTUNITY_MISSING_OWNER: 'Sin responsable',
};

const typeFilterOptions: Array<{ value: NotificationTypeFilter; label: string }> = [
  { value: 'ALL', label: 'Todos los tipos' },
  { value: 'TASK_ASSIGNED', label: typeLabels.TASK_ASSIGNED },
  { value: 'TASK_DUE', label: typeLabels.TASK_DUE },
  { value: 'ACTIVITY_DUE', label: typeLabels.ACTIVITY_DUE },
  { value: 'COMMITMENT_DUE', label: typeLabels.COMMITMENT_DUE },
  { value: 'CHANGE_PROPOSAL', label: typeLabels.CHANGE_PROPOSAL },
  { value: 'PROJECT_CONVERSION_REQUEST', label: typeLabels.PROJECT_CONVERSION_REQUEST },
  { value: 'PROJECT_CLOSURE_REQUEST', label: typeLabels.PROJECT_CLOSURE_REQUEST },
  { value: 'PROJECT_FIDELIZATION_FOLLOW_UP', label: typeLabels.PROJECT_FIDELIZATION_FOLLOW_UP },
  { value: 'PROJECT_PENDING_COLLECTION', label: typeLabels.PROJECT_PENDING_COLLECTION },
  { value: 'PROJECT_COLLECTION_OVERDUE', label: typeLabels.PROJECT_COLLECTION_OVERDUE },
  { value: 'PROJECT_DELIVERY_OVERDUE', label: typeLabels.PROJECT_DELIVERY_OVERDUE },
  { value: 'PROJECT_MISSING_PURCHASE_ORDER', label: typeLabels.PROJECT_MISSING_PURCHASE_ORDER },
  { value: 'PROJECT_MISSING_INVOICE', label: typeLabels.PROJECT_MISSING_INVOICE },
  { value: 'OPPORTUNITY_WON_WITHOUT_PROJECT', label: typeLabels.OPPORTUNITY_WON_WITHOUT_PROJECT },
  { value: 'OPPORTUNITY_STALE', label: typeLabels.OPPORTUNITY_STALE },
  { value: 'PROJECT_STALE', label: typeLabels.PROJECT_STALE },
  { value: 'OPPORTUNITY_MISSING_CONTACT', label: typeLabels.OPPORTUNITY_MISSING_CONTACT },
  { value: 'OPPORTUNITY_MISSING_OWNER', label: typeLabels.OPPORTUNITY_MISSING_OWNER },
];

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString('es-AR') : 'Sin fecha';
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

export function NotificationsView() {
  const { token, canMutate, isAdmin } = useAuth();
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [criticalCount, setCriticalCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ACTIVE');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | NotificationSeverity>('ALL');
  const [typeFilter, setTypeFilter] = useState<NotificationTypeFilter>('ALL');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('mine');
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      setActiveCount(0);
      setCriticalCount(0);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const searchParams = new URLSearchParams();
      searchParams.set('limit', '100');
      searchParams.set('scope', isAdmin ? scopeFilter : 'mine');

      if (statusFilter !== 'ALL') {
        searchParams.set('status', statusFilter);
      }

      if (severityFilter !== 'ALL') {
        searchParams.set('severity', severityFilter);
      }

      if (typeFilter !== 'ALL') {
        searchParams.set('type', typeFilter);
      }

      const payload = await apiRequest<{
        notifications: ApiNotification[];
        unreadCount: number;
        activeCount: number;
        criticalCount: number;
      }>(`/api/notifications?${searchParams.toString()}`, token);

      setNotifications(payload.notifications);
      setUnreadCount(payload.unreadCount);
      setActiveCount(payload.activeCount);
      setCriticalCount(payload.criticalCount);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar alertas');
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, scopeFilter, severityFilter, statusFilter, token, typeFilter]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const summary = useMemo(() => {
    return notifications.reduce(
      (acc, notification) => {
        acc.total += 1;
        if (!notification.readAt) acc.unread += 1;
        acc.bySeverity[notification.severity] = (acc.bySeverity[notification.severity] ?? 0) + 1;
        acc.byStatus[notification.status] = (acc.byStatus[notification.status] ?? 0) + 1;
        return acc;
      },
      {
        total: 0,
        unread: 0,
        bySeverity: {} as Record<NotificationSeverity, number>,
        byStatus: {} as Record<NotificationStatus, number>,
      }
    );
  }, [notifications]);

  const markAsRead = async (notificationId: string) => {
    if (!token || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/notifications/${notificationId}/read`, token, { method: 'PATCH' });
      await loadNotifications();
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : 'No se pudo marcar la alerta');
    } finally {
      setIsMutating(false);
    }
  };

  const markAllAsRead = async () => {
    if (!token || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest('/api/notifications/read-all', token, { method: 'PATCH' });
      await loadNotifications();
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : 'No se pudieron marcar alertas');
    } finally {
      setIsMutating(false);
    }
  };

  const updateNotificationStatus = async (
    notificationId: string,
    status: NotificationStatus,
    snoozedUntil?: string
  ) => {
    if (!token || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/notifications/${notificationId}/status`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status, snoozedUntil }),
      });
      await loadNotifications();
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar la alerta');
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadNotifications}
      />
      <ViewToolbar
        icon={<Bell className="h-5 w-5" />}
        title="Centro de alertas"
        description="Pendientes operativos derivados de solicitudes, compromisos, oportunidades y proyectos."
        summary={`${activeCount} activas · ${criticalCount} críticas · ${unreadCount} sin ver`}
        actions={
          <>
            <Button variant="outline" className="gap-2" onClick={() => void loadNotifications()}>
              <RefreshCw className="h-4 w-4" />
              Actualizar
            </Button>
            {canMutate ? (
              <Button className="gap-2" onClick={() => void markAllAsRead()}>
                <Eye className="h-4 w-4" />
                Marcar vistas
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 md:grid-cols-4">
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Activas
            </p>
            <p className="mt-2 text-2xl font-semibold">{activeCount}</p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Sin ver
            </p>
            <p className="mt-2 text-2xl font-semibold">{unreadCount}</p>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/50 shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-amber-700">
              Atención visibles
            </p>
            <p className="mt-2 text-2xl font-semibold text-amber-700">
              {summary.bySeverity.WARNING ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card className="border-rose-200 bg-rose-50/50 shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-rose-700">
              Críticas activas
            </p>
            <p className="mt-2 text-2xl font-semibold text-rose-700">{criticalCount}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle>Alertas</CardTitle>
          <div className="grid w-full gap-2 sm:grid-cols-2 lg:w-auto lg:flex lg:flex-row">
            {isAdmin ? (
              <select
                value={scopeFilter}
                onChange={(event) => setScopeFilter(event.target.value as ScopeFilter)}
                className="border-input h-10 min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm lg:h-9"
              >
                <option value="mine">Mis alertas</option>
                <option value="all">Todas las áreas</option>
              </select>
            ) : null}
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="border-input h-10 min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm lg:h-9"
            >
              <option value="ACTIVE">Activas</option>
              <option value="SNOOZED">Pospuestas</option>
              <option value="RESOLVED">Resueltas</option>
              <option value="ALL">Todas</option>
            </select>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as NotificationTypeFilter)}
              className="border-input h-10 min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm lg:h-9"
            >
              {typeFilterOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              value={severityFilter}
              onChange={(event) =>
                setSeverityFilter(event.target.value as 'ALL' | NotificationSeverity)
              }
              className="border-input h-10 min-w-0 rounded-md border bg-transparent px-3 py-1 text-sm lg:h-9"
            >
              <option value="ALL">Todas las severidades</option>
              <option value="CRITICAL">Críticas</option>
              <option value="WARNING">Atención</option>
              <option value="INFO">Info</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {notifications.length > 0 ? (
            <div className="space-y-3">
              {notifications.map((notification) => {
                const link = getNotificationLink(notification);

                return (
                  <div key={notification.id} className="rounded-2xl border p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={statusColors[notification.status]}>
                            {statusLabels[notification.status]}
                          </Badge>
                          <Badge variant="outline" className={severityColors[notification.severity]}>
                            {severityLabels[notification.severity]}
                          </Badge>
                          <Badge variant="outline">
                            {typeLabels[notification.type] ?? notification.type}
                          </Badge>
                          <Badge variant={notification.readAt ? 'secondary' : 'default'}>
                            {notification.readAt ? 'Vista' : 'Sin ver'}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            Vence/ref: {formatDate(notification.dueAt)}
                          </span>
                        </div>
                        <div>
                          <p className="text-base font-semibold">{notification.title}</p>
	                          <p className="text-sm text-muted-foreground">
	                            {notification.message ??
	                              notification.activity?.nextAction ??
	                              notification.activity?.subject ??
	                              notification.commitment?.value ??
	                              notification.changeProposal?.title ??
	                              notification.task?.title ??
	                              'Sin detalle'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {notification.user ? <span>Usuario: {notification.user.fullName}</span> : null}
                          {notification.department ? <span>Área: {notification.department.name}</span> : null}
                          {notification.snoozedUntil ? (
                            <span>Reaparece: {formatDateTime(notification.snoozedUntil)}</span>
                          ) : null}
                          {notification.resolvedAt ? (
                            <span>Resuelta: {formatDateTime(notification.resolvedAt)}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {link ? (
                          <Button className="gap-2" asChild>
                            <Link to={link.to}>
                              {link.label}
                              <ArrowRight className="h-4 w-4" />
                            </Link>
                          </Button>
                        ) : null}
                        {canMutate && !notification.readAt ? (
                          <Button variant="outline" onClick={() => void markAsRead(notification.id)}>
                            <CheckCheck className="h-4 w-4" />
                            Vista
                          </Button>
                        ) : null}
                        {canMutate && notification.status !== 'RESOLVED' ? (
                          <>
                            <Button
                              variant="outline"
                              onClick={() =>
                                void updateNotificationStatus(notification.id, 'SNOOZED', addDaysIso(1))
                              }
                            >
                              <PauseCircle className="h-4 w-4" />
                              24 h
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() =>
                                void updateNotificationStatus(notification.id, 'SNOOZED', addDaysIso(7))
                              }
                            >
                              <PauseCircle className="h-4 w-4" />
                              7 días
                            </Button>
                            <Button onClick={() => void updateNotificationStatus(notification.id, 'RESOLVED')}>
                              <CheckCircle2 className="h-4 w-4" />
                              Resolver
                            </Button>
                          </>
                        ) : null}
                        {canMutate && notification.status === 'SNOOZED' ? (
                          <Button
                            variant="outline"
                            onClick={() => void updateNotificationStatus(notification.id, 'ACTIVE')}
                          >
                            Reactivar
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No hay alertas para los filtros actuales.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
