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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export type SettingsCatalogKind = 'department' | 'contactRole';

export interface SettingsCatalogInput {
  key: string;
  label: string;
  description: string | null;
}

interface SettingsCatalogDialogProps {
  open: boolean;
  kind: SettingsCatalogKind | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: SettingsCatalogInput) => void | Promise<void>;
}

const copyByKind: Record<
  SettingsCatalogKind,
  { title: string; description: string; label: string; placeholder: string }
> = {
  department: {
    title: 'Nueva área interna',
    description: 'Agrega un área para asignar solicitudes internas y usuarios.',
    label: 'Nombre del área',
    placeholder: 'Ej: Servicio Técnico',
  },
  contactRole: {
    title: 'Nuevo rol de contacto',
    description: 'Agrega un rol configurable para contactos vinculados a oportunidades.',
    label: 'Etiqueta del rol',
    placeholder: 'Ej: Decisor técnico',
  },
};

function normalizeKey(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, '_');
}

export function SettingsCatalogDialog({
  open,
  kind,
  onOpenChange,
  onSubmit,
}: SettingsCatalogDialogProps) {
  const [label, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [description, setDescription] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setLabel('');
    setKey('');
    setDescription('');
    setSubmitError(null);
  }, [open]);

  const handleLabelChange = (value: string) => {
    setLabel(value);
    setKey((current) => (current.trim() ? current : normalizeKey(value)));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!label.trim()) {
      setSubmitError('Completá el nombre.');
      return;
    }

    if (!key.trim()) {
      setSubmitError('Completá la clave interna.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await onSubmit({
        key: normalizeKey(key),
        label: label.trim(),
        description: description.trim() || null,
      });
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo crear el registro');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copy = kind ? copyByKind[kind] : null;

  return (
    <Dialog open={open && Boolean(kind)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{copy?.title ?? 'Nuevo registro'}</DialogTitle>
          <DialogDescription>{copy?.description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="catalog-label">{copy?.label ?? 'Nombre'}</Label>
            <Input
              id="catalog-label"
              value={label}
              onChange={(event) => handleLabelChange(event.target.value)}
              placeholder={copy?.placeholder}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="catalog-key">Clave interna</Label>
            <Input
              id="catalog-key"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="CLAVE_INTERNA"
            />
            <p className="text-xs text-muted-foreground">
              Se normaliza en mayúsculas y con guiones bajos.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="catalog-description">Descripción</Label>
            <Textarea
              id="catalog-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando...' : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
