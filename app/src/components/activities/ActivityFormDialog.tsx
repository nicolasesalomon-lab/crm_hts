import { useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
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
import { generateId } from '@/lib/id';
import type { Actividad, Contacto, Empresa, Oportunidad } from '@/types/crm';
import { TIPOS_ACTIVIDAD } from '@/types/crm';

const activitySchema = z.object({
  fecha: z.string().min(1, 'Ingresá la fecha'),
  empresa: z.string().min(2, 'Ingresá la empresa'),
  contactId: z.string().min(1, 'Seleccioná un contacto'),
  opportunityId: z.string().optional(),
  tipo: z.enum(TIPOS_ACTIVIDAD),
  resultado: z.string().min(2, 'Ingresá el resultado'),
  proximaAccion: z.string().min(2, 'Ingresá la próxima acción'),
  fechaProxima: z.string().optional(),
  responsable: z.string().min(2, 'Ingresá el responsable'),
  notas: z.string().min(2, 'Ingresá una nota'),
});

type ActivityFormInput = z.input<typeof activitySchema>;
type ActivityFormValues = z.output<typeof activitySchema>;

interface ActivityFormDialogProps {
  open: boolean;
  activity?: Actividad | null;
  companies: Empresa[];
  contacts: Contacto[];
  opportunities: Oportunidad[];
  initialCompanyName?: string | null;
  initialContactId?: string | null;
  initialOpportunityId?: string | null;
  onOpenChange: (open: boolean) => void;
  onSave: (activity: Actividad) => Promise<void> | void;
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function buildDefaultValues(
  contacts: Contacto[],
  opportunities: Oportunidad[],
  defaultResponsible = '',
  initialCompanyName?: string | null,
  initialContactId?: string | null,
  initialOpportunityId?: string | null
): ActivityFormInput {
  const today = getTodayDate();
  const initialContact = contacts.find((contact) => contact.id === initialContactId) ?? null;
  const companyName = initialContact?.empresa ?? initialCompanyName ?? '';
  const resolvedContactId =
    initialContact?.id ??
    contacts.find((contact) => contact.empresa === companyName)?.id ??
    '';
  const contactOpportunities = opportunities.filter(
    (opportunity) => opportunity.contactId === resolvedContactId
  );
  const resolvedOpportunityId =
    contactOpportunities.some((opportunity) => opportunity.id === initialOpportunityId)
      ? initialOpportunityId ?? ''
      : contactOpportunities.length === 1
        ? contactOpportunities[0].id
        : '';

  return {
    fecha: today,
    empresa: companyName,
    contactId: resolvedContactId,
    opportunityId: resolvedOpportunityId,
    tipo: 'Llamada',
    resultado: '',
    proximaAccion: '',
    fechaProxima: today,
    responsable: defaultResponsible,
    notas: '',
  };
}

function mapActivityToFormValues(activity: Actividad, contacts: Contacto[]): ActivityFormInput {
  const resolvedContact =
    (activity.contactId && contacts.find((contact) => contact.id === activity.contactId)) ||
    contacts.find(
      (contact) =>
        contact.empresa === activity.empresa && contact.contacto === activity.contacto
    ) ||
    null;

  return {
    fecha: activity.fecha,
    empresa: resolvedContact?.empresa ?? activity.empresa,
    contactId: resolvedContact?.id ?? activity.contactId ?? '',
    opportunityId: activity.opportunityId ?? '',
    tipo: activity.tipo,
    resultado: activity.resultado,
    proximaAccion: activity.proximaAccion,
    fechaProxima: activity.fechaProxima || '',
    responsable: activity.responsable,
    notas: activity.notas,
  };
}

function FieldError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }

  return <p className="text-xs text-red-600">{message}</p>;
}

export function ActivityFormDialog({
  open,
  activity,
  companies,
  contacts,
  opportunities,
  initialCompanyName,
  initialContactId,
  initialOpportunityId,
  onOpenChange,
  onSave,
}: ActivityFormDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const form = useForm<ActivityFormInput, undefined, ActivityFormValues>({
    resolver: zodResolver(activitySchema),
    defaultValues: buildDefaultValues(
      contacts,
      opportunities,
      defaultResponsible,
      initialCompanyName,
      initialContactId,
      initialOpportunityId
    ),
  });
  const companyField = form.register('empresa');
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    form.reset(
      activity
        ? mapActivityToFormValues(activity, contacts)
        : buildDefaultValues(
            contacts,
            opportunities,
            defaultResponsible,
            initialCompanyName,
            initialContactId,
            initialOpportunityId
          )
    );
  }, [
    activity,
    contacts,
    defaultResponsible,
    form,
    initialCompanyName,
    initialContactId,
    initialOpportunityId,
    open,
    opportunities,
  ]);

  const selectedCompany = useWatch({ control: form.control, name: 'empresa' });
  const selectedContactId = useWatch({ control: form.control, name: 'contactId' });
  const selectedOpportunityId = useWatch({ control: form.control, name: 'opportunityId' });

  useEffect(() => {
    if (!open || assignableUsers.length === 0) {
      return;
    }

    const currentResponsible = form.getValues('responsable');
    const hasValidResponsible = assignableUsers.some(
      (user) => user.fullName === currentResponsible
    );

    if (!hasValidResponsible) {
      form.setValue('responsable', defaultResponsible, { shouldValidate: true });
    }
  }, [assignableUsers, defaultResponsible, form, open]);

  const matchedCompany = useMemo(
    () => companies.find((item) => item.empresa === selectedCompany) ?? null,
    [companies, selectedCompany]
  );
  const companyContacts = useMemo(
    () =>
      contacts
        .filter((contact) => contact.empresa === selectedCompany)
        .sort((left, right) => left.contacto.localeCompare(right.contacto)),
    [contacts, selectedCompany]
  );
  const selectedContact = useMemo(
    () => contacts.find((contact) => contact.id === selectedContactId) ?? null,
    [contacts, selectedContactId]
  );
  const lastAutoAssignedContactId = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (!selectedContact) {
      lastAutoAssignedContactId.current = null;
      return;
    }

    if (activity && lastAutoAssignedContactId.current === null) {
      lastAutoAssignedContactId.current = selectedContact.id;
      return;
    }

    if (lastAutoAssignedContactId.current === selectedContact.id) {
      return;
    }

    const inheritedResponsible = selectedContact.responsable?.trim();
    const nextResponsible = assignableUsers.some(
      (user) => user.fullName === inheritedResponsible
    )
      ? inheritedResponsible
      : defaultResponsible;

    if (nextResponsible) {
      form.setValue('responsable', nextResponsible, { shouldValidate: true });
    }

    lastAutoAssignedContactId.current = selectedContact.id;
  }, [activity, assignableUsers, defaultResponsible, form, open, selectedContact]);

  const contactOpportunities = useMemo(
    () =>
      opportunities
        .filter((opportunity) => opportunity.contactId === selectedContactId)
        .sort((left, right) => right.score - left.score),
    [opportunities, selectedContactId]
  );
  const selectedOpportunity = useMemo(
    () =>
      contactOpportunities.find((opportunity) => opportunity.id === selectedOpportunityId) ?? null,
    [contactOpportunities, selectedOpportunityId]
  );

  useEffect(() => {
    if (!selectedCompany) {
      form.setValue('contactId', '');
      form.setValue('opportunityId', '');
      return;
    }

    if (
      selectedContactId &&
      companyContacts.some((contact) => contact.id === selectedContactId)
    ) {
      return;
    }

    form.setValue('contactId', companyContacts[0]?.id ?? '');
  }, [companyContacts, form, selectedCompany, selectedContactId]);

  useEffect(() => {
    if (!selectedContactId) {
      form.setValue('opportunityId', '');
      return;
    }

    if (
      selectedOpportunityId &&
      contactOpportunities.some((opportunity) => opportunity.id === selectedOpportunityId)
    ) {
      return;
    }

    form.setValue('opportunityId', contactOpportunities.length === 1 ? contactOpportunities[0].id : '');
  }, [contactOpportunities, form, selectedContactId, selectedOpportunityId]);

  const handleSubmit = form.handleSubmit(async (values) => {
    const linkedContact = contacts.find((contact) => contact.id === values.contactId);

    if (!linkedContact) {
      form.setError('contactId', { message: 'Seleccioná un contacto válido' });
      return;
    }

    setSubmitError(null);

    try {
      await onSave({
        id: activity?.id ?? generateId('activity-'),
        contactId: linkedContact.id,
        opportunityId: values.opportunityId || null,
        fecha: values.fecha,
        empresa: linkedContact.empresa,
        contacto: linkedContact.contacto,
        tipo: values.tipo,
        resultado: values.resultado,
        proximaAccion: values.proximaAccion,
        fechaProxima: values.fechaProxima || null,
        responsable: values.responsable,
        notas: values.notas,
      });
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar la actividad');
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{activity ? 'Editar actividad' : 'Nueva actividad'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid max-h-[68vh] gap-4 overflow-y-auto pr-2 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fecha">Fecha</Label>
              <Input id="fecha" type="date" {...form.register('fecha')} />
              <FieldError message={form.formState.errors.fecha?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo</Label>
              <select
                id="tipo"
                {...form.register('tipo')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                {TIPOS_ACTIVIDAD.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {tipo}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="empresa">Empresa</Label>
              <Input
                id="empresa"
                list="crm-activity-company-options"
                {...companyField}
                onChange={(event) => {
                  companyField.onChange(event);
                  form.setValue('contactId', '', { shouldDirty: true });
                  form.setValue('opportunityId', '', { shouldDirty: true });
                }}
              />
              <datalist id="crm-activity-company-options">
                {companies.map((company) => (
                  <option key={company.empresa} value={company.empresa}>
                    {company.segmento} · {company.contactCount} contacto
                    {company.contactCount === 1 ? '' : 's'}
                  </option>
                ))}
              </datalist>
              {matchedCompany ? (
                <p className="text-xs text-muted-foreground">
                  {matchedCompany.segmento} · {matchedCompany.ciudad} · {matchedCompany.contactCount}{' '}
                  contacto{matchedCompany.contactCount === 1 ? '' : 's'}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Elegí una empresa existente para sugerir sus contactos.
                </p>
              )}
              <FieldError message={form.formState.errors.empresa?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contacto">Contacto</Label>
              <select
                id="contacto"
                value={selectedContactId}
                onChange={(event) =>
                  form.setValue('contactId', event.target.value, { shouldDirty: true })
                }
                disabled={companyContacts.length === 0}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">
                  {companyContacts.length > 0
                    ? 'Seleccionar contacto'
                    : 'Elegí una empresa con contactos'}
                </option>
                {companyContacts.map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.contacto} · {contact.cargo}
                  </option>
                ))}
              </select>
              {selectedContact ? (
                <p className="text-xs text-muted-foreground">
                  {selectedContact.contacto} · {selectedContact.cargo} · {selectedContact.email}
                </p>
              ) : companyContacts.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Contactos disponibles para esta empresa: {companyContacts.length}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Para registrar actividad primero necesitás un contacto existente.
                </p>
              )}
              <FieldError message={form.formState.errors.contactId?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opportunityId">Oportunidad</Label>
              <select
                id="opportunityId"
                value={selectedOpportunityId ?? ''}
                onChange={(event) =>
                  form.setValue('opportunityId', event.target.value, { shouldDirty: true })
                }
                disabled={!selectedContactId}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">Sin vincular a oportunidad</option>
                {contactOpportunities.map((opportunity) => (
                  <option key={opportunity.id} value={opportunity.id}>
                    {opportunity.titulo} · {opportunity.estado}
                  </option>
                ))}
              </select>
              {selectedContactId ? (
                selectedOpportunity ? (
                  <div className="rounded-xl border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Oportunidad vinculada</p>
                    <p className="mt-1">{selectedOpportunity.titulo}</p>
                    <p className="mt-1">
                      {selectedOpportunity.estado} · ${selectedOpportunity.valorPotencial.toLocaleString()} ·{' '}
                      {selectedOpportunity.proximaAccion}
                    </p>
                  </div>
                ) : contactOpportunities.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {contactOpportunities.length === 1
                      ? 'Se detectó una sola oportunidad y se vinculó automáticamente.'
                      : `${contactOpportunities.length} oportunidades disponibles para este contacto.`}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Este contacto todavía no tiene oportunidades creadas.
                  </p>
                )
              ) : (
                <p className="text-xs text-muted-foreground">
                  Elegí un contacto para vincular la actividad a una oportunidad puntual.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="responsable">Responsable</Label>
              <select
                id="responsable"
                {...form.register('responsable')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
                disabled={assignableUsers.length === 0}
              >
                <option value="">Seleccionar responsable</option>
                {assignableUsers.map((user) => (
                  <option key={user.id} value={user.fullName}>
                    {user.fullName}
                  </option>
                ))}
              </select>
              <FieldError message={form.formState.errors.responsable?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fechaProxima">Fecha próxima acción</Label>
              <Input id="fechaProxima" type="date" {...form.register('fechaProxima')} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="resultado">Resultado</Label>
              <Input id="resultado" {...form.register('resultado')} />
              <FieldError message={form.formState.errors.resultado?.message} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="proximaAccion">Próxima acción</Label>
              <Input id="proximaAccion" {...form.register('proximaAccion')} />
              <FieldError message={form.formState.errors.proximaAccion?.message} />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="notas">Notas</Label>
              <Textarea id="notas" rows={5} {...form.register('notas')} />
              <FieldError message={form.formState.errors.notas?.message} />
            </div>
          </div>

          {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting
                ? 'Guardando...'
                : activity
                  ? 'Guardar cambios'
                  : 'Crear actividad'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
