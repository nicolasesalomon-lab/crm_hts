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
import { useActivityCatalog } from '@/hooks/useActivityCatalog';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

type ApiActivityType = 'LLAMADA' | 'EMAIL' | 'REUNION' | 'WHATSAPP' | 'DEMO' | 'PROPUESTA' | 'OTRO';

interface ProjectActivityFormDialogProps {
  open: boolean;
  companyId: string;
  opportunityId?: string | null;
  projectId: string;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void | Promise<void>;
}

const activityTypeLabels: Array<{ value: ApiActivityType; label: string }> = [
  { value: 'LLAMADA', label: 'Contacto comercial' },
  { value: 'EMAIL', label: 'Seguimiento' },
  { value: 'REUNION', label: 'Reunión' },
  { value: 'WHATSAPP', label: 'Coordinación logística' },
  { value: 'DEMO', label: 'Validación técnica' },
  { value: 'PROPUESTA', label: 'Envío de documentación' },
  { value: 'OTRO', label: 'Otro' },
];

function getNowLocalDatetime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export function ProjectActivityFormDialog({
  open,
  companyId,
  opportunityId,
  projectId,
  onOpenChange,
  onSaved,
}: ProjectActivityFormDialogProps) {
  const { token } = useAuth();
  const { catalog: activityCatalog } = useActivityCatalog(open);
  const [type, setType] = useState<ApiActivityType>('LLAMADA');
  const [medium, setMedium] = useState('');
  const [reason, setReason] = useState('');
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [happenedAt, setHappenedAt] = useState(getNowLocalDatetime());
  const [nextAction, setNextAction] = useState('');
  const [nextActionDate, setNextActionDate] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setMedium((current) => current || activityCatalog.media[0] || '');
    setReason((current) => current || activityCatalog.reasons[0] || '');
  }, [activityCatalog, open]);

  const mediumOptions = useMemo(
    () => Array.from(new Set([...activityCatalog.media, medium].filter(Boolean))),
    [activityCatalog.media, medium]
  );
  const reasonOptions = useMemo(
    () => Array.from(new Set([...activityCatalog.reasons, reason].filter(Boolean))),
    [activityCatalog.reasons, reason]
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!token) {
      return;
    }

    if (!subject.trim()) {
      setSubmitError('Ingresá un resultado o asunto.');
      return;
    }

    if (!medium.trim()) {
      setSubmitError('Ingresá el medio o canal de contacto.');
      return;
    }

    if (!reason.trim()) {
      setSubmitError('Ingresá el motivo u objetivo de la actividad.');
      return;
    }

    if (!happenedAt) {
      setSubmitError('Ingresá fecha y hora de la actividad.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await apiRequest('/api/activities', token, {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          opportunityId: opportunityId ?? null,
          projectId,
          type,
          medium: medium.trim() || null,
          reason: reason.trim() || null,
          subject: subject.trim(),
          notes: notes.trim() || null,
          happenedAt: new Date(happenedAt).toISOString(),
          nextAction: nextAction.trim() || null,
          nextActionDate: nextActionDate || null,
        }),
      });

      toast.success('Actividad registrada en el proyecto');
      await onSaved?.();
      onOpenChange(false);
      setSubject('');
      setNotes('');
      setMedium('');
      setReason('');
      setNextAction('');
      setNextActionDate('');
      setHappenedAt(getNowLocalDatetime());
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo registrar la actividad');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Registrar actividad de proyecto</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="project-activity-type">Tipo de interacción</Label>
              <select
                id="project-activity-type"
                value={type}
                onChange={(event) => setType(event.target.value as ApiActivityType)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                {activityTypeLabels.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Naturaleza de la gestión; el canal va en medio/canal.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-activity-happened-at">Fecha y hora</Label>
              <Input
                id="project-activity-happened-at"
                type="datetime-local"
                value={happenedAt}
                onChange={(event) => setHappenedAt(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-activity-medium">Medio/canal</Label>
              <select
                id="project-activity-medium"
                value={medium}
                onChange={(event) => setMedium(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                {mediumOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Herramienta o canal usado con el cliente.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-activity-reason">Motivo/objetivo</Label>
              <select
                id="project-activity-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                {reasonOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Para qué se registró esta actividad.
              </p>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-activity-subject">Resultado/asunto</Label>
              <Input
                id="project-activity-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="project-activity-notes">Notas</Label>
              <Textarea
                id="project-activity-notes"
                rows={4}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-activity-next-action">Próxima acción</Label>
              <Input
                id="project-activity-next-action"
                value={nextAction}
                onChange={(event) => setNextAction(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-activity-next-date">Fecha próxima acción</Label>
              <Input
                id="project-activity-next-date"
                type="date"
                value={nextActionDate}
                onChange={(event) => setNextActionDate(event.target.value)}
              />
            </div>
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Registrar actividad'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
