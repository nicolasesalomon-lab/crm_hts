import { useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { defaultActivityCatalog, useActivityCatalog, type ActivityCatalog } from '@/hooks/useActivityCatalog';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import {
  addDaysToDateInput,
  formatDateInputValue,
  formatDateOnly,
  formatTimeInputValue,
} from '@/lib/date-utils';
import { generateId } from '@/lib/id';
import { formatLocationParts } from '@/lib/location';
import type { Actividad, Contacto, Empresa, Oportunidad } from '@/types/crm';
import { TIPOS_ACTIVIDAD } from '@/types/crm';

const activitySchema = z.object({
  fecha: z.string().min(1, 'Ingresá la fecha'),
  hora: z.string().min(1, 'Ingresá la hora'),
  empresa: z.string().min(2, 'Ingresá la empresa'),
  contactIds: z.array(z.string()).min(1, 'Seleccioná al menos un contacto'),
  opportunityId: z.string().optional(),
  tipo: z.enum(TIPOS_ACTIVIDAD),
  medio: z.string().min(2, 'Ingresá el medio o canal'),
  motivo: z.string().min(2, 'Ingresá el motivo u objetivo'),
  resultado: z.string().min(2, 'Ingresá el resultado'),
  proximaAccion: z.string().min(2, 'Ingresá la próxima acción'),
  fechaProxima: z.string().optional(),
  responsable: z.string().min(2, 'Ingresá el responsable'),
  notas: z.string().optional().default(''),
});

type ActivityFormInput = z.input<typeof activitySchema>;
type ActivityFormValues = z.output<typeof activitySchema>;
const EMPTY_CONTACT_IDS: string[] = [];

interface ActivityFormDialogProps {
  open: boolean;
  activity?: Actividad | null;
  companies: Empresa[];
  contacts: Contacto[];
  opportunities: Oportunidad[];
  initialCompanyName?: string | null;
  initialContactId?: string | null;
  initialOpportunityId?: string | null;
  followUpFrom?: Actividad | null;
  onOpenChange: (open: boolean) => void;
  onSave: (activity: Actividad) => Promise<void> | void;
}

function getTodayDate() {
  return formatDateInputValue();
}

function getTomorrowDate() {
  return addDaysToDateInput(getTodayDate(), 1);
}

function getCurrentTime() {
  return formatTimeInputValue();
}

function uniqueContactIds(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value))));
}

function buildDefaultValues(
  contacts: Contacto[],
  opportunities: Oportunidad[],
  defaultResponsible = '',
  initialCompanyName?: string | null,
  initialContactId?: string | null,
  initialOpportunityId?: string | null,
  activityCatalog: ActivityCatalog = defaultActivityCatalog,
  followUpFrom?: Actividad | null
): ActivityFormInput {
  const today = getTodayDate();
  const resolvedInitialContactIds = uniqueContactIds([
    ...(followUpFrom?.contactIds ?? []),
    followUpFrom?.contactId,
    initialContactId,
  ]);
  const resolvedInitialContactId = resolvedInitialContactIds[0] ?? null;
  const resolvedInitialOpportunityId = followUpFrom?.opportunityId ?? initialOpportunityId;
  const initialContact = contacts.find((contact) => contact.id === resolvedInitialContactId) ?? null;
  const companyName = initialContact?.empresa ?? followUpFrom?.empresa ?? initialCompanyName ?? '';
  const companyContactIds = new Set(
    contacts.filter((contact) => contact.empresa === companyName).map((contact) => contact.id)
  );
  const resolvedContactIds = resolvedInitialContactIds.filter((contactId) =>
    companyContactIds.has(contactId)
  );
  const contactOpportunities = opportunities.filter(
    (opportunity) =>
      resolvedContactIds.some(
        (contactId) =>
          opportunity.contactId === contactId ||
          opportunity.contactIds?.includes(contactId)
      )
  );
  const resolvedOpportunityId =
    contactOpportunities.some((opportunity) => opportunity.id === resolvedInitialOpportunityId)
      ? resolvedInitialOpportunityId ?? ''
      : contactOpportunities.length === 1
        ? contactOpportunities[0].id
        : '';
  const resolvedOpportunity = opportunities.find((opportunity) => opportunity.id === resolvedOpportunityId) ?? null;
  const followUpReference = followUpFrom
    ? [
        `Continuación de actividad del ${formatDateOnly(followUpFrom.fecha)}.`,
        `Resultado anterior: ${followUpFrom.resultado}.`,
        followUpFrom.proximaAccion ? `Seguimiento pendiente: ${followUpFrom.proximaAccion}.` : '',
      ].filter(Boolean).join(' ')
    : '';

  return {
    fecha: today,
    hora: getCurrentTime(),
    empresa: companyName,
    contactIds: resolvedContactIds,
    opportunityId: resolvedOpportunityId,
    tipo: followUpFrom ? 'Seguimiento' : 'Contacto comercial',
    medio: followUpFrom?.medio ?? activityCatalog.media[0] ?? defaultActivityCatalog.media[0],
    motivo: followUpFrom?.motivo ?? activityCatalog.reasons[0] ?? defaultActivityCatalog.reasons[0],
    resultado: '',
    proximaAccion: followUpFrom?.proximaAccion ?? '',
    fechaProxima: followUpFrom ? getTomorrowDate() : today,
    responsable: resolvedOpportunity?.responsable ?? followUpFrom?.responsable ?? defaultResponsible,
    notas: followUpReference,
  };
}

function mapActivityToFormValues(
  activity: Actividad,
  contacts: Contacto[],
  activityCatalog: ActivityCatalog
): ActivityFormInput {
  const resolvedContactIds = uniqueContactIds([
    ...(activity.contactIds ?? []),
    activity.contactId,
  ]);
  const resolvedContact =
    (resolvedContactIds[0] && contacts.find((contact) => contact.id === resolvedContactIds[0])) ||
    contacts.find(
      (contact) =>
        contact.empresa === activity.empresa && contact.contacto === activity.contacto
    ) ||
    null;

  return {
    fecha: activity.fecha,
    hora: activity.hora ?? '09:00',
    empresa: resolvedContact?.empresa ?? activity.empresa,
    contactIds: resolvedContactIds.length > 0
      ? resolvedContactIds
      : resolvedContact?.id
        ? [resolvedContact.id]
        : [],
    opportunityId: activity.opportunityId ?? '',
    tipo: activity.tipo,
    medio: activity.medio ?? activityCatalog.media[0] ?? defaultActivityCatalog.media[0],
    motivo: activity.motivo ?? activityCatalog.reasons[0] ?? defaultActivityCatalog.reasons[0],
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

function ActivityContactMultiSelect({
  contacts,
  selectedContactIds,
  disabled,
  onChange,
}: {
  contacts: Contacto[];
  selectedContactIds: string[];
  disabled?: boolean;
  onChange: (contactIds: string[]) => void;
}) {
  const selectedContacts = selectedContactIds
    .map((contactId) => contacts.find((contact) => contact.id === contactId) ?? null)
    .filter((contact): contact is Contacto => Boolean(contact));
  const selectedSet = new Set(selectedContactIds);
  const selectedLabel =
    selectedContacts.length > 0
      ? selectedContacts.map((contact) => contact.contacto).join(', ')
      : disabled
        ? 'Elegí una empresa con contactos'
        : 'Seleccionar contacto/s';

  if (disabled || contacts.length === 0) {
    return (
      <Button
        id="contactos"
        type="button"
        variant="outline"
        disabled
        title={selectedLabel}
        className="h-9 w-full justify-between gap-2 px-3 text-left font-normal"
      >
        <span className="truncate text-muted-foreground">{selectedLabel}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Button>
    );
  }

  const toggleContact = (contactId: string) => {
    const nextContactIds = selectedSet.has(contactId)
      ? selectedContactIds.filter((selectedContactId) => selectedContactId !== contactId)
      : [...selectedContactIds, contactId];

    onChange(nextContactIds);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id="contactos"
          type="button"
          variant="outline"
          disabled={disabled}
          title={selectedLabel}
          className="h-9 w-full justify-between gap-2 px-3 text-left font-normal"
        >
          <span className={selectedContacts.length > 0 ? 'truncate' : 'truncate text-muted-foreground'}>
            {selectedLabel}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-72 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        {contacts.map((contact) => (
          <DropdownMenuCheckboxItem
            key={contact.id}
            checked={selectedSet.has(contact.id)}
            onCheckedChange={() => toggleContact(contact.id)}
            onSelect={(event) => event.preventDefault()}
          >
            <span className="truncate">
              {contact.contacto}{contact.cargo ? ` · ${contact.cargo}` : ''}
            </span>
          </DropdownMenuCheckboxItem>
        ))}
        {selectedContactIds.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={(event) => {
                event.preventDefault();
                onChange([]);
              }}
            >
              Limpiar selección
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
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
  followUpFrom,
  onOpenChange,
  onSave,
}: ActivityFormDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const { catalog: activityCatalog } = useActivityCatalog(open);
  const form = useForm<ActivityFormInput, undefined, ActivityFormValues>({
    resolver: zodResolver(activitySchema),
    defaultValues: buildDefaultValues(
      contacts,
      opportunities,
      defaultResponsible,
      initialCompanyName,
      initialContactId,
      initialOpportunityId,
      activityCatalog,
      followUpFrom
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
        ? mapActivityToFormValues(activity, contacts, activityCatalog)
        : buildDefaultValues(
            contacts,
            opportunities,
            defaultResponsible,
            initialCompanyName,
            initialContactId,
            initialOpportunityId,
            activityCatalog,
            followUpFrom
          )
    );
  }, [
    activity,
    activityCatalog,
    contacts,
    defaultResponsible,
    form,
    followUpFrom,
    initialCompanyName,
    initialContactId,
    initialOpportunityId,
    open,
    opportunities,
  ]);

  const selectedCompany = useWatch({ control: form.control, name: 'empresa' });
  const watchedContactIds = useWatch({ control: form.control, name: 'contactIds' });
  const selectedContactIds = useMemo(() => watchedContactIds ?? EMPTY_CONTACT_IDS, [watchedContactIds]);
  const selectedOpportunityId = useWatch({ control: form.control, name: 'opportunityId' });
  const selectedMedium = useWatch({ control: form.control, name: 'medio' });
  const selectedReason = useWatch({ control: form.control, name: 'motivo' });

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
  const selectedPrimaryContact = useMemo(
    () => contacts.find((contact) => contact.id === selectedContactIds[0]) ?? null,
    [contacts, selectedContactIds]
  );
  const lastAutoAssignedContactId = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (!selectedPrimaryContact) {
      lastAutoAssignedContactId.current = null;
      return;
    }

    if (form.getValues('opportunityId')) {
      return;
    }

    if (activity && lastAutoAssignedContactId.current === null) {
      lastAutoAssignedContactId.current = selectedPrimaryContact.id;
      return;
    }

    if (lastAutoAssignedContactId.current === selectedPrimaryContact.id) {
      return;
    }

    const inheritedResponsible = selectedPrimaryContact.responsable?.trim();
    const nextResponsible = assignableUsers.some(
      (user) => user.fullName === inheritedResponsible
    )
      ? inheritedResponsible
      : defaultResponsible;

    if (nextResponsible) {
      form.setValue('responsable', nextResponsible, { shouldValidate: true });
    }

    lastAutoAssignedContactId.current = selectedPrimaryContact.id;
  }, [activity, assignableUsers, defaultResponsible, form, open, selectedPrimaryContact]);

  const contactOpportunities = useMemo(
    () =>
      opportunities
        .filter(
          (opportunity) =>
            selectedContactIds.some(
              (contactId) =>
                opportunity.contactId === contactId ||
                opportunity.contactIds?.includes(contactId)
            )
        )
        .sort((left, right) => right.score - left.score),
    [opportunities, selectedContactIds]
  );
  const selectedOpportunity = useMemo(
    () =>
      contactOpportunities.find((opportunity) => opportunity.id === selectedOpportunityId) ?? null,
    [contactOpportunities, selectedOpportunityId]
  );
  const mediumOptions = useMemo(
    () => Array.from(new Set([...activityCatalog.media, selectedMedium].filter(Boolean))),
    [activityCatalog.media, selectedMedium]
  );
  const reasonOptions = useMemo(
    () => Array.from(new Set([...activityCatalog.reasons, selectedReason].filter(Boolean))),
    [activityCatalog.reasons, selectedReason]
  );
  const responsibleOptions = useMemo(
    () => {
      if (!selectedOpportunity) {
        return assignableUsers;
      }

      const responsibleUser = assignableUsers.find(
        (user) => user.fullName === selectedOpportunity.responsable
      );

      return responsibleUser
        ? [responsibleUser]
        : [{
            id: `opportunity-owner-${selectedOpportunity.id}`,
            email: '',
            fullName: selectedOpportunity.responsable,
            role: 'USER' as const,
            departmentId: null,
            department: null,
          }];
    },
    [assignableUsers, selectedOpportunity]
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    if (!selectedCompany) {
      if (selectedContactIds.length > 0) {
        form.setValue('contactIds', []);
      }

      if (form.getValues('opportunityId')) {
        form.setValue('opportunityId', '');
      }

      return;
    }

    const validCompanyContactIds = new Set(companyContacts.map((contact) => contact.id));
    const nextContactIds = selectedContactIds.filter((contactId) =>
      validCompanyContactIds.has(contactId)
    );

    if (nextContactIds.length === selectedContactIds.length) {
      return;
    }

    form.setValue('contactIds', nextContactIds, { shouldDirty: true });
  }, [companyContacts, form, open, selectedCompany, selectedContactIds]);

  useEffect(() => {
    if (!open) {
      return;
    }

    if (selectedContactIds.length === 0) {
      if (form.getValues('opportunityId')) {
        form.setValue('opportunityId', '');
      }

      return;
    }

    if (
      selectedOpportunityId &&
      contactOpportunities.some((opportunity) => opportunity.id === selectedOpportunityId)
    ) {
      return;
    }

    form.setValue('opportunityId', contactOpportunities.length === 1 ? contactOpportunities[0].id : '');
  }, [contactOpportunities, form, selectedContactIds.length, selectedOpportunityId]);

  useEffect(() => {
    if (!open || !selectedOpportunity?.responsable) {
      return;
    }

    form.setValue('responsable', selectedOpportunity.responsable, { shouldValidate: true });
  }, [form, open, selectedOpportunity]);

  const handleSubmit = form.handleSubmit(async (values) => {
    const linkedContacts = values.contactIds
      .map((contactId) => contacts.find((contact) => contact.id === contactId) ?? null)
      .filter((contact): contact is Contacto => Boolean(contact));
    const linkedContact = linkedContacts[0] ?? null;

    if (!linkedContact || linkedContacts.length !== values.contactIds.length) {
      form.setError('contactIds', { message: 'Seleccioná contactos válidos' });
      return;
    }

    setSubmitError(null);

    try {
      await onSave({
        id: activity?.id ?? generateId('activity-'),
        contactId: linkedContact.id,
        contactIds: linkedContacts.map((contact) => contact.id),
        opportunityId: values.opportunityId || null,
        parentActivityId: activity?.parentActivityId ?? followUpFrom?.id ?? null,
        fecha: values.fecha,
        hora: values.hora,
        empresa: linkedContact.empresa,
        contacto: linkedContacts.map((contact) => contact.contacto).join(', '),
        tipo: values.tipo,
        medio: values.medio,
        motivo: values.motivo,
        resultado: values.resultado,
        proximaAccion: values.proximaAccion,
        fechaProxima: values.fechaProxima || null,
        responsable: selectedOpportunity?.responsable ?? values.responsable,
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
          <DialogDescription className="sr-only">
            Formulario para registrar o editar una actividad comercial.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid max-h-[68vh] gap-4 overflow-y-auto pr-2 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fecha">Fecha</Label>
              <Input id="fecha" type="date" {...form.register('fecha')} />
              <FieldError message={form.formState.errors.fecha?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="hora">Hora</Label>
              <Input id="hora" type="time" {...form.register('hora')} />
              <FieldError message={form.formState.errors.hora?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo de interacción</Label>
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
              <p className="text-xs text-muted-foreground">
                Qué pasó o qué clase de gestión fue. No es el canal usado.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="medio">Medio/canal</Label>
              <select
                id="medio"
                {...form.register('medio')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                {mediumOptions.map((medium) => (
                  <option key={medium} value={medium}>
                    {medium}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Herramienta o canal por el que se habló con el cliente.
              </p>
              <FieldError message={form.formState.errors.medio?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="motivo">Motivo/objetivo</Label>
              <select
                id="motivo"
                {...form.register('motivo')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                {reasonOptions.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Para qué se realizó la actividad.
              </p>
              <FieldError message={form.formState.errors.motivo?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="empresa">Empresa</Label>
              <Input
                id="empresa"
                list="crm-activity-company-options"
                {...companyField}
                onChange={(event) => {
                  companyField.onChange(event);
                  form.setValue('contactIds', [], { shouldDirty: true });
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
                  {matchedCompany.segmento} · {formatLocationParts(matchedCompany.provincia, matchedCompany.ciudad) || 'Sin ubicación'} · {matchedCompany.contactCount}{' '}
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
              <Label htmlFor="contactos">Contacto/s</Label>
              <ActivityContactMultiSelect
                contacts={companyContacts}
                selectedContactIds={selectedContactIds}
                disabled={companyContacts.length === 0}
                onChange={(contactIds) =>
                  form.setValue('contactIds', contactIds, {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              />
              {selectedContactIds.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {selectedContactIds.length} contacto
                  {selectedContactIds.length === 1 ? '' : 's'} seleccionado
                  {selectedContactIds.length === 1 ? '' : 's'}.
                </p>
              ) : companyContacts.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Podés seleccionar uno o varios contactos de esta empresa.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Para registrar actividad primero necesitás un contacto existente.
                </p>
              )}
              <FieldError message={form.formState.errors.contactIds?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="opportunityId">Oportunidad</Label>
              <select
                id="opportunityId"
                value={selectedOpportunityId ?? ''}
                onChange={(event) =>
                  form.setValue('opportunityId', event.target.value, { shouldDirty: true })
                }
                disabled={selectedContactIds.length === 0}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">Sin vincular a oportunidad</option>
                {contactOpportunities.map((opportunity) => (
                  <option key={opportunity.id} value={opportunity.id}>
                    {opportunity.titulo} · {opportunity.estado}
                  </option>
                ))}
              </select>
              {selectedContactIds.length > 0 ? (
                selectedOpportunity ? (
                  <div className="rounded-xl border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Oportunidad vinculada</p>
                    <p className="mt-1">{selectedOpportunity.titulo}</p>
                    <p className="mt-1">
                      {selectedOpportunity.estado} · ${selectedOpportunity.valorPotencial.toLocaleString()} ·{' '}
                      {selectedOpportunity.proximaAccion}
                    </p>
                    <p className="mt-1">
                      Responsable de la oportunidad: {selectedOpportunity.responsable}
                    </p>
                  </div>
                ) : contactOpportunities.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {contactOpportunities.length === 1
                      ? 'Se detectó una sola oportunidad y se vinculó automáticamente.'
                      : `${contactOpportunities.length} oportunidades disponibles para los contactos seleccionados.`}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Este contacto todavía no tiene oportunidades creadas.
                  </p>
                )
              ) : (
                <p className="text-xs text-muted-foreground">
                  Elegí al menos un contacto para vincular la actividad a una oportunidad puntual.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="responsable">Responsable</Label>
              {selectedOpportunity ? (
                <>
                  <Input id="responsable" value={selectedOpportunity.responsable} disabled />
                  <input type="hidden" {...form.register('responsable')} />
                  <p className="text-xs text-muted-foreground">
                    Al estar vinculada a una oportunidad, la actividad hereda el responsable
                    principal de esa oportunidad.
                  </p>
                </>
              ) : (
                <select
                  id="responsable"
                  {...form.register('responsable')}
                  className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
                  disabled={responsibleOptions.length === 0}
                >
                  <option value="">Seleccionar responsable</option>
                  {responsibleOptions.map((user) => (
                    <option key={user.id} value={user.fullName}>
                      {user.fullName}
                    </option>
                  ))}
                </select>
              )}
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
