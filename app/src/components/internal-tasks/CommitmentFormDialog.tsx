import { useEffect, useState, type FormEvent } from 'react';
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
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

type CommitmentStatus = 'PENDIENTE' | 'CONFIRMADO' | 'SUPERADO' | 'CANCELADO';

export interface CommitmentSourceTask {
  id: string;
  title: string;
  neededBy: string | null;
}

interface CommitmentFormDialogProps {
  open: boolean;
  task: CommitmentSourceTask | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : '';
}

export function CommitmentFormDialog({
  open,
  task,
  onOpenChange,
  onSaved,
}: CommitmentFormDialogProps) {
  const { token, user } = useAuth();
  const { users } = useAssignableUsers();
  const [type, setType] = useState('Validación interna');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<CommitmentStatus>('CONFIRMADO');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !task) {
      return;
    }

    setType('Validación interna');
    setTitle(task.title);
    setValue('');
    setDueDate(toDateInput(task.neededBy));
    setStatus('CONFIRMADO');
    setOwnerUserId(user?.id ?? '');
    setNotes('');
    setSubmitError(null);
  }, [open, task, user?.id]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token || !task) {
      return;
    }

    if (!title.trim() || !value.trim() || !type.trim()) {
      setSubmitError('Completá tipo, título y valor del compromiso.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await apiRequest(`/api/internal-tasks/${task.id}/commitments`, token, {
        method: 'POST',
        body: JSON.stringify({
          type: type.trim(),
          title: title.trim(),
          value: value.trim(),
          dueDate: dueDate || null,
          status,
          ownerUserId: ownerUserId || null,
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
    <Dialog open={open && Boolean(task)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrar compromiso</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="commitment-type">Tipo</Label>
              <Input
                id="commitment-type"
                value={type}
                onChange={(event) => setType(event.target.value)}
                placeholder="Ej: Fecha validada, precio aprobado"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="commitment-status">Estado</Label>
              <select
                id="commitment-status"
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
              <Label htmlFor="commitment-title">Título</Label>
              <Input
                id="commitment-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Qué queda comprometido en sistema"
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="commitment-value">Valor comprometido</Label>
              <Textarea
                id="commitment-value"
                rows={4}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="Ej: Comex confirma entrega en 6 semanas desde recepción de OC."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="commitment-due-date">Fecha comprometida</Label>
              <Input
                id="commitment-due-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="commitment-owner">Responsable</Label>
              <select
                id="commitment-owner"
                value={ownerUserId}
                onChange={(event) => setOwnerUserId(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Sin responsable</option>
                {users.map((assignableUser) => (
                  <option key={assignableUser.id} value={assignableUser.id}>
                    {assignableUser.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="commitment-notes">Notas</Label>
              <Textarea
                id="commitment-notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Contexto interno o condiciones."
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
