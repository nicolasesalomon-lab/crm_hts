import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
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
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  RotateCcw,
  Send,
  Undo2,
} from 'lucide-react';

type TaskStatus = 'PENDIENTE' | 'EN_PROCESO' | 'DEVUELTA' | 'REASIGNADA' | 'RESUELTA' | 'CANCELADA';
type Priority = 'ALTA' | 'MEDIA' | 'BAJA';

interface TaskPermissions {
  canUpdate: boolean;
  canCreateCommitment: boolean;
  canDelete: boolean;
}

interface TaskUser {
  id: string;
  fullName: string;
  email: string;
}

interface TaskDepartment {
  id: string;
  key: string;
  name: string;
}

interface TaskCommitment {
  id: string;
  title: string;
  value: string;
  dueDate: string | null;
  status: string;
}

interface TaskSummary {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  neededBy: string | null;
  response: string | null;
  createdAt: string;
  requesterUser?: TaskUser | null;
  assigneeUser?: TaskUser | null;
  assigneeDepartment?: TaskDepartment | null;
  commitments?: TaskCommitment[];
}

interface ApiInternalTask extends TaskSummary {
  respondedAt: string | null;
  resolvedAt: string | null;
  company?: { id: string; name: string };
  opportunity?: { id: string; title: string; stage: string } | null;
  project?: { id: string; title: string; status: string } | null;
  activity?: { id: string; subject: string; happenedAt: string } | null;
  ancestorTasks?: TaskSummary[];
  parentTask?: TaskSummary | null;
  childTasks?: TaskSummary[];
  permissions?: TaskPermissions;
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

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function isOpen(status: TaskStatus) {
  return !['RESUELTA', 'CANCELADA'].includes(status);
}

function assigneeLabel(task: TaskSummary) {
  return task.assigneeUser?.fullName ?? task.assigneeDepartment?.name ?? 'Sin asignar';
}

function requesterLabel(task: TaskSummary) {
  return task.requesterUser?.fullName ?? 'Sin dato';
}

function TaskTimelineCard({
  task,
  label,
  requesterAction = 'Solicitó',
}: {
  task: TaskSummary;
  label?: string;
  requesterAction?: 'Solicitó' | 'Derivó';
}) {
  return (
    <div className="rounded-2xl border border-dashed p-4">
      <div className="flex flex-wrap items-center gap-2">
        {label ? <Badge variant="secondary">{label}</Badge> : null}
        <Badge variant="outline" className={statusColors[task.status]}>
          {statusLabels[task.status]}
        </Badge>
        <Badge variant="outline" className={priorityColors[task.priority]}>
          {task.priority}
        </Badge>
      </div>
      <p className="mt-2 font-medium">{task.title}</p>
      <div className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">{requesterAction}</p>
          <p className="mt-1 font-medium">{requesterLabel(task)}</p>
        </div>
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Asignado a</p>
          <p className="mt-1 font-medium">{assigneeLabel(task)}</p>
        </div>
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="text-xs text-muted-foreground">Necesidad</p>
          <p className="mt-1 font-medium">{formatDate(task.neededBy)}</p>
        </div>
      </div>
      {task.description ? <p className="mt-2 text-sm text-muted-foreground">{task.description}</p> : null}
      {task.response ? (
        <div className="mt-3 rounded-xl bg-muted/40 p-3 text-sm">
          <p className="font-medium">Última respuesta</p>
          <p className="mt-1 text-muted-foreground">{task.response}</p>
        </div>
      ) : null}
    </div>
  );
}

export function InternalTaskDetailView() {
  const { taskId } = useParams();
  const { token, canMutate } = useAuth();
  const [task, setTask] = useState<ApiInternalTask | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [commitmentTask, setCommitmentTask] = useState<CommitmentSourceTask | null>(null);
  const [statusAction, setStatusAction] = useState<Extract<
    TaskStatus,
    'RESUELTA' | 'DEVUELTA'
  > | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTask = useCallback(async () => {
    if (!token || !taskId) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const payload = await apiRequest<{ task: ApiInternalTask }>(`/api/internal-tasks/${taskId}`, token);
      setTask(payload.task);
      setNotFound(false);
    } catch (loadError) {
      if (loadError instanceof Error && loadError.message.includes('no encontrada')) {
        setNotFound(true);
      } else {
        setError(loadError instanceof Error ? loadError.message : 'No se pudo cargar la solicitud');
      }
    } finally {
      setIsLoading(false);
    }
  }, [taskId, token]);

  useEffect(() => {
    void loadTask();
  }, [loadTask]);

  const patchTaskStatus = async (status: TaskStatus, responseOverride?: string | null) => {
    if (!token || !task || !canMutate) {
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await apiRequest(`/api/internal-tasks/${task.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(responseOverride ? { response: responseOverride } : {}),
        }),
      });
      await loadTask();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error ? mutationError.message : 'No se pudo actualizar la solicitud'
      );
    } finally {
      setIsMutating(false);
    }
  };

  const requestStatusUpdate = (status: Extract<TaskStatus, 'RESUELTA' | 'DEVUELTA'>) => {
    setStatusAction(status);
  };

  const handleReassigned = async () => {
    await patchTaskStatus('REASIGNADA', 'Reasignada desde la solicitud original.');
    setReassignOpen(false);
  };

  if (notFound) {
    return <Navigate to="/solicitudes" replace />;
  }

  if (!task) {
    return (
      <div className="space-y-4">
        <RemoteStateAlert isLoading={isLoading} error={error} onRetry={loadTask} />
      </div>
    );
  }

  const canOperateTask = canMutate && task.permissions?.canUpdate !== false;
  const canCommitTask = canMutate && task.permissions?.canCreateCommitment !== false;
  const ancestorTasks =
    task.ancestorTasks && task.ancestorTasks.length > 0
      ? task.ancestorTasks
      : task.parentTask
        ? [task.parentTask]
        : [];

  return (
    <div className="space-y-6">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={loadTask}
      />
      <ViewToolbar
        icon={<ClipboardCheck className="h-5 w-5" />}
        title={task.title}
        description={`${task.company?.name ?? 'Sin empresa'} · asignado a ${assigneeLabel(task)}`}
        summary={`${statusLabels[task.status]} · necesidad ${formatDate(task.neededBy)}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/solicitudes" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver
              </Link>
            </Button>
            {canOperateTask && isOpen(task.status) && task.status === 'PENDIENTE' ? (
              <Button variant="outline" onClick={() => void patchTaskStatus('EN_PROCESO')}>
                <RotateCcw className="h-4 w-4" />
                Tomar
              </Button>
            ) : null}
            {canOperateTask && !isOpen(task.status) ? (
              <Button variant="outline" onClick={() => void patchTaskStatus('PENDIENTE')}>
                <RotateCcw className="h-4 w-4" />
                Reabrir
              </Button>
            ) : null}
            {canOperateTask && isOpen(task.status) ? (
              <>
                <Button onClick={() => requestStatusUpdate('RESUELTA')}>
                  <CheckCircle2 className="h-4 w-4" />
                  Resolver
                </Button>
                <Button variant="outline" onClick={() => requestStatusUpdate('DEVUELTA')}>
                  <Undo2 className="h-4 w-4" />
                  Devolver
                </Button>
                <Button variant="outline" onClick={() => setReassignOpen(true)}>
                  <Send className="h-4 w-4" />
                  Reasignar
                </Button>
              </>
            ) : null}
            {canCommitTask && task.status !== 'CANCELADA' ? (
              <Button
                variant="outline"
                onClick={() =>
                  setCommitmentTask({ id: task.id, title: task.title, neededBy: task.neededBy })
                }
              >
                <FileCheck2 className="h-4 w-4" />
                Crear compromiso
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle>Detalle de la solicitud</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className={statusColors[task.status]}>
                {statusLabels[task.status]}
              </Badge>
              <Badge variant="outline" className={priorityColors[task.priority]}>
                {task.priority}
              </Badge>
            </div>
            {task.description ? (
              <p className="text-sm text-muted-foreground">{task.description}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Sin detalle cargado.</p>
            )}
            {task.response ? (
              <div className="rounded-xl border border-dashed bg-muted/30 p-4 text-sm">
                <p className="font-medium">Última respuesta registrada</p>
                <p className="mt-1 text-muted-foreground">{task.response}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contexto</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="flex items-center gap-2 text-muted-foreground">
                <Clock className="h-4 w-4" />
                Fecha de necesidad
              </p>
              <p className="mt-1 font-medium">{formatDate(task.neededBy)}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">
                {ancestorTasks.length > 0 ? 'Derivó' : 'Solicitante'}
              </p>
              <p className="mt-1 font-medium">{task.requesterUser?.fullName ?? 'Sin dato'}</p>
            </div>
            <div className="rounded-xl bg-muted/40 p-3">
              <p className="text-muted-foreground">Asignación</p>
              <p className="mt-1 font-medium">{assigneeLabel(task)}</p>
            </div>
            {task.opportunity ? (
              <Button variant="link" className="h-auto p-0" asChild>
                <Link to={`/oportunidades/${task.opportunity.id}`}>
                  Oportunidad: {task.opportunity.title}
                </Link>
              </Button>
            ) : null}
            {task.project ? (
              <Button variant="link" className="h-auto p-0" asChild>
                <Link to={`/proyectos/${task.project.id}`}>Proyecto: {task.project.title}</Link>
              </Button>
            ) : null}
            {task.activity ? (
              <Button variant="link" className="h-auto p-0" asChild>
                <Link to={`/actividades/${task.activity.id}`}>Actividad: {task.activity.subject}</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hilo de derivaciones</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {ancestorTasks.map((ancestorTask, index) => (
              <TaskTimelineCard
                key={ancestorTask.id}
                task={ancestorTask}
                label={index === 0 ? 'Origen' : 'Derivación'}
                requesterAction={index === 0 ? 'Solicitó' : 'Derivó'}
              />
            ))}
            <TaskTimelineCard
              task={task}
              label="Actual"
              requesterAction={ancestorTasks.length > 0 ? 'Derivó' : 'Solicitó'}
            />
            {task.childTasks && task.childTasks.length > 0 ? (
              task.childTasks.map((childTask) => (
                <Link key={childTask.id} to={`/solicitudes/${childTask.id}`} className="block">
                  <TaskTimelineCard task={childTask} label="Derivada" requesterAction="Derivó" />
                </Link>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No hay derivaciones posteriores.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compromisos generados</CardTitle>
          </CardHeader>
          <CardContent>
            {task.commitments && task.commitments.length > 0 ? (
              <div className="space-y-3">
                {task.commitments.map((commitment) => (
                  <div key={commitment.id} className="rounded-xl border border-dashed p-3 text-sm">
                    <p className="font-medium">{commitment.title}</p>
                    <p className="text-muted-foreground">{commitment.value}</p>
                    <p className="text-xs text-muted-foreground">
                      {commitment.status} · {formatDate(commitment.dueDate)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin compromisos registrados.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <CommitmentFormDialog
        open={Boolean(commitmentTask)}
        task={commitmentTask}
        onOpenChange={(open) => {
          if (!open) setCommitmentTask(null);
        }}
        onSaved={loadTask}
      />
      <InternalTaskFormDialog
        open={canOperateTask && reassignOpen}
        companyName={task.company?.name ?? ''}
        companyId={task.company?.id ?? null}
        opportunityId={task.opportunity?.id ?? null}
        projectId={task.project?.id ?? null}
        activityId={task.activity?.id ?? null}
        parentTaskId={task.id}
        defaultTitle={`Reasignar: ${task.title}`}
        onOpenChange={setReassignOpen}
        onSaved={handleReassigned}
      />
      <InternalTaskStatusDialog
        open={Boolean(statusAction)}
        action={statusAction}
        taskTitle={task.title}
        onOpenChange={(open) => {
          if (!open) {
            setStatusAction(null);
          }
        }}
        onSubmit={async (response) => {
          if (!statusAction) {
            return;
          }

          await patchTaskStatus(statusAction, response);
          setStatusAction(null);
        }}
      />
    </div>
  );
}
