import { useEffect, useState, type FormEvent } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

type TaskStatusAction = 'RESUELTA' | 'DEVUELTA';

interface InternalTaskStatusDialogProps {
  open: boolean;
  action: TaskStatusAction | null;
  taskTitle?: string | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (response: string) => void | Promise<void>;
}

const actionCopy: Record<TaskStatusAction, { title: string; description: string; label: string }> = {
  RESUELTA: {
    title: 'Resolver solicitud',
    description: 'Registrá la respuesta final que queda como trazabilidad para quien pidió la tarea.',
    label: 'Respuesta o resolución',
  },
  DEVUELTA: {
    title: 'Devolver solicitud',
    description: 'Explicá qué falta, qué no se puede validar o qué necesita corregirse.',
    label: 'Motivo de devolución',
  },
};

export function InternalTaskStatusDialog({
  open,
  action,
  taskTitle,
  onOpenChange,
  onSubmit,
}: InternalTaskStatusDialogProps) {
  const [response, setResponse] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setResponse('');
    setSubmitError(null);
  }, [open]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!response.trim()) {
      setSubmitError('Ingresá una respuesta para dejar trazabilidad.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await onSubmit(response.trim());
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo actualizar la solicitud');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copy = action ? actionCopy[action] : null;

  return (
    <Dialog open={open && Boolean(action)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{copy?.title ?? 'Actualizar solicitud'}</DialogTitle>
          <DialogDescription>
            {taskTitle ? `${taskTitle}. ` : ''}
            {copy?.description}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="task-status-response">{copy?.label ?? 'Respuesta'}</Label>
            <Textarea
              id="task-status-response"
              rows={5}
              value={response}
              onChange={(event) => setResponse(event.target.value)}
              placeholder="Detalle operativo, decisión tomada o información pendiente."
            />
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Guardar respuesta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
