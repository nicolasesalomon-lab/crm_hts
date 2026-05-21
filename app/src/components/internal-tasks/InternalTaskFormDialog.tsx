import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { apiRequest, type ApiCompany } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateInputValue } from '@/lib/date-utils';

type Priority = 'ALTA' | 'MEDIA' | 'BAJA';

interface Department {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
}

interface InternalTaskFormDialogProps {
  open: boolean;
  companyName: string;
  companyId?: string | null;
  opportunityId?: string | null;
  projectId?: string | null;
  activityId?: string | null;
  parentTaskId?: string | null;
  dialogTitle?: string;
  defaultTitle?: string;
  defaultDescription?: string;
  defaultAssigneeMode?: 'department' | 'user';
  defaultAssigneeUserId?: string | null;
  lockAssignee?: boolean;
  submitLabel?: string;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

function getTodayDate() {
  return formatDateInputValue();
}

function resolvePriority(value: string): Priority {
  if (value === 'ALTA' || value === 'BAJA') {
    return value;
  }

  return 'MEDIA';
}

export function InternalTaskFormDialog({
  open,
  companyName,
  companyId,
  opportunityId,
  projectId,
  activityId,
  parentTaskId,
  dialogTitle,
  defaultTitle,
  defaultDescription,
  defaultAssigneeMode,
  defaultAssigneeUserId,
  lockAssignee = false,
  submitLabel,
  onOpenChange,
  onSaved,
}: InternalTaskFormDialogProps) {
  const { token } = useAuth();
  const { users } = useAssignableUsers();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [title, setTitle] = useState(defaultTitle ?? '');
  const [description, setDescription] = useState('');
  const [assigneeMode, setAssigneeMode] = useState<'department' | 'user'>('department');
  const [assigneeDepartmentId, setAssigneeDepartmentId] = useState('');
  const [assigneeUserId, setAssigneeUserId] = useState('');
  const [priority, setPriority] = useState<Priority>('MEDIA');
  const [neededBy, setNeededBy] = useState(getTodayDate());
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    const timer = window.setTimeout(() => {
      setTitle(defaultTitle ?? '');
      setDescription(defaultDescription ?? '');
      setAssigneeMode(defaultAssigneeMode ?? (defaultAssigneeUserId ? 'user' : 'department'));
      setAssigneeUserId(defaultAssigneeUserId ?? '');
      setPriority('MEDIA');
      setNeededBy(getTodayDate());
      setSubmitError(null);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [defaultAssigneeMode, defaultAssigneeUserId, defaultDescription, defaultTitle, open]);

  useEffect(() => {
    if (!token || !open) {
      return;
    }

    let cancelled = false;
    const authToken = token;

    async function loadDepartments() {
      const payload = await apiRequest<{ departments: Department[] }>(
        '/api/settings/departments',
        authToken
      );

      if (!cancelled) {
        const activeDepartments = payload.departments.filter((department) => department.isActive);
        setDepartments(activeDepartments);
        setAssigneeDepartmentId((current) => current || activeDepartments[0]?.id || '');
      }
    }

    void loadDepartments().catch(() => {
      if (!cancelled) {
        setDepartments([]);
        setAssigneeDepartmentId('');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, token]);

  const resolvedAssigneeLabel = useMemo(() => {
    if (assigneeMode === 'user') {
      return users.find((user) => user.id === assigneeUserId)?.fullName ?? 'persona';
    }

    return departments.find((department) => department.id === assigneeDepartmentId)?.name ?? 'área';
  }, [assigneeDepartmentId, assigneeMode, assigneeUserId, departments, users]);

  const resolveCompanyId = async () => {
    if (companyId) {
      return companyId;
    }

    if (!token) {
      throw new Error('No autenticado');
    }

    const payload = await apiRequest<{ companies: ApiCompany[] }>(
      `/api/companies?q=${encodeURIComponent(companyName)}`,
      token
    );
    const exactCompany = payload.companies.find(
      (company) => company.name.toLowerCase() === companyName.toLowerCase()
    );

    if (!exactCompany) {
      throw new Error('No se pudo resolver la empresa de la solicitud');
    }

    return exactCompany.id;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token) {
      return;
    }

    if (!title.trim()) {
      setSubmitError('Ingresá un título para la solicitud.');
      return;
    }

    if (assigneeMode === 'department' && !assigneeDepartmentId) {
      setSubmitError('Seleccioná un área.');
      return;
    }

    if (assigneeMode === 'user' && !assigneeUserId) {
      setSubmitError('Seleccioná una persona.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const resolvedCompanyId = await resolveCompanyId();

      await apiRequest('/api/internal-tasks', token, {
        method: 'POST',
        body: JSON.stringify({
          companyId: resolvedCompanyId,
          opportunityId: opportunityId ?? null,
          projectId: projectId ?? null,
          activityId: activityId ?? null,
          parentTaskId: parentTaskId ?? null,
          title: title.trim(),
          description: description.trim() || null,
          priority,
          neededBy: neededBy || null,
          assigneeUserId: assigneeMode === 'user' ? assigneeUserId : null,
          assigneeDepartmentId: assigneeMode === 'department' ? assigneeDepartmentId : null,
        }),
      });

      toast.success(`Solicitud enviada a ${resolvedAssigneeLabel}`);
      await onSaved?.();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear la solicitud');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{dialogTitle ?? 'Nueva solicitud interna'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="internal-task-title">Título</Label>
              <Input
                id="internal-task-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ej: Validar plazo de entrega con Comex"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="internal-task-priority">Prioridad</Label>
              <select
                id="internal-task-priority"
                value={priority}
                onChange={(event) => setPriority(resolvePriority(event.target.value))}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="ALTA">Alta</option>
                <option value="MEDIA">Media</option>
                <option value="BAJA">Baja</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="internal-task-needed-by">Fecha de necesidad</Label>
              <Input
                id="internal-task-needed-by"
                type="date"
                value={neededBy}
                onChange={(event) => setNeededBy(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="internal-task-assignee-mode">Asignar a</Label>
              <select
                id="internal-task-assignee-mode"
                value={assigneeMode}
                disabled={lockAssignee}
                onChange={(event) =>
                  setAssigneeMode(event.target.value === 'user' ? 'user' : 'department')
                }
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="department">Área</option>
                <option value="user">Persona</option>
              </select>
            </div>

            {assigneeMode === 'department' ? (
              <div className="space-y-2">
                <Label htmlFor="internal-task-department">Área</Label>
                <select
                  id="internal-task-department"
                  value={assigneeDepartmentId}
                  disabled={lockAssignee}
                  onChange={(event) => setAssigneeDepartmentId(event.target.value)}
                  className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                >
                  <option value="">Seleccionar área</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="internal-task-user">Persona</Label>
                <select
                  id="internal-task-user"
                  value={assigneeUserId}
                  disabled={lockAssignee}
                  onChange={(event) => setAssigneeUserId(event.target.value)}
                  className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                >
                  <option value="">Seleccionar persona</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="internal-task-description">Detalle</Label>
              <Textarea
                id="internal-task-description"
                rows={5}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Qué necesitás validar, contexto del cliente y respuesta esperada."
              />
            </div>
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Enviando...' : submitLabel ?? 'Crear solicitud'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
