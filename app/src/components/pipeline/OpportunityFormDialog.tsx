import { useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { useBranches } from '@/hooks/useBranches';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/crm-api';
import { formatDateInputValue } from '@/lib/date-utils';
import { generateId } from '@/lib/id';
import type { Contacto, Oportunidad } from '@/types/crm';
import { ESTADOS_LEAD, PRIORIDADES } from '@/types/crm';

const opportunitySchema = z.object({
  empresa: z.string().min(2, 'Ingresá la empresa'),
  contactId: z.string().min(1, 'Seleccioná un contacto'),
  titulo: z.string().min(2, 'Ingresá un título'),
  estado: z.enum([...ESTADOS_LEAD] as [typeof ESTADOS_LEAD[number], ...typeof ESTADOS_LEAD[number][]]),
  prioridad: z.enum([...PRIORIDADES] as [typeof PRIORIDADES[number], ...typeof PRIORIDADES[number][]]),
  proximaAccion: z.string().optional().default(''),
  fechaProximaAccion: z.string().optional(),
  responsable: z.string().min(2, 'Seleccioná un responsable'),
  branchId: z.string().min(1, 'Seleccioná una sucursal'),
  valorPotencial: z.coerce.number().positive('Ingresá un valor potencial mayor a 0'),
  currency: z.enum(['USD', 'ARS']),
  probabilidad: z.coerce.number().min(0, 'Mínimo 0').max(100, 'Máximo 100'),
  score: z.coerce.number().min(0, 'Mínimo 0').max(100, 'Máximo 100'),
  notas: z.string(),
});

type OpportunityFormInput = z.input<typeof opportunitySchema>;
type OpportunityFormValues = z.output<typeof opportunitySchema>;
interface OpportunityFormDialogProps { open: boolean; opportunity?: Oportunidad | null; contacts: Contacto[]; initialCompanyName?: string | null; initialContactId?: string | null; dialogTitle?: string; submitLabel?: string; onOpenChange: (open: boolean) => void; onSave: (opportunity: Oportunidad) => Promise<void> | void; }
interface ContactRole {
  id: string;
  key: string;
  label: string;
  isActive: boolean;
}
function getTodayDate() { return formatDateInputValue(); }
function buildDefaultValues(contacts: Contacto[], defaultResponsible = '', defaultBranchId = '', initialCompanyName?: string | null, initialContactId?: string | null): OpportunityFormInput {
  const initialContact = contacts.find((contact) => contact.id === initialContactId) ?? null;
  const companyName = initialContact?.empresa ?? initialCompanyName ?? '';
  const companyContacts = contacts.filter((contact) => contact.empresa === companyName);
  return { empresa: companyName, contactId: initialContact?.id ?? companyContacts[0]?.id ?? '', titulo: companyName ? `${companyName} · Nueva oportunidad` : '', estado: 'Sin contacto', prioridad: 'B', proximaAccion: '', fechaProximaAccion: getTodayDate(), responsable: defaultResponsible, branchId: defaultBranchId, valorPotencial: 0, currency: 'USD', probabilidad: 50, score: 50, notas: '' };
}
function mapOpportunityToValues(opportunity: Oportunidad, contacts: Contacto[]): OpportunityFormInput {
  const contact = contacts.find((item) => item.id === opportunity.contactId) ?? contacts.find((item) => item.empresa === opportunity.empresa && item.contacto === opportunity.contacto) ?? null;
  return { empresa: contact?.empresa ?? opportunity.empresa, contactId: contact?.id ?? opportunity.contactId, titulo: opportunity.titulo, estado: opportunity.estado, prioridad: opportunity.prioridad, proximaAccion: opportunity.proximaAccion, fechaProximaAccion: opportunity.fechaProximaAccion || '', responsable: opportunity.responsable, branchId: opportunity.branchId ?? '', valorPotencial: opportunity.valorPotencial, currency: opportunity.currency ?? 'USD', probabilidad: opportunity.probabilidad, score: opportunity.score, notas: opportunity.notas };
}
function FieldError({ message }: { message?: string }) { return message ? <p className="text-xs text-red-600">{message}</p> : null; }

export function OpportunityFormDialog({ open, opportunity, contacts, initialCompanyName, initialContactId, dialogTitle, submitLabel, onOpenChange, onSave }: OpportunityFormDialogProps) {
  const { token, user } = useAuth();
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const { branches, defaultBranchId } = useBranches();
  const fixedResponsible = opportunity?.responsable ?? user?.fullName ?? defaultResponsible;
  const fixedOwnerUserId = opportunity?.ownerUserId ?? user?.id ?? null;
  const form = useForm<OpportunityFormInput, undefined, OpportunityFormValues>({ resolver: zodResolver(opportunitySchema), defaultValues: buildDefaultValues(contacts, fixedResponsible, defaultBranchId, initialCompanyName, initialContactId) });
  const companyField = form.register('empresa');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [contactRoleIds, setContactRoleIds] = useState<Record<string, string | null>>({});
  const [contactRoles, setContactRoles] = useState<ContactRole[]>([]);
  const [collaboratorIds, setCollaboratorIds] = useState<string[]>([]);

  useEffect(() => { if (!open) return; form.reset(opportunity ? { ...mapOpportunityToValues(opportunity, contacts), branchId: opportunity.branchId ?? defaultBranchId } : buildDefaultValues(contacts, fixedResponsible, defaultBranchId, initialCompanyName, initialContactId)); const timer = window.setTimeout(() => { setSelectedContactIds(opportunity?.contactIds?.length ? opportunity.contactIds : opportunity?.contactId ? [opportunity.contactId] : initialContactId ? [initialContactId] : []); setContactRoleIds(opportunity?.contactRoleIds ?? {}); setCollaboratorIds(opportunity?.collaboratorUserIds ?? []); }, 0); return () => window.clearTimeout(timer); }, [contacts, defaultBranchId, fixedResponsible, form, initialCompanyName, initialContactId, open, opportunity]);
  useEffect(() => { if (!open || !token) return; let isMounted = true; apiRequest<{ contactRoles: ContactRole[] }>('/api/settings/contact-roles', token).then((payload) => { if (isMounted) setContactRoles(payload.contactRoles.filter((role) => role.isActive)); }).catch(() => { if (isMounted) setContactRoles([]); }); return () => { isMounted = false; }; }, [open, token]);
  const selectedCompany = useWatch({ control: form.control, name: 'empresa' });
  const selectedContactId = useWatch({ control: form.control, name: 'contactId' });
  const companyContacts = useMemo(() => contacts.filter((contact) => contact.empresa === selectedCompany).sort((a, b) => a.contacto.localeCompare(b.contacto)), [contacts, selectedCompany]);
  const selectedContact = useMemo(() => contacts.find((contact) => contact.id === selectedContactId) ?? null, [contacts, selectedContactId]);
  const lastAutoAssignedContactId = useRef<string | null>(null);

  useEffect(() => { if (!open || !fixedResponsible) return; form.setValue('responsable', fixedResponsible, { shouldValidate: true }); }, [fixedResponsible, form, open]);
  useEffect(() => { if (!open) return; if (!selectedContact) { lastAutoAssignedContactId.current = null; return; } lastAutoAssignedContactId.current = selectedContact.id; }, [open, selectedContact]);
  useEffect(() => { if (!selectedCompany) { form.setValue('contactId', ''); return; } if (selectedContactId && companyContacts.some((contact) => contact.id === selectedContactId)) return; form.setValue('contactId', companyContacts[0]?.id ?? ''); }, [companyContacts, form, selectedCompany, selectedContactId]);
  useEffect(() => { if (!selectedContactId) return; const timer = window.setTimeout(() => setSelectedContactIds((current) => current.includes(selectedContactId) ? current : [selectedContactId, ...current]), 0); return () => window.clearTimeout(timer); }, [selectedContactId]);
  useEffect(() => {
    if (!selectedContactId) return;
    const principalRole = contactRoles.find((role) => role.key === 'PRINCIPAL');
    if (!principalRole) return;
    const timer = window.setTimeout(() => {
      setContactRoleIds((current) =>
        current[selectedContactId] ? current : { ...current, [selectedContactId]: principalRole.id }
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [contactRoles, selectedContactId]);

  const toggleCollaborator = (userId: string) => {
    setCollaboratorIds((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
    );
  };
  const toggleContact = (contactId: string) => {
    if (contactId === selectedContactId) {
      return;
    }

    setSelectedContactIds((current) => {
      const isRemoving = current.includes(contactId);
      if (isRemoving) {
        setContactRoleIds((roles) => {
          const nextRoles = { ...roles };
          delete nextRoles[contactId];
          return nextRoles;
        });
        return current.filter((id) => id !== contactId);
      }

      return [...current, contactId];
    });
  };
  const updateContactRole = (contactId: string, roleId: string) => {
    setContactRoleIds((current) => ({
      ...current,
      [contactId]: roleId || null,
    }));
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!opportunity && values.proximaAccion.trim().length < 2) {
      form.setError('proximaAccion', { message: 'Ingresá la próxima acción' });
      return;
    }

    const linkedContact = contacts.find((contact) => contact.id === values.contactId);
    if (!linkedContact) { form.setError('contactId', { message: 'Seleccioná un contacto válido' }); return; }
    const ownerUserId = fixedOwnerUserId ?? assignableUsers.find((item) => item.fullName === values.responsable)?.id ?? null;
    const validCompanyContactIds = new Set(companyContacts.map((contact) => contact.id));
    const contactIds = Array.from(new Set([linkedContact.id, ...selectedContactIds])).filter((contactId) => validCompanyContactIds.has(contactId));
    setSubmitError(null);
    const selectedContactRoleIds = Object.fromEntries(
      contactIds.map((contactId) => [contactId, contactRoleIds[contactId] ?? null])
    );
    try {
      await onSave({ id: opportunity?.id ?? generateId('opp-'), contactId: linkedContact.id, contactIds, contactRoleIds: selectedContactRoleIds, ownerUserId, collaboratorUserIds: collaboratorIds.filter((userId) => userId !== ownerUserId), branchId: values.branchId, branch: branches.find((branch) => branch.id === values.branchId) ?? opportunity?.branch ?? null, empresa: linkedContact.empresa, contacto: linkedContact.contacto, titulo: values.titulo, etapaComercial: values.estado, estado: values.estado, prioridad: values.prioridad, proximaAccion: values.proximaAccion, fechaProximaAccion: values.fechaProximaAccion || null, ultimaActividad: opportunity?.ultimaActividad ?? linkedContact.ultimaActividad, responsable: values.responsable, valorPotencial: values.valorPotencial, currency: values.currency, probabilidad: values.probabilidad, montoPonderado: Math.round(values.valorPotencial * (values.probabilidad / 100)), score: values.score, notas: values.notas, createdAt: opportunity?.createdAt ?? getTodayDate() });
      onOpenChange(false);
    } catch (error) { setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar la oportunidad'); }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{dialogTitle ?? (opportunity ? 'Editar oportunidad' : 'Nueva oportunidad')}</DialogTitle>
          <DialogDescription className="sr-only">
            Formulario para crear o editar una oportunidad comercial.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1 sm:pr-2 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="empresa">Empresa</Label>
              <Input
                id="empresa"
                list="crm-opportunity-company-options"
                {...companyField}
                onChange={(event) => {
                  companyField.onChange(event);
                  form.setValue('contactId', '', { shouldDirty: true });
                  setSelectedContactIds([]);
                  setContactRoleIds({});
                }}
              />
              <datalist id="crm-opportunity-company-options">
                {Array.from(new Set(contacts.map((contact) => contact.empresa))).map((company) => (
                  <option key={company} value={company} />
                ))}
              </datalist>
              <FieldError message={form.formState.errors.empresa?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="contactId">Contacto principal</Label>
              <select
                id="contactId"
                value={selectedContactId}
                onChange={(event) =>
                  form.setValue('contactId', event.target.value, { shouldDirty: true })
                }
                disabled={companyContacts.length === 0}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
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
                  {selectedContact.contacto} · {selectedContact.email}
                </p>
              ) : null}
              <FieldError message={form.formState.errors.contactId?.message} />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label>Contactos asignados</Label>
              <div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
                {companyContacts.length > 0 ? (
                  companyContacts.map((contact) => {
                    const isSelected =
                      selectedContactIds.includes(contact.id) || contact.id === selectedContactId;

                    return (
                      <div key={contact.id} className="rounded-lg border bg-background/60 p-2">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={contact.id === selectedContactId}
                            onChange={() => toggleContact(contact.id)}
                          />
                          <span className="font-medium">{contact.contacto}</span>
                          {contact.id === selectedContactId ? (
                            <span className="text-xs text-muted-foreground">(principal)</span>
                          ) : null}
                        </label>
                        {isSelected ? (
                          <select
                            value={contactRoleIds[contact.id] ?? ''}
                            onChange={(event) => updateContactRole(contact.id, event.target.value)}
                            className="border-input mt-2 h-8 w-full rounded-md border bg-transparent px-2 py-1 text-xs"
                          >
                            <option value="">Sin rol definido</option>
                            {contactRoles.map((role) => (
                              <option key={role.id} value={role.id}>
                                {role.label}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  <p className="text-sm text-muted-foreground">Sin contactos para esta empresa.</p>
                )}
              </div>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="titulo">Título</Label>
              <Input id="titulo" {...form.register('titulo')} />
              <FieldError message={form.formState.errors.titulo?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="estado">Etapa comercial</Label>
              <select
                id="estado"
                {...form.register('estado')}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                {ESTADOS_LEAD.map((estado) => (
                  <option key={estado} value={estado}>
                    {estado}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="prioridad">Prioridad</Label>
              <select
                id="prioridad"
                {...form.register('prioridad')}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                {PRIORIDADES.map((prioridad) => (
                  <option key={prioridad} value={prioridad}>
                    {prioridad}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="valorPotencial">Valor potencial</Label>
              <Input id="valorPotencial" type="number" min="0" {...form.register('valorPotencial')} />
              <FieldError message={form.formState.errors.valorPotencial?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="currency">Moneda</Label>
              <select
                id="currency"
                {...form.register('currency')}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="USD">USD</option>
                <option value="ARS">ARS</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="probabilidad">Probabilidad %</Label>
              <Input
                id="probabilidad"
                type="number"
                min="0"
                max="100"
                {...form.register('probabilidad')}
              />
              <FieldError message={form.formState.errors.probabilidad?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="score">Score</Label>
              <Input id="score" type="number" min="0" max="100" {...form.register('score')} />
              <FieldError message={form.formState.errors.score?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="responsable">Responsable</Label>
              <select
                id="responsable"
                {...form.register('responsable')}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                disabled
              >
                <option value="">Seleccionar responsable</option>
                {fixedResponsible && !assignableUsers.some((user) => user.fullName === fixedResponsible) ? (
                  <option value={fixedResponsible}>{fixedResponsible}</option>
                ) : null}
                {assignableUsers.map((user) => (
                  <option key={user.id} value={user.fullName}>
                    {user.fullName}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                El responsable principal queda fijo como creador de la oportunidad.
              </p>
              <FieldError message={form.formState.errors.responsable?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="branchId">Sucursal responsable</Label>
              <select
                id="branchId"
                {...form.register('branchId')}
                className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
              >
                <option value="">Seleccionar sucursal</option>
                {branches
                  .filter((branch) => branch.isActive || branch.id === opportunity?.branchId)
                  .map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Define qué gerente de sucursal recibirá validaciones y alertas del proyecto.
              </p>
              <FieldError message={form.formState.errors.branchId?.message} />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label>Colaboradores HTS</Label>
              <div className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
                {assignableUsers.length > 0 ? (
                  assignableUsers.map((user) => (
                    <label key={user.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={collaboratorIds.includes(user.id)}
                        disabled={user.id === fixedOwnerUserId}
                        onChange={() => toggleCollaborator(user.id)}
                      />
                      {user.fullName}
                      {user.id === fixedOwnerUserId ? (
                        <span className="text-xs text-muted-foreground">(responsable)</span>
                      ) : null}
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">Sin usuarios disponibles.</p>
                )}
              </div>
            </div>

            {!opportunity ? (
              <>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="proximaAccion">Próxima acción</Label>
                  <Input id="proximaAccion" {...form.register('proximaAccion')} />
                  <p className="text-xs text-muted-foreground">
                    Al crear la oportunidad, esta próxima acción se registra como actividad
                    automática vinculada a la oportunidad.
                  </p>
                  <FieldError message={form.formState.errors.proximaAccion?.message} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fechaProximaAccion">Fecha próxima acción</Label>
                  <Input
                    id="fechaProximaAccion"
                    type="date"
                    {...form.register('fechaProximaAccion')}
                  />
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed bg-muted/30 p-3 text-sm text-muted-foreground md:col-span-2">
                La última actividad y la próxima acción se actualizan cargando una actividad, no
                editando la oportunidad.
              </div>
            )}

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="notas">Notas</Label>
              <Textarea id="notas" rows={5} {...form.register('notas')} />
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
                : submitLabel ?? (opportunity ? 'Guardar cambios' : 'Crear oportunidad')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
