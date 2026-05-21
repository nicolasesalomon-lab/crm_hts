import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

type CommitmentStatus = 'PENDIENTE' | 'CONFIRMADO' | 'SUPERADO' | 'CANCELADO';

const MANAGER_APPROVAL_TYPES = ['DESCUENTO_APROBADO', 'FECHA_ENTREGA_APROBADA'] as const;

interface ProjectCommitmentDialogProps {
  open: boolean;
  project: {
    id: string;
    title: string;
    company: { id: string; name: string };
    opportunity: { id: string; title: string };
    ownerUser?: { id: string; fullName: string; email: string } | null;
    committedDeliveryDate: string | null;
  } | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : '';
}

export function ProjectCommitmentDialog({
  open,
  project,
  onOpenChange,
  onSaved,
}: ProjectCommitmentDialogProps) {
  const { token, isAdmin } = useAuth();
  const { users } = useAssignableUsers();
  const [type, setType] = useState('Compromiso de proyecto');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<CommitmentStatus>('CONFIRMADO');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !project) {
      return;
    }

    setType('Compromiso de proyecto');
    setTitle(`Compromiso: ${project.title}`);
    setValue('');
    setDueDate(toDateInput(project.committedDeliveryDate));
    setStatus('CONFIRMADO');
    setOwnerUserId(project.ownerUser?.id ?? '');
    setNotes('');
    setSubmitError(null);
  }, [open, project]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token || !project) {
      return;
    }

    if (!type.trim() || !title.trim() || !value.trim()) {
      setSubmitError('Completá tipo, título y valor del compromiso.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await apiRequest('/api/commitments', token, {
        method: 'POST',
        body: JSON.stringify({
          companyId: project.company.id,
          opportunityId: project.opportunity.id,
          projectId: project.id,
          ownerUserId: ownerUserId || null,
          type: type.trim(),
          title: title.trim(),
          value: value.trim(),
          dueDate: dueDate || null,
          status,
          notes: notes.trim() || null,
        }),
      });

      toast.success('Compromiso registrado');
      await onSaved?.();
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear el compromiso');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open && Boolean(project)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nuevo compromiso de proyecto</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="project-commitment-type">Tipo</Label>
              <Input
                id="project-commitment-type"
                list="project-commitment-type-options"
                value={type}
                onChange={(event) => setType(event.target.value)}
              />
              <datalist id="project-commitment-type-options">
                <option value="Compromiso de proyecto" />
                {isAdmin
                  ? MANAGER_APPROVAL_TYPES.map((approvalType) => (
                      <option key={approvalType} value={approvalType} />
                    ))
                  : null}
              </datalist>
              <p className="text-xs text-muted-foreground">
                Las aprobaciones reservadas solo las puede registrar Administración/Gerencia.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-commitment-status">Estado</Label>
              <select
                id="project-commitment-status"
                value={status}
                onChange={(event) => setStatus(event.target.value as CommitmentStatus)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="PENDIENTE">Pendiente</option>
                <option value="CONFIRMADO">Confirmado</option>
                <option value="SUPERADO">Superado</option>
                <option value="CANCELADO">Cancelado</option>
              </select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-commitment-title">Título</Label>
              <Input
                id="project-commitment-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-commitment-value">Valor comprometido</Label>
              <Textarea
                id="project-commitment-value"
                rows={4}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="Ej: Gerencia confirma entrega comprometida el 15/06 con condición de OC recibida esta semana."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-commitment-date">Fecha asociada</Label>
              <Input
                id="project-commitment-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-commitment-owner">Responsable</Label>
              <select
                id="project-commitment-owner"
                value={ownerUserId}
                onChange={(event) => setOwnerUserId(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Sin responsable</option>
                {users.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-commitment-notes">Notas</Label>
              <Textarea
                id="project-commitment-notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Guardar compromiso'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
