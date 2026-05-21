import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { dateOnlyTimestamp, formatDateInputValue, formatDateOnly } from '@/lib/date-utils';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  Download,
  FileWarning,
  RefreshCw,
  Wallet,
} from 'lucide-react';

type Currency = 'USD' | 'ARS';
type ProjectStatus = 'ACTIVO' | 'EN_PAUSA' | 'CANCELADO' | 'FINALIZADO' | 'CERRADO_COBRADO';
type TaskStatus = 'PENDIENTE' | 'EN_PROCESO' | 'DEVUELTA' | 'REASIGNADA' | 'RESUELTA' | 'CANCELADA';

interface ApiProject {
  id: string;
  title: string;
  status: ProjectStatus;
  currency: Currency;
  amountGross: string | number;
  discountPercent: string | number;
  purchaseOrderNumber: string | null;
  purchaseOrderDate: string | null;
  purchaseOrderPaymentTerm: string | null;
  committedDeliveryDate: string | null;
  deliveredAt: string | null;
  finalizedAt: string | null;
  collectedAt: string | null;
  company?: { id: string; name: string };
  opportunity?: { id: string; title: string; stage: string };
  ownerUser?: { id: string; fullName: string; email: string } | null;
  _count?: { documents: number; activities: number; internalTasks: number; commitments: number };
}

interface ApiTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: string;
  neededBy: string | null;
  company?: { id: string; name: string };
  assigneeUser?: { id: string; fullName: string; email: string } | null;
  assigneeDepartment?: { id: string; key: string; name: string } | null;
}

interface ApiCommitment {
  id: string;
  type: string;
  title: string;
  value: string;
  dueDate: string | null;
  status: string;
  company?: { id: string; name: string };
  opportunity?: { id: string; title: string; stage: string } | null;
  project?: { id: string; title: string; status: string } | null;
}

const projectStatusLabels: Record<ProjectStatus, string> = {
  ACTIVO: 'Activo',
  EN_PAUSA: 'En pausa',
  CANCELADO: 'Cancelado',
  FINALIZADO: 'Finalizado',
  CERRADO_COBRADO: 'Cerrado/cobrado',
};

const collectionAgingBuckets = [
  { key: '0_15', label: '0-15 días', min: 0, max: 15 },
  { key: '16_30', label: '16-30 días', min: 16, max: 30 },
  { key: '31_60', label: '31-60 días', min: 31, max: 60 },
  { key: '60_plus', label: '+60 días', min: 61, max: Number.POSITIVE_INFINITY },
] as const;

function parseAmount(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') {
    return 0;
  }

  return typeof value === 'number' ? value : Number.parseFloat(value);
}

function formatMoney(value: string | number, currency: Currency) {
  return `${currency} ${parseAmount(value).toLocaleString('es-AR', {
    maximumFractionDigits: 0,
  })}`;
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function isBeforeToday(value: string | null) {
  if (!value) {
    return false;
  }

  return dateOnlyTimestamp(value) < dateOnlyTimestamp(formatDateInputValue());
}

function daysSince(value: string | null) {
  if (!value) {
    return null;
  }

  const start = dateOnlyTimestamp(value);
  const now = dateOnlyTimestamp(formatDateInputValue());

  return Math.max(0, Math.floor((now - start) / (1000 * 60 * 60 * 24)));
}

function isOpenTask(status: TaskStatus) {
  return !['RESUELTA', 'CANCELADA'].includes(status);
}

function hasCompletePurchaseOrder(project: ApiProject) {
  return Boolean(
    project.purchaseOrderNumber &&
      project.purchaseOrderDate &&
      project.purchaseOrderPaymentTerm &&
      (project._count?.documents ?? 0) > 0
  );
}

function sumByCurrency(projects: ApiProject[]) {
  return projects.reduce(
    (acc, project) => {
      acc[project.currency] += parseAmount(project.amountGross);
      return acc;
    },
    { USD: 0, ARS: 0 } satisfies Record<Currency, number>
  );
}

function csvCell(value: string | number | null | undefined) {
  const normalized = value === null || value === undefined ? '' : String(value);
  return `"${normalized.replace(/"/g, '""')}"`;
}

function downloadCsv(fileName: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const csv = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const href = window.URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = href;
  link.download = fileName;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(href);
}

function projectExportRows(projects: ApiProject[]) {
  return projects.map((project) => [
    project.title,
    project.company?.name ?? '',
    projectStatusLabels[project.status],
    project.currency,
    parseAmount(project.amountGross),
    parseAmount(project.discountPercent),
    project.purchaseOrderNumber,
    project.purchaseOrderDate ? project.purchaseOrderDate.slice(0, 10) : '',
    project.purchaseOrderPaymentTerm,
    (project._count?.documents ?? 0) > 0 ? 'si' : 'no',
    project.committedDeliveryDate ? project.committedDeliveryDate.slice(0, 10) : '',
    project.finalizedAt ? project.finalizedAt.slice(0, 10) : '',
    project.deliveredAt ? project.deliveredAt.slice(0, 10) : '',
    project.collectedAt ? project.collectedAt.slice(0, 10) : '',
    project.ownerUser?.fullName ?? '',
  ]);
}

function taskExportRows(tasks: ApiTask[]) {
  return tasks.map((task) => [
    task.title,
    task.company?.name ?? '',
    task.status,
    task.priority,
    task.neededBy ? task.neededBy.slice(0, 10) : '',
    task.assigneeUser?.fullName ?? task.assigneeDepartment?.name ?? '',
  ]);
}

export function OperationalReportsView() {
  const { token } = useAuth();
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [tasks, setTasks] = useState<ApiTask[]>([]);
  const [commitments, setCommitments] = useState<ApiCommitment[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!token) {
      setProjects([]);
      setTasks([]);
      setCommitments([]);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [projectPayload, taskPayload, commitmentPayload] = await Promise.all([
        apiRequest<{ projects: ApiProject[] }>('/api/projects', token),
        apiRequest<{ tasks: ApiTask[] }>('/api/internal-tasks', token),
        apiRequest<{ commitments: ApiCommitment[] }>('/api/commitments?status=CONFIRMADO', token),
      ]);

      setProjects(projectPayload.projects);
      setTasks(taskPayload.tasks);
      setCommitments(commitmentPayload.commitments);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar reportes');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReports();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadReports]);

  const report = useMemo(() => {
    const pendingCollections = projects.filter(
      (project) =>
        project.status === 'FINALIZADO' ||
        (project.status !== 'CANCELADO' &&
          project.status !== 'CERRADO_COBRADO' &&
          Boolean(project.finalizedAt || project.deliveredAt) &&
          !project.collectedAt)
    );
    const missingPurchaseOrders = projects.filter(
      (project) =>
        !['CANCELADO', 'CERRADO_COBRADO'].includes(project.status) &&
        !hasCompletePurchaseOrder(project)
    );
    const discountedProjects = projects.filter((project) => parseAmount(project.discountPercent) > 0);
    const deliveryRisks = projects.filter(
      (project) =>
        !['CANCELADO', 'CERRADO_COBRADO'].includes(project.status) &&
        !project.deliveredAt &&
        isBeforeToday(project.committedDeliveryDate)
    );
    const slippedDeliveries = projects.filter(
      (project) =>
        Boolean(project.deliveredAt && project.committedDeliveryDate) &&
        new Date(project.deliveredAt!).getTime() > new Date(project.committedDeliveryDate!).getTime()
    );
    const overdueTasks = tasks.filter((task) => isOpenTask(task.status) && isBeforeToday(task.neededBy));
    const discountApprovals = commitments.filter(
      (commitment) => commitment.type === 'DESCUENTO_APROBADO'
    );
    const collectionAging = collectionAgingBuckets.map((bucket) => {
      const bucketProjects = pendingCollections.filter((project) => {
        const age = daysSince(project.finalizedAt ?? project.deliveredAt) ?? 0;
        return age >= bucket.min && age <= bucket.max;
      });

      return {
        ...bucket,
        count: bucketProjects.length,
        totals: sumByCurrency(bucketProjects),
      };
    });

    return {
      pendingCollections,
      missingPurchaseOrders,
      discountedProjects,
      deliveryRisks,
      slippedDeliveries,
      overdueTasks,
      discountApprovals,
      collectionAging,
      pendingCollectionTotals: sumByCurrency(pendingCollections),
      discountedTotals: sumByCurrency(discountedProjects),
    };
  }, [commitments, projects, tasks]);

  const exportProjects = (fileName: string, rows: ApiProject[]) => {
    downloadCsv(
      fileName,
      [
        'Proyecto',
        'Empresa',
        'Estado',
        'Moneda',
        'Monto bruto',
        'Descuento %',
        'OC',
        'Fecha OC',
        'Plazo OC',
        'OC adjunta',
        'Fecha comprometida',
        'Fecha finalización',
        'Fecha entrega',
        'Fecha cobro',
        'Responsable',
      ],
      projectExportRows(rows)
    );
  };

  const exportOverdueTasks = () => {
    downloadCsv(
      'solicitudes-vencidas.csv',
      ['Solicitud', 'Empresa', 'Estado', 'Prioridad', 'Fecha necesidad', 'Asignado a'],
      taskExportRows(report.overdueTasks)
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <RemoteStateAlert isLoading={isLoading} error={error} onRetry={loadReports} />
      <ViewToolbar
        icon={<BarChart3 className="h-5 w-5" />}
        title="Reportes operativos"
        description="Alertas gerenciales para cierre, cobro, OC, descuentos y cumplimiento interno."
        summary={`${report.pendingCollections.length} pendientes de cobro · ${report.missingPurchaseOrders.length} sin OC completa · ${report.overdueTasks.length} solicitudes vencidas`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="gap-2"
              disabled={report.pendingCollections.length === 0}
              onClick={() => exportProjects('pendientes-de-cobro.csv', report.pendingCollections)}
            >
              <Download className="h-4 w-4" />
              Exportar cobro
            </Button>
            <Button variant="outline" className="gap-2" onClick={() => void loadReports()}>
              <RefreshCw className="h-4 w-4" />
              Actualizar
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <Wallet className="h-4 w-4" />
              Pendiente de cobro
            </p>
            <p className="mt-2 text-2xl font-semibold">{report.pendingCollections.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              USD {report.pendingCollectionTotals.USD.toLocaleString('es-AR')} · ARS{' '}
              {report.pendingCollectionTotals.ARS.toLocaleString('es-AR')}
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <FileWarning className="h-4 w-4" />
              OC incompleta
            </p>
            <p className="mt-2 text-2xl font-semibold">{report.missingPurchaseOrders.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Número, fecha, plazo o adjunto.</p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <CalendarClock className="h-4 w-4" />
              Entrega en riesgo
            </p>
            <p className="mt-2 text-2xl font-semibold">{report.deliveryRisks.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {report.slippedDeliveries.length} entregas fuera de fecha.
            </p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              <ClipboardCheck className="h-4 w-4" />
              Solicitudes vencidas
            </p>
            <p className="mt-2 text-2xl font-semibold">{report.overdueTasks.length}</p>
            <p className="mt-1 text-xs text-muted-foreground">Abiertas con necesidad vencida.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Aging de cobro pendiente</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          {report.collectionAging.map((bucket) => (
            <div key={bucket.key} className="rounded-2xl border bg-muted/20 p-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {bucket.label}
              </p>
              <p className="mt-2 text-2xl font-semibold">{bucket.count}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                USD {bucket.totals.USD.toLocaleString('es-AR')} · ARS{' '}
                {bucket.totals.ARS.toLocaleString('es-AR')}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Pendientes de cobro</CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={report.pendingCollections.length === 0}
              onClick={() => exportProjects('pendientes-de-cobro.csv', report.pendingCollections)}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
          </CardHeader>
          <CardContent>
            {report.pendingCollections.length > 0 ? (
              <div className="flex flex-col gap-3">
                {report.pendingCollections.slice(0, 8).map((project) => (
                  <div key={project.id} className="rounded-2xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{projectStatusLabels[project.status]}</Badge>
                      <Badge variant="secondary">{formatMoney(project.amountGross, project.currency)}</Badge>
                    </div>
                    <Link
                      to={`/proyectos/${project.id}`}
                      className="mt-2 block font-medium text-primary hover:underline"
                    >
                      {project.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {project.company?.name ?? 'Sin empresa'} · finalizado hace{' '}
                      {daysSince(project.finalizedAt ?? project.deliveredAt) ?? 0} días
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No hay proyectos pendientes de cobro.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>OC incompletas</CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={report.missingPurchaseOrders.length === 0}
              onClick={() => exportProjects('oc-incompletas.csv', report.missingPurchaseOrders)}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
          </CardHeader>
          <CardContent>
            {report.missingPurchaseOrders.length > 0 ? (
              <div className="flex flex-col gap-3">
                {report.missingPurchaseOrders.slice(0, 8).map((project) => (
                  <div key={project.id} className="rounded-2xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {!project.purchaseOrderNumber ? <Badge variant="outline">sin número</Badge> : null}
                      {!project.purchaseOrderDate ? <Badge variant="outline">sin fecha</Badge> : null}
                      {!project.purchaseOrderPaymentTerm ? <Badge variant="outline">sin plazo</Badge> : null}
                      {(project._count?.documents ?? 0) === 0 ? (
                        <Badge variant="outline">sin adjunto</Badge>
                      ) : null}
                    </div>
                    <Link
                      to={`/proyectos/${project.id}`}
                      className="mt-2 block font-medium text-primary hover:underline"
                    >
                      {project.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {project.company?.name ?? 'Sin empresa'} · {projectStatusLabels[project.status]}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Todos los proyectos abiertos tienen OC completa.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Descuentos aprobados</CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={report.discountedProjects.length === 0}
              onClick={() => exportProjects('descuentos-aprobados.csv', report.discountedProjects)}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
          </CardHeader>
          <CardContent>
            {report.discountedProjects.length > 0 ? (
              <div className="flex flex-col gap-3">
                {report.discountedProjects.slice(0, 8).map((project) => (
                  <div key={project.id} className="rounded-2xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{parseAmount(project.discountPercent)}% descuento</Badge>
                      <Badge variant="secondary">{formatMoney(project.amountGross, project.currency)}</Badge>
                    </div>
                    <Link
                      to={`/proyectos/${project.id}`}
                      className="mt-2 block font-medium text-primary hover:underline"
                    >
                      {project.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {project.company?.name ?? 'Sin empresa'} · aprobación formal:{' '}
                      {report.discountApprovals.some(
                        (commitment) =>
                          commitment.project?.id === project.id ||
                          commitment.opportunity?.id === project.opportunity?.id
                      )
                        ? 'registrada'
                        : 'revisar compromiso'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No hay proyectos con descuento cargado.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Solicitudes internas vencidas</CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={report.overdueTasks.length === 0}
              onClick={exportOverdueTasks}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
          </CardHeader>
          <CardContent>
            {report.overdueTasks.length > 0 ? (
              <div className="flex flex-col gap-3">
                {report.overdueTasks.slice(0, 8).map((task) => (
                  <div key={task.id} className="rounded-2xl border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="destructive">vencida</Badge>
                      <Badge variant="outline">{task.priority}</Badge>
                    </div>
                    <Link
                      to={`/solicitudes/${task.id}`}
                      className="mt-2 block font-medium text-primary hover:underline"
                    >
                      {task.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {task.company?.name ?? 'Sin empresa'} · asignado a{' '}
                      {task.assigneeUser?.fullName ?? task.assigneeDepartment?.name ?? 'Sin asignar'} ·{' '}
                      {formatDate(task.neededBy)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No hay solicitudes internas vencidas.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {report.deliveryRisks.length > 0 ? (
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-800">
              <AlertTriangle className="h-5 w-5" />
              Fechas comprometidas vencidas
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            {report.deliveryRisks.slice(0, 6).map((project) => (
              <Link
                key={project.id}
                to={`/proyectos/${project.id}`}
                className="rounded-2xl border bg-background p-4 hover:bg-muted/40"
              >
                <p className="font-medium">{project.title}</p>
                <p className="text-sm text-muted-foreground">
                  {project.company?.name ?? 'Sin empresa'} · compromiso{' '}
                  {formatDate(project.committedDeliveryDate)}
                </p>
              </Link>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
