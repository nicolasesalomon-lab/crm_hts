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

const MANAGER_APPROVAL_TYPES = ['APROBACION_GERENCIA_CONVERSION', 'DESCUENTO_APROBADO'] as const;

interface OpportunityCommitmentDialogProps {
  open: boolean;
  opportunity: {
    id: string;
    title: string;
    company: { id: string; name: string };
    ownerUser?: { id: string; fullName: string; email: string } | null;
    nextActionDate?: string | null;
  } | null;
  initialType?: string | null;
  initialTitle?: string | null;
  initialValue?: string | null;
  initialStatus?: CommitmentStatus;
  initialDueDate?: string | null;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

function toDateInput(value?: string | null) {
  return value ? value.slice(0, 10) : '';
}

export function OpportunityCommitmentDialog({
  open,
  opportunity,
  initialType,
  initialTitle,
  initialValue,
  initialStatus,
  initialDueDate,
  onOpenChange,
  onSaved,
}: OpportunityCommitmentDialogProps) {
  const { token, isAdmin } = useAuth();
  const { users } = useAssignableUsers();
  const [type, setType] = useState('Compromiso comercial');
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<CommitmentStatus>('CONFIRMADO');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !opportunity) {
      return;
    }

    setType(initialType ?? 'Compromiso comercial');
    setTitle(initialTitle ?? `Compromiso: ${opportunity.title}`);
    setValue(initialValue ?? '');
    setDueDate(toDateInput(initialDueDate ?? opportunity.nextActionDate));
    setStatus(initialStatus ?? 'CONFIRMADO');
    setOwnerUserId(opportunity.ownerUser?.id ?? '');
    setNotes('');
    setSubmitError(null);
  }, [initialDueDate, initialStatus, initialTitle, initialType, initialValue, open, opportunity]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token || !opportunity) {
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
          companyId: opportunity.company.id,
          opportunityId: opportunity.id,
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
    <Dialog open={open && Boolean(opportunity)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nuevo compromiso de oportunidad</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="opportunity-commitment-type">Tipo</Label>
              <Input
                id="opportunity-commitment-type"
                list="opportunity-commitment-type-options"
                value={type}
                onChange={(event) => setType(event.target.value)}
              />
              <datalist id="opportunity-commitment-type-options">
                <option value="Compromiso comercial" />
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
              <Label htmlFor="opportunity-commitment-status">Estado</Label>
              <select
                id="opportunity-commitment-status"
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
              <Label htmlFor="opportunity-commitment-title">Título</Label>
              <Input
                id="opportunity-commitment-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="opportunity-commitment-value">Valor comprometido</Label>
              <Textarea
                id="opportunity-commitment-value"
                rows={4}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="Ej: Precio validado por gerencia, plazo estimado por Comex, solución aprobada por Ingeniería."
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="opportunity-commitment-date">Fecha asociada</Label>
              <Input
                id="opportunity-commitment-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="opportunity-commitment-owner">Responsable</Label>
              <select
                id="opportunity-commitment-owner"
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
              <Label htmlFor="opportunity-commitment-notes">Notas</Label>
              <Textarea
                id="opportunity-commitment-notes"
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
