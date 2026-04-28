import { useEffect, useMemo, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { generateId } from '@/lib/id';
import type { Contacto, Oportunidad } from '@/types/crm';
import { ESTADOS_LEAD, PRIORIDADES } from '@/types/crm';

const opportunitySchema = z.object({
  empresa: z.string().min(2),
  contactId: z.string().min(1),
  titulo: z.string().min(2),
  estado: z.enum([...ESTADOS_LEAD] as [typeof ESTADOS_LEAD[number], ...typeof ESTADOS_LEAD[number][]]),
  prioridad: z.enum([...PRIORIDADES] as [typeof PRIORIDADES[number], ...typeof PRIORIDADES[number][]]),
  proximaAccion: z.string().min(2),
  fechaProximaAccion: z.string().optional(),
  responsable: z.string().min(2),
  valorPotencial: z.coerce.number().min(0),
  probabilidad: z.coerce.number().min(0).max(100),
  score: z.coerce.number().min(0).max(100),
  notas: z.string(),
});

type OpportunityFormInput = z.input<typeof opportunitySchema>;
type OpportunityFormValues = z.output<typeof opportunitySchema>;
interface OpportunityFormDialogProps { open: boolean; opportunity?: Oportunidad | null; contacts: Contacto[]; initialCompanyName?: string | null; initialContactId?: string | null; onOpenChange: (open: boolean) => void; onSave: (opportunity: Oportunidad) => Promise<void> | void; }
function getTodayDate() { return new Date().toISOString().slice(0, 10); }
function buildDefaultValues(contacts: Contacto[], defaultResponsible = '', initialCompanyName?: string | null, initialContactId?: string | null): OpportunityFormInput {
  const initialContact = contacts.find((contact) => contact.id === initialContactId) ?? null;
  const companyName = initialContact?.empresa ?? initialCompanyName ?? '';
  const companyContacts = contacts.filter((contact) => contact.empresa === companyName);
  return { empresa: companyName, contactId: initialContact?.id ?? companyContacts[0]?.id ?? '', titulo: companyName ? `${companyName} · Nueva oportunidad` : '', estado: 'Sin contactar', prioridad: 'B', proximaAccion: '', fechaProximaAccion: getTodayDate(), responsable: defaultResponsible, valorPotencial: 0, probabilidad: 50, score: 50, notas: '' };
}
function mapOpportunityToValues(opportunity: Oportunidad, contacts: Contacto[]): OpportunityFormInput {
  const contact = contacts.find((item) => item.id === opportunity.contactId) ?? contacts.find((item) => item.empresa === opportunity.empresa && item.contacto === opportunity.contacto) ?? null;
  return { empresa: contact?.empresa ?? opportunity.empresa, contactId: contact?.id ?? opportunity.contactId, titulo: opportunity.titulo, estado: opportunity.estado, prioridad: opportunity.prioridad, proximaAccion: opportunity.proximaAccion, fechaProximaAccion: opportunity.fechaProximaAccion || '', responsable: opportunity.responsable, valorPotencial: opportunity.valorPotencial, probabilidad: opportunity.probabilidad, score: opportunity.score, notas: opportunity.notas };
}
function FieldError({ message }: { message?: string }) { return message ? <p className="text-xs text-red-600">{message}</p> : null; }

export function OpportunityFormDialog({ open, opportunity, contacts, initialCompanyName, initialContactId, onOpenChange, onSave }: OpportunityFormDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const form = useForm<OpportunityFormInput, undefined, OpportunityFormValues>({ resolver: zodResolver(opportunitySchema), defaultValues: buildDefaultValues(contacts, defaultResponsible, initialCompanyName, initialContactId) });
  const companyField = form.register('empresa');
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => { if (!open) return; form.reset(opportunity ? mapOpportunityToValues(opportunity, contacts) : buildDefaultValues(contacts, defaultResponsible, initialCompanyName, initialContactId)); }, [contacts, defaultResponsible, form, initialCompanyName, initialContactId, open, opportunity]);
  const selectedCompany = useWatch({ control: form.control, name: 'empresa' });
  const selectedContactId = useWatch({ control: form.control, name: 'contactId' });
  const companyContacts = useMemo(() => contacts.filter((contact) => contact.empresa === selectedCompany).sort((a, b) => a.contacto.localeCompare(b.contacto)), [contacts, selectedCompany]);
  const selectedContact = useMemo(() => contacts.find((contact) => contact.id === selectedContactId) ?? null, [contacts, selectedContactId]);
  const lastAutoAssignedContactId = useRef<string | null>(null);

  useEffect(() => { if (!open || assignableUsers.length === 0) return; const currentResponsible = form.getValues('responsable'); const hasValidResponsible = assignableUsers.some((user) => user.fullName === currentResponsible); if (!hasValidResponsible) form.setValue('responsable', defaultResponsible, { shouldValidate: true }); }, [assignableUsers, defaultResponsible, form, open]);
  useEffect(() => { if (!open) return; if (!selectedContact) { lastAutoAssignedContactId.current = null; return; } if (opportunity && lastAutoAssignedContactId.current === null) { lastAutoAssignedContactId.current = selectedContact.id; return; } if (lastAutoAssignedContactId.current === selectedContact.id) return; const inheritedResponsible = selectedContact.responsable?.trim(); const nextResponsible = assignableUsers.some((user) => user.fullName === inheritedResponsible) ? inheritedResponsible : defaultResponsible; if (nextResponsible) form.setValue('responsable', nextResponsible, { shouldValidate: true }); lastAutoAssignedContactId.current = selectedContact.id; }, [assignableUsers, defaultResponsible, form, open, opportunity, selectedContact]);
  useEffect(() => { if (!selectedCompany) { form.setValue('contactId', ''); return; } if (selectedContactId && companyContacts.some((contact) => contact.id === selectedContactId)) return; form.setValue('contactId', companyContacts[0]?.id ?? ''); }, [companyContacts, form, selectedCompany, selectedContactId]);

  const handleSubmit = form.handleSubmit(async (values) => {
    const linkedContact = contacts.find((contact) => contact.id === values.contactId);
    if (!linkedContact) { form.setError('contactId', { message: 'Seleccioná un contacto válido' }); return; }
    setSubmitError(null);
    try {
      await onSave({ id: opportunity?.id ?? generateId('opp-'), contactId: linkedContact.id, empresa: linkedContact.empresa, contacto: linkedContact.contacto, titulo: values.titulo, etapaComercial: values.estado, estado: values.estado, prioridad: values.prioridad, proximaAccion: values.proximaAccion, fechaProximaAccion: values.fechaProximaAccion || null, ultimaActividad: opportunity?.ultimaActividad ?? linkedContact.ultimaActividad, responsable: values.responsable, valorPotencial: values.valorPotencial, probabilidad: values.probabilidad, montoPonderado: Math.round(values.valorPotencial * (values.probabilidad / 100)), score: values.score, notas: values.notas, createdAt: opportunity?.createdAt ?? getTodayDate() });
      onOpenChange(false);
    } catch (error) { setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar la oportunidad'); }
  });

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[92vh] sm:max-w-4xl"><DialogHeader><DialogTitle>{opportunity ? 'Editar oportunidad' : 'Nueva oportunidad'}</DialogTitle></DialogHeader><form onSubmit={handleSubmit} className="space-y-6"><div className="grid max-h-[72vh] gap-4 overflow-y-auto pr-1 sm:pr-2 md:grid-cols-2"><div className="space-y-2"><Label htmlFor="empresa">Empresa</Label><Input id="empresa" list="crm-opportunity-company-options" {...companyField} onChange={(event) => { companyField.onChange(event); form.setValue('contactId', '', { shouldDirty: true }); }} /><datalist id="crm-opportunity-company-options">{Array.from(new Set(contacts.map((contact) => contact.empresa))).map((company) => <option key={company} value={company} />)}</datalist><FieldError message={form.formState.errors.empresa?.message} /></div><div className="space-y-2"><Label htmlFor="contactId">Contacto</Label><select id="contactId" value={selectedContactId} onChange={(event) => form.setValue('contactId', event.target.value, { shouldDirty: true })} disabled={companyContacts.length === 0} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"><option value="">{companyContacts.length > 0 ? 'Seleccionar contacto' : 'Elegí una empresa con contactos'}</option>{companyContacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.contacto} · {contact.cargo}</option>)}</select>{selectedContact ? <p className="text-xs text-muted-foreground">{selectedContact.contacto} · {selectedContact.email}</p> : null}<FieldError message={form.formState.errors.contactId?.message} /></div><div className="space-y-2 md:col-span-2"><Label htmlFor="titulo">Título</Label><Input id="titulo" {...form.register('titulo')} /><FieldError message={form.formState.errors.titulo?.message} /></div><div className="space-y-2"><Label htmlFor="estado">Etapa comercial</Label><select id="estado" {...form.register('estado')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{ESTADOS_LEAD.map((estado) => <option key={estado} value={estado}>{estado}</option>)}</select></div><div className="space-y-2"><Label htmlFor="prioridad">Prioridad</Label><select id="prioridad" {...form.register('prioridad')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{PRIORIDADES.map((prioridad) => <option key={prioridad} value={prioridad}>{prioridad}</option>)}</select></div><div className="space-y-2"><Label htmlFor="valorPotencial">Valor potencial</Label><Input id="valorPotencial" type="number" min="0" {...form.register('valorPotencial')} /><FieldError message={form.formState.errors.valorPotencial?.message} /></div><div className="space-y-2"><Label htmlFor="probabilidad">Probabilidad %</Label><Input id="probabilidad" type="number" min="0" max="100" {...form.register('probabilidad')} /><FieldError message={form.formState.errors.probabilidad?.message} /></div><div className="space-y-2"><Label htmlFor="score">Score</Label><Input id="score" type="number" min="0" max="100" {...form.register('score')} /><FieldError message={form.formState.errors.score?.message} /></div><div className="space-y-2"><Label htmlFor="responsable">Responsable</Label><select id="responsable" {...form.register('responsable')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm" disabled={assignableUsers.length === 0}><option value="">Seleccionar responsable</option>{assignableUsers.map((user) => <option key={user.id} value={user.fullName}>{user.fullName}</option>)}</select><FieldError message={form.formState.errors.responsable?.message} /></div><div className="space-y-2 md:col-span-2"><Label htmlFor="proximaAccion">Próxima acción</Label><Input id="proximaAccion" {...form.register('proximaAccion')} /><FieldError message={form.formState.errors.proximaAccion?.message} /></div><div className="space-y-2"><Label htmlFor="fechaProximaAccion">Fecha próxima acción</Label><Input id="fechaProximaAccion" type="date" {...form.register('fechaProximaAccion')} /></div><div className="space-y-2 md:col-span-2"><Label htmlFor="notas">Notas</Label><Textarea id="notas" rows={5} {...form.register('notas')} /></div></div>{submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}<DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Guardando...' : opportunity ? 'Guardar cambios' : 'Crear oportunidad'}</Button></DialogFooter></form></DialogContent></Dialog>;
}
