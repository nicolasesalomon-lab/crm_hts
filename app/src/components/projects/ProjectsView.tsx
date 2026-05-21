import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { InternalTaskFormDialog } from '@/components/internal-tasks/InternalTaskFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import { BriefcaseBusiness, Calendar, DollarSign, RefreshCw } from 'lucide-react';

type ProjectStatus = 'ACTIVO' | 'EN_PAUSA' | 'CANCELADO' | 'FINALIZADO' | 'CERRADO_COBRADO';
type Currency = 'USD' | 'ARS';

interface ApiProject {
  id: string;
  title: string;
  status: ProjectStatus;
  currency: Currency;
  amountNet: string | number;
  taxPercent: string | number;
  discountPercent: string | number;
  amountGross: string | number;
  purchaseOrderNumber: string | null;
  purchaseOrderDate: string | null;
  purchaseOrderPaymentTerm: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  expectedDeliveryDate: string | null;
  committedDeliveryDate: string | null;
  collectedAt: string | null;
  updatedAt: string;
  company?: { id: string; name: string };
  opportunity?: { id: string; title: string; stage: string };
  ownerUser?: { id: string; fullName: string; email: string } | null;
  _count?: { activities: number; internalTasks: number; commitments: number; documents: number };
}

const statusLabels: Record<ProjectStatus, string> = {
  ACTIVO: 'Activo',
  EN_PAUSA: 'En pausa',
  CANCELADO: 'Cancelado',
  FINALIZADO: 'Finalizado',
  CERRADO_COBRADO: 'Cerrado/cobrado',
};

const statusColors: Record<ProjectStatus, string> = {
  ACTIVO: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  EN_PAUSA: 'border-amber-300 bg-amber-50 text-amber-700',
  CANCELADO: 'border-rose-300 bg-rose-50 text-rose-700',
  FINALIZADO: 'border-sky-300 bg-sky-50 text-sky-700',
  CERRADO_COBRADO: 'border-slate-300 bg-slate-100 text-slate-700',
};

function parseAmount(value: string | number) {
  return typeof value === 'number' ? value : Number.parseFloat(value);
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function formatMoney(value: string | number, currency: Currency) {
  return `${currency} ${parseAmount(value).toLocaleString('es-AR', {
    maximumFractionDigits: 0,
  })}`;
}

export function ProjectsView() {
  const { token, canMutate, isAdmin, user } = useAuth();
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [taskSeedProject, setTaskSeedProject] = useState<ApiProject | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    if (!token) {
      setProjects([]);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const payload = await apiRequest<{ projects: ApiProject[] }>('/api/projects', token);
      setProjects(payload.projects);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'No se pudieron cargar proyectos');
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const totals = useMemo(() => {
    return projects.reduce(
      (acc, project) => {
        acc.count += 1;
        acc.byStatus[project.status] = (acc.byStatus[project.status] ?? 0) + 1;
        acc.byCurrency[project.currency] =
          (acc.byCurrency[project.currency] ?? 0) + parseAmount(project.amountGross);
        return acc;
      },
      {
        count: 0,
        byStatus: {} as Record<ProjectStatus, number>,
        byCurrency: {} as Record<Currency, number>,
      }
    );
  }, [projects]);

  const canManageProject = (project: ApiProject) =>
    canMutate && (isAdmin || project.ownerUser?.id === user?.id);

  return (
    <div className="space-y-4">
      <RemoteStateAlert isLoading={isLoading} error={error} onRetry={loadProjects} />
      <ViewToolbar
        icon={<BriefcaseBusiness className="h-5 w-5" />}
        title="Proyectos"
        description="Ventas ganadas en ejecución hasta entrega y cobro."
        summary={`${totals.count} proyectos · USD ${(totals.byCurrency.USD ?? 0).toLocaleString('es-AR')} · ARS ${(totals.byCurrency.ARS ?? 0).toLocaleString('es-AR')}`}
        actions={
          <Button variant="outline" className="gap-2" onClick={() => void loadProjects()}>
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </Button>
        }
      />

      <div className="grid gap-3 md:grid-cols-5">
        {(Object.keys(statusLabels) as ProjectStatus[]).map((status) => (
          <Card key={status} className="shadow-none">
            <CardContent className="p-4">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {statusLabels[status]}
              </p>
              <p className="mt-2 text-2xl font-semibold">{totals.byStatus[status] ?? 0}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Listado operativo</CardTitle>
        </CardHeader>
        <CardContent>
          {projects.length > 0 ? (
            <div className="space-y-3">
              {projects.map((project) => (
                <div key={project.id} className="rounded-2xl border p-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className={statusColors[project.status]}>
                          {statusLabels[project.status]}
                        </Badge>
                        <Badge variant="secondary">{project.currency}</Badge>
                        {project.purchaseOrderNumber ? (
                          <Badge variant="outline">OC {project.purchaseOrderNumber}</Badge>
                        ) : null}
                        {project.invoiceNumber ? (
                          <Badge variant="outline">Factura {project.invoiceNumber}</Badge>
                        ) : null}
                      </div>
                      <div>
                        <Link
                          to={`/proyectos/${project.id}`}
                          className="text-base font-semibold text-primary hover:underline"
                        >
                          {project.title}
                        </Link>
                        <p className="text-sm text-muted-foreground">
                          {project.company?.name ?? 'Sin empresa'} · Responsable:{' '}
                          {project.ownerUser?.fullName ?? 'Sin asignar'}
                        </p>
                      </div>
                      {project.opportunity ? (
                        <Button variant="link" className="h-auto p-0 text-sm" asChild>
                          <Link to={`/oportunidades/${project.opportunity.id}`}>
                            Abrir oportunidad origen
                          </Link>
                        </Button>
                      ) : null}
                      {canManageProject(project) ? (
                        <div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setTaskSeedProject(project)}
                          >
                            Delegar solicitud
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-2 text-sm sm:grid-cols-2 lg:min-w-[30rem]">
                      <div className="rounded-xl bg-muted/40 p-3">
                        <p className="flex items-center gap-2 text-muted-foreground">
                          <DollarSign className="h-4 w-4" />
                          Neto / bruto
                        </p>
                        <p className="mt-1 font-medium">
                          {formatMoney(project.amountNet, project.currency)} /{' '}
                          {formatMoney(project.amountGross, project.currency)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Impuesto {parseAmount(project.taxPercent)}% · Descuento{' '}
                          {parseAmount(project.discountPercent)}%
                        </p>
                      </div>
                      <div className="rounded-xl bg-muted/40 p-3">
                        <p className="flex items-center gap-2 text-muted-foreground">
                          <Calendar className="h-4 w-4" />
                          Fechas
                        </p>
                        <p className="mt-1 font-medium">
                          Compromiso: {formatDate(project.committedDeliveryDate)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Cobro: {formatDate(project.collectedAt)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Factura: {formatDate(project.invoiceDate)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Plazo OC: {project.purchaseOrderPaymentTerm ?? 'Sin dato'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span>{project._count?.activities ?? 0} actividades</span>
                    <span>·</span>
                    <span>{project._count?.internalTasks ?? 0} solicitudes</span>
                    <span>·</span>
                    <span>{project._count?.commitments ?? 0} compromisos</span>
                    <span>·</span>
                    <span>{project._count?.documents ?? 0} documentos</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Todavía no hay proyectos. Convertí una oportunidad ganada para crear el primero.
            </p>
          )}
        </CardContent>
      </Card>

      {taskSeedProject ? (
        <InternalTaskFormDialog
          open={canManageProject(taskSeedProject)}
          companyName={taskSeedProject.company?.name ?? ''}
          companyId={taskSeedProject.company?.id ?? null}
          opportunityId={taskSeedProject.opportunity?.id ?? null}
          projectId={taskSeedProject.id}
          defaultTitle={`Gestionar proyecto: ${taskSeedProject.title}`}
          onOpenChange={(open) => {
            if (!open) {
              setTaskSeedProject(null);
            }
          }}
          onSaved={loadProjects}
        />
      ) : null}
    </div>
  );
}
