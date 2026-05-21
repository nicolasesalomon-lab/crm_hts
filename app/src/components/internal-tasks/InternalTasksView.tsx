import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CommitmentFormDialog,
  type CommitmentSourceTask,
} from '@/components/internal-tasks/CommitmentFormDialog';
import { InternalTaskFormDialog } from '@/components/internal-tasks/InternalTaskFormDialog';
import { InternalTaskStatusDialog } from '@/components/internal-tasks/InternalTaskStatusDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  RefreshCw,
  RotateCcw,
  Send,
  Undo2,
} from 'lucide-react';

type TaskStatus = 'PENDIENTE' | 'EN_PROCESO' | 'DEVUELTA' | 'REASIGNADA' | 'RESUELTA' | 'CANCELADA';
type Priority = 'ALTA' | 'MEDIA' | 'BAJA';
type TaskScope = 'assigned' | 'requested' | 'all';

interface TaskPermissions {
  canUpdate: boolean;
  canCreateCommitment: boolean;
  canDelete: boolean;
}

interface ApiInternalTask {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  neededBy: string | null;
  response: string | null;
  createdAt: string;
  company?: { id: string; name: string };
  opportunity?: { id: string; title: string; stage: string } | null;
  project?: { id: string; title: string; status: string } | null;
  activity?: { id: string; subject: string; happenedAt: string } | null;
  requesterUser?: { id: string; fullName: string; email: string } | null;
  assigneeUser?: { id: string; fullName: string; email: string } | null;
  assigneeDepartment?: { id: string; key: string; name: string } | null;
  permissions?: TaskPermissions;
  commitments?: Array<{
    id: string;
    title: string;
    value: string;
    dueDate: string | null;
    status: string;
  }>;
}

const statusLabels: Record<TaskStatus, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROCESO: 'En proceso',
  DEVUELTA: 'Devuelta',
  REASIGNADA: 'Reasignada',
  RESUELTA: 'Resuelta',
  CANCELADA: 'Cancelada',
};

const statusColors: Record<TaskStatus, string> = {
  PENDIENTE: 'border-amber-300 bg-amber-50 text-amber-700',
  EN_PROCESO: 'border-sky-300 bg-sky-50 text-sky-700',
  DEVUELTA: 'border-cyan-300 bg-cyan-50 text-cyan-700',
  REASIGNADA: 'border-blue-300 bg-blue-50 text-blue-700',
  RESUELTA: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  CANCELADA: 'border-slate-300 bg-slate-100 text-slate-700',
};

const priorityColors: Record<Priority, string> = {
  ALTA: 'border-rose-300 bg-rose-50 text-rose-700',
  MEDIA: 'border-amber-300 bg-amber-50 text-amber-700',
  BAJA: 'border-slate-300 bg-slate-100 text-slate-700',
};

const scopeLabels: Record<TaskScope, string> = {
  assigned: 'Asignadas a mí/mi área',
  requested: 'Solicitadas por mí',
  all: 'Todas',
};

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function isOverdue(value: string | null) {
  if (!value) {
    return false;
  }

  return new Date(value).getTime() < Date.now();
}

function isOpenStatus(status: TaskStatus) {
  return !['RESUELTA', 'CANCELADA'].includes(status);
}

export function InternalTasksView() {
  const { token, canMutate, isReadOnly } = useAuth();
  const [tasks, setTasks] = useState<ApiInternalTask[]>([]);
  const [commitmentTask, setCommitmentTask] = useState<CommitmentSourceTask | null>(null);
  const [reassignTask, setReassignTask] = useState<ApiInternalTask | null>(null);
  const [statusAction, setStatusAction] = useState<{
    task: ApiInternalTask;
    status: Extract<TaskStatus, 'RESUELTA' | 'DEVUELTA'>;
  } | null>(null);
  const [scope, setScope] = useState<TaskScope>(() => (isReadOnly ? 'all' : 'assigned'));
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    if (!token) {
      setTasks([]);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const queryByScope: Record<TaskScope, string> = {
        assigned: 'assignedToMe=true',
        requested: 'requestedByMe=true',
        all: '',
      };
      const query = queryByScope[scope];
      const payload = await apiRequest<{ tasks: ApiInternalTask[] }>(
        `/api/internal-tasks${query ? `?${query}` : ''}`,
        token
      );
      setTasks(payload.tasks);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'No se pudieron cargar solicitudes'
      );
    } finally {
      setIsLoading(false);
    }
  }, [scope, token]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const updateTaskStatus = async (
    task: ApiInternalTask,
    status: TaskStatus,
    response?: string | null
  ) => {
    if (!token) {
      return;
    }

    await apiRequest<{ task: ApiInternalTask }>(`/api/internal-tasks/${task.id}`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        ...(response ? { response } : {}),
      }),
    });
  };

  const patchTaskStatus = async (
    task: ApiInternalTask,
    status: TaskStatus,
    response?: string | null
  ) => {
    if (!token || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await updateTaskStatus(task, status, response);
      await loadTasks();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar la solicitud'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const requestStatusUpdate = (
    task: ApiInternalTask,
    status: Extract<TaskStatus, 'RESUELTA' | 'DEVUELTA'> | 'EN_PROCESO'
  ) => {
    if (status === 'EN_PROCESO') {
      void patchTaskStatus(task, status);
      return;
    }

    setStatusAction({ task, status });
  };

  const handleReassigned = async () => {
    if (!reassignTask) {
      return;
    }

    await patchTaskStatus(reassignTask, 'REASIGNADA', 'Reasignada desde la solicitud original.');
    setReassignTask(null);
  };

  const summary = useMemo(() => {
    const open = tasks.filter((task) => !['RESUELTA', 'CANCELADA'].includes(task.status));
    const overdue = open.filter((task) => isOverdue(task.neededBy));

    return {
      open: open.length,
      overdue: overdue.length,
      resolved: tasks.filter((task) => task.status === 'RESUELTA').length,
    };
  }, [tasks]);

  return (
    <div className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadTasks}
      />
      <ViewToolbar
        icon={<ClipboardCheck className="h-5 w-5" />}
        title="Solicitudes internas"
        description="Trabajo delegado a personas o áreas, con fecha de necesidad y trazabilidad."
        summary={`${summary.open} abiertas · ${summary.overdue} vencidas · ${summary.resolved} resueltas`}
        actions={
          <Button variant="outline" className="gap-2" onClick={() => void loadTasks()}>
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2">
          {(Object.keys(scopeLabels) as TaskScope[]).map((item) => (
            <Button
              key={item}
              variant={scope === item ? 'default' : 'outline'}
              size="sm"
              onClick={() => setScope(item)}
            >
              {scopeLabels[item]}
            </Button>
          ))}
        </div>
      </ViewToolbar>

      <div className="grid gap-3 md:grid-cols-3">
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Abiertas
            </p>
            <p className="mt-2 text-2xl font-semibold">{summary.open}</p>
          </CardContent>
        </Card>
        <Card className="border-rose-200 bg-rose-50/50 shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-rose-700">
              Vencidas
            </p>
            <p className="mt-2 text-2xl font-semibold text-rose-700">{summary.overdue}</p>
          </CardContent>
        </Card>
        <Card className="shadow-none">
          <CardContent className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Resueltas
            </p>
            <p className="mt-2 text-2xl font-semibold">{summary.resolved}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{scopeLabels[scope]}</CardTitle>
        </CardHeader>
        <CardContent>
          {tasks.length > 0 ? (
            <div className="space-y-3">
              {tasks.map((task) => {
                const isOpenTask = isOpenStatus(task.status);
                const overdue = isOverdue(task.neededBy) && isOpenTask;
                const canOperateTask = canMutate && task.permissions?.canUpdate !== false;
                const canCommitTask = canMutate && task.permissions?.canCreateCommitment !== false;

                return (
                  <div key={task.id} className="rounded-2xl border p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className={statusColors[task.status]}>
                            {statusLabels[task.status]}
                          </Badge>
                          <Badge variant="outline" className={priorityColors[task.priority]}>
                            {task.priority}
                          </Badge>
                          {overdue ? <Badge variant="destructive">Vencida</Badge> : null}
                        </div>
                        <div>
                          <Link
                            to={`/solicitudes/${task.id}`}
                            className="text-base font-semibold text-primary hover:underline"
                          >
                            {task.title}
                          </Link>
                          <p className="text-sm text-muted-foreground">
                            {task.company?.name ?? 'Sin empresa'} · Solicitó:{' '}
                            {task.requesterUser?.fullName ?? 'Sin dato'}
                          </p>
                        </div>
                        {task.description ? (
                          <p className="max-w-3xl text-sm text-muted-foreground">{task.description}</p>
                        ) : null}
                      </div>

                      <div className="grid gap-2 text-sm sm:grid-cols-2 lg:min-w-[28rem]">
                        <div className="rounded-xl bg-muted/40 p-3">
                          <p className="flex items-center gap-2 text-muted-foreground">
                            <Clock className="h-4 w-4" />
                            Necesidad
                          </p>
                          <p className="mt-1 font-medium">{formatDate(task.neededBy)}</p>
                        </div>
                        <div className="rounded-xl bg-muted/40 p-3">
                          <p className="text-muted-foreground">Asignado a</p>
                          <p className="mt-1 font-medium">
                            {task.assigneeUser?.fullName ??
                              task.assigneeDepartment?.name ??
                              'Sin asignar'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {task.opportunity ? (
                        <Button variant="link" className="h-auto p-0 text-sm" asChild>
                          <Link to={`/oportunidades/${task.opportunity.id}`}>
                            Oportunidad: {task.opportunity.title}
                          </Link>
                        </Button>
                      ) : null}
                      {task.project ? (
                        <Button variant="link" className="h-auto p-0 text-sm" asChild>
                          <Link to={`/proyectos/${task.project.id}`}>
                            Proyecto: {task.project.title}
                          </Link>
                        </Button>
                      ) : null}
                    </div>

                    {task.response ? (
                      <div className="mt-3 rounded-xl border border-dashed bg-muted/30 p-3 text-sm">
                        <p className="font-medium">Última respuesta</p>
                        <p className="mt-1 text-muted-foreground">{task.response}</p>
                      </div>
                    ) : null}

                    {task.commitments && task.commitments.length > 0 ? (
                      <div className="mt-3 rounded-xl border border-dashed bg-muted/30 p-3 text-sm">
                        <p className="font-medium">Compromisos registrados</p>
                        <div className="mt-2 flex flex-col gap-2">
                          {task.commitments.map((commitment) => (
                            <div key={commitment.id}>
                              <p className="font-medium">{commitment.title}</p>
                              <p className="text-muted-foreground">{commitment.value}</p>
                              <p className="text-xs text-muted-foreground">
                                {commitment.status} · {formatDate(commitment.dueDate)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" className="gap-2" asChild>
                        <Link to={`/solicitudes/${task.id}`}>
                          Abrir solicitud
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </Button>
                      {canOperateTask && !isOpenTask ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-2"
                          onClick={() => void patchTaskStatus(task, 'PENDIENTE')}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Reabrir
                        </Button>
                      ) : null}
                      {canOperateTask && isOpenTask && task.status === 'PENDIENTE' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-2"
                          onClick={() => requestStatusUpdate(task, 'EN_PROCESO')}
                        >
                          <RotateCcw className="h-4 w-4" />
                          Tomar
                        </Button>
                      ) : null}
                      {canOperateTask && isOpenTask ? (
                        <>
                          <Button
                            size="sm"
                            className="gap-2"
                            onClick={() => requestStatusUpdate(task, 'RESUELTA')}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            Resolver
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-2"
                            onClick={() => requestStatusUpdate(task, 'DEVUELTA')}
                          >
                            <Undo2 className="h-4 w-4" />
                            Devolver
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-2"
                            disabled={!task.company?.id}
                            onClick={() => setReassignTask(task)}
                          >
                            <Send className="h-4 w-4" />
                            Reasignar
                          </Button>
                        </>
                      ) : null}
                      {canCommitTask && task.status !== 'CANCELADA' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-2"
                          onClick={() =>
                            setCommitmentTask({
                              id: task.id,
                              title: task.title,
                              neededBy: task.neededBy,
                            })
                          }
                        >
                          <FileCheck2 className="h-4 w-4" />
                          Crear compromiso
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay solicitudes para el alcance seleccionado.
            </p>
          )}
        </CardContent>
      </Card>

      <CommitmentFormDialog
        open={Boolean(commitmentTask)}
        task={commitmentTask}
        onOpenChange={(open) => {
          if (!open) {
            setCommitmentTask(null);
          }
        }}
        onSaved={loadTasks}
      />
      <InternalTaskFormDialog
        open={canMutate && Boolean(reassignTask)}
        companyName={reassignTask?.company?.name ?? ''}
        companyId={reassignTask?.company?.id ?? null}
        opportunityId={reassignTask?.opportunity?.id ?? null}
        projectId={reassignTask?.project?.id ?? null}
        activityId={reassignTask?.activity?.id ?? null}
        parentTaskId={reassignTask?.id ?? null}
        defaultTitle={reassignTask ? `Reasignar: ${reassignTask.title}` : ''}
        onOpenChange={(open) => {
          if (!open) {
            setReassignTask(null);
          }
        }}
        onSaved={handleReassigned}
      />
      <InternalTaskStatusDialog
        open={Boolean(statusAction)}
        action={statusAction?.status ?? null}
        taskTitle={statusAction?.task.title}
        onOpenChange={(open) => {
          if (!open) {
            setStatusAction(null);
          }
        }}
        onSubmit={async (response) => {
          if (!statusAction) {
            return;
          }

          await patchTaskStatus(statusAction.task, statusAction.status, response);
          setStatusAction(null);
        }}
      />
    </div>
  );
}
