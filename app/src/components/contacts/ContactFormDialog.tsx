import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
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
import { getContactWarnings, normalizeBusinessRules } from '@/lib/crm-rules';
import { CANALES_CONTACTO, ESTADOS_RELACION, ETAPAS_COMERCIALES, getIndustriaSolucionSugerida, INDUSTRIAS_HTS, LINEAS_SOLUCION_HTS, POTENCIALES, PRIORIDADES, resolveSegmentoIndustria, TIPOS_CUENTA } from '@/types/crm';
import type { CanalContacto, Contacto, Empresa, EstadoRelacion, EtapaComercial, LineaSolucionHTS, OrigenLead, PotencialCuenta, Prioridad, SegmentoIndustria, TamañoEmpresa, TipoCuenta } from '@/types/crm';

const industriaOptions = INDUSTRIAS_HTS.map((item) => item.industria) as [SegmentoIndustria, ...SegmentoIndustria[]];
const lineaOptions = [...LINEAS_SOLUCION_HTS] as [LineaSolucionHTS, ...LineaSolucionHTS[]];
const canalOptions = [...CANALES_CONTACTO] as [CanalContacto, ...CanalContacto[]];
const prioridadOptions = [...PRIORIDADES] as [Prioridad, ...Prioridad[]];
const potencialOptions = [...POTENCIALES] as [PotencialCuenta, ...PotencialCuenta[]];
const tipoCuentaOptions = [...TIPOS_CUENTA] as [TipoCuenta, ...TipoCuenta[]];
const estadoRelacionOptions = [...ESTADOS_RELACION] as [EstadoRelacion, ...EstadoRelacion[]];
const etapaOptions = [...ETAPAS_COMERCIALES] as [EtapaComercial, ...EtapaComercial[]];
const tamañoOptions = ['Micro', 'Pequeña', 'Mediana', 'Grande', 'Corporativa'] as [TamañoEmpresa, ...TamañoEmpresa[]];
const origenOptions = ['Web HTS', 'LinkedIn', 'Referido', 'Base de datos', 'Feria / Evento', 'Frío', 'Gastón', 'Nicolás'] as [OrigenLead, ...OrigenLead[]];

const contactFormSchema = z.object({
  fechaAlta: z.string().min(1), empresa: z.string().min(2), contacto: z.string().min(2), cargo: z.string().min(2),
  email: z.string().email(), telefono: z.string().min(6), industria: z.enum(industriaOptions), subindustria: z.string().min(2),
  zona: z.string().min(2), tamaño: z.enum(tamañoOptions), tipoCuenta: z.enum(tipoCuentaOptions), estadoRelacion: z.enum(estadoRelacionOptions),
  origen: z.enum(origenOptions), solucionPrioritaria: z.enum(lineaOptions), potencial: z.enum(potencialOptions), prioridad: z.enum(prioridadOptions),
  canal: z.enum(canalOptions), ultimoContacto: z.string().optional(), proximaAccion: z.string().min(2), fechaProximaAccion: z.string().optional(),
  responsable: z.string().min(2), etapaComercial: z.enum(etapaOptions), valorPotencial: z.coerce.number().min(0), probabilidad: z.coerce.number().min(0).max(100),
  notas: z.string(), score: z.coerce.number().min(0).max(100),
});

type ContactFormInput = z.input<typeof contactFormSchema>;
type ContactFormValues = z.output<typeof contactFormSchema>;

interface ContactFormDialogProps { open: boolean; onOpenChange: (open: boolean) => void; contact?: Contacto | null; companies: Empresa[]; initialCompanyName?: string | null; mode?: 'contact' | 'company'; onSave: (contact: Contacto, options?: { syncCompany?: boolean; previousCompanyName?: string | null }) => Promise<void> | void; }

function getTodayDate() { return new Date().toISOString().slice(0, 10); }
function buildDefaultValues(defaultResponsible = ''): ContactFormInput { const today = getTodayDate(); return { fechaAlta: today, empresa: '', contacto: '', cargo: '', email: '', telefono: '', industria: INDUSTRIAS_HTS[0].industria, subindustria: '', zona: '', tamaño: 'Mediana', tipoCuenta: 'Prospecto', estadoRelacion: 'Sin gestionar', origen: 'Base de datos', solucionPrioritaria: INDUSTRIAS_HTS[0].solucionSugerida, potencial: 'Medio', prioridad: 'B', canal: 'Email', ultimoContacto: today, proximaAccion: '', fechaProximaAccion: today, responsable: defaultResponsible, etapaComercial: 'Sin contactar', valorPotencial: 0, probabilidad: 50, notas: '', score: 50 }; }
function mapContactToFormValues(contact: Contacto): ContactFormInput { return { fechaAlta: contact.fechaAlta, empresa: contact.empresa, contacto: contact.contacto, cargo: contact.cargo, email: contact.email, telefono: contact.telefono, industria: contact.industria, subindustria: contact.subindustria, zona: contact.zona, tamaño: contact.tamaño, tipoCuenta: contact.tipoCuenta, estadoRelacion: contact.estadoRelacion, origen: contact.origen, solucionPrioritaria: contact.solucionPrioritaria, potencial: contact.potencial, prioridad: contact.prioridad, canal: contact.canal, ultimoContacto: contact.ultimoContacto || '', proximaAccion: contact.proximaAccion, fechaProximaAccion: contact.fechaProximaAccion || '', responsable: contact.responsable, etapaComercial: contact.etapaComercial, valorPotencial: contact.valorPotencial, probabilidad: contact.probabilidad, notas: contact.notas, score: contact.score }; }
function FieldError({ message }: { message?: string }) { return message ? <p className="text-xs text-red-600">{message}</p> : null; }

export function ContactFormDialog({ open, onOpenChange, contact, companies, initialCompanyName, mode = 'contact', onSave }: ContactFormDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const defaultValues = useMemo(() => contact ? mapContactToFormValues(contact) : { ...buildDefaultValues(defaultResponsible), empresa: initialCompanyName ?? '' }, [contact, defaultResponsible, initialCompanyName]);
  const [useExistingCompany, setUseExistingCompany] = useState(Boolean(contact?.empresa || initialCompanyName));
  const [syncCompanyData, setSyncCompanyData] = useState(mode === 'company');
  const form = useForm<ContactFormInput, undefined, ContactFormValues>({ resolver: zodResolver(contactFormSchema), defaultValues });
  const companyField = form.register('empresa');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const formValues = useWatch({ control: form.control });
  const selectedIndustry = resolveSegmentoIndustria(formValues.industria ?? defaultValues.industria);

  useEffect(() => { if (!open || assignableUsers.length === 0) return; const currentResponsible = form.getValues('responsable'); const hasValidResponsible = assignableUsers.some((user) => user.fullName === currentResponsible); if (!hasValidResponsible) form.setValue('responsable', defaultResponsible, { shouldValidate: true }); }, [assignableUsers, defaultResponsible, form, open]);

  const handleIndustryChange = (industria: SegmentoIndustria) => { form.setValue('industria', industria); form.setValue('solucionPrioritaria', getIndustriaSolucionSugerida(industria), { shouldDirty: true }); };
  const applyCompanyProfile = (companyName: string) => { const profile = companies.find((item) => item.empresa === companyName); form.setValue('empresa', companyName, { shouldDirty: true }); if (!profile) return; const normalizedIndustry = resolveSegmentoIndustria(profile.industria); form.setValue('industria', normalizedIndustry, { shouldDirty: true }); form.setValue('zona', profile.zona, { shouldDirty: true }); form.setValue('solucionPrioritaria', profile.solucionPrioritaria || getIndustriaSolucionSugerida(normalizedIndustry), { shouldDirty: true }); };

  const previewValorPotencial = Number(formValues.valorPotencial || 0);
  const previewProbabilidad = Number(formValues.probabilidad || 0);
  const previewWarnings = getContactWarnings(normalizeBusinessRules({
    id: contact?.id ?? 'preview', fechaAlta: formValues.fechaAlta || defaultValues.fechaAlta, empresa: formValues.empresa || '', contacto: formValues.contacto || '', cargo: formValues.cargo || '', email: formValues.email || '', telefono: formValues.telefono || '', industria: selectedIndustry, subindustria: formValues.subindustria || '', zona: formValues.zona || '', tamaño: formValues.tamaño || defaultValues.tamaño, tipoCuenta: formValues.tipoCuenta || defaultValues.tipoCuenta, estadoRelacion: formValues.estadoRelacion || defaultValues.estadoRelacion, origen: formValues.origen || defaultValues.origen, solucionPrioritaria: formValues.solucionPrioritaria || defaultValues.solucionPrioritaria, potencial: formValues.potencial || defaultValues.potencial, prioridad: formValues.prioridad || defaultValues.prioridad, canal: formValues.canal || defaultValues.canal, ultimoContacto: formValues.ultimoContacto || null, proximaAccion: formValues.proximaAccion || '', fechaProximaAccion: formValues.fechaProximaAccion || null, responsable: formValues.responsable || '', etapaComercial: formValues.etapaComercial || defaultValues.etapaComercial, valorPotencial: previewValorPotencial, probabilidad: previewProbabilidad, montoPonderado: Math.round(previewValorPotencial * (previewProbabilidad / 100)), notas: formValues.notas || '', score: Number(formValues.score || 0), ciudad: formValues.zona || '', segmento: selectedIndustry, lineaSolucion: formValues.solucionPrioritaria || defaultValues.solucionPrioritaria, estado: formValues.etapaComercial || defaultValues.etapaComercial, diasSinContacto: contact?.diasSinContacto ?? 0, ultimaActividad: formValues.ultimoContacto || null, esClienteHistorico: (formValues.tipoCuenta || defaultValues.tipoCuenta) !== 'Prospecto'
  }));

  const handleSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await onSave(normalizeBusinessRules({
        id: contact?.id ?? generateId('contact-'), fechaAlta: values.fechaAlta, empresa: values.empresa, contacto: values.contacto, cargo: values.cargo, email: values.email, telefono: values.telefono, industria: values.industria, subindustria: values.subindustria, zona: values.zona, tamaño: values.tamaño, tipoCuenta: values.tipoCuenta, estadoRelacion: values.estadoRelacion, origen: values.origen, solucionPrioritaria: values.solucionPrioritaria, potencial: values.potencial, prioridad: values.prioridad, canal: values.canal, ultimoContacto: values.ultimoContacto || null, proximaAccion: values.proximaAccion, fechaProximaAccion: values.fechaProximaAccion || null, responsable: values.responsable, etapaComercial: values.etapaComercial, valorPotencial: values.valorPotencial, probabilidad: values.probabilidad, montoPonderado: Math.round(values.valorPotencial * (values.probabilidad / 100)), notas: values.notas, score: values.score,
        ciudad: values.zona, segmento: values.industria, lineaSolucion: values.solucionPrioritaria, estado: values.etapaComercial, diasSinContacto: contact?.diasSinContacto ?? 0, ultimaActividad: values.ultimoContacto || null, esClienteHistorico: values.tipoCuenta !== 'Prospecto'
      }), { syncCompany: syncCompanyData, previousCompanyName: contact?.empresa ?? initialCompanyName ?? null });
      onOpenChange(false);
    } catch (error) { setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar el contacto'); }
  });

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[92vh] sm:max-w-5xl"><DialogHeader><DialogTitle>{mode === 'company' ? 'Editar empresa' : contact ? 'Editar contacto' : 'Nuevo contacto'}</DialogTitle></DialogHeader><form onSubmit={handleSubmit} className="space-y-6"><div className="max-h-[72vh] space-y-5 overflow-y-auto pr-1 sm:pr-2">
  <div className="rounded-2xl border border-dashed p-4"><p className="text-sm font-semibold">Empresa</p><div className="mt-4 flex flex-wrap gap-2"><Button type="button" variant={useExistingCompany ? 'default' : 'outline'} onClick={() => setUseExistingCompany(true)}>Empresa existente</Button><Button type="button" variant={!useExistingCompany ? 'default' : 'outline'} onClick={() => { setUseExistingCompany(false); form.setValue('empresa', initialCompanyName ?? contact?.empresa ?? '', { shouldDirty: true }); }}>Nueva empresa</Button></div></div>
  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
    <div className="lg:col-span-2 space-y-2"><Label htmlFor="empresa">Empresa</Label>{useExistingCompany ? <><Input id="empresa" list="crm-company-options" {...companyField} onChange={(event) => { companyField.onChange(event); applyCompanyProfile(event.target.value); }} /><datalist id="crm-company-options">{companies.map((item) => <option key={item.empresa} value={item.empresa}>{item.industria} · {item.zona}</option>)}</datalist></> : <Input id="empresa" {...form.register('empresa')} />}<FieldError message={form.formState.errors.empresa?.message} /></div>
    <div className="space-y-2"><Label htmlFor="contacto">Contacto</Label><Input id="contacto" {...form.register('contacto')} /><FieldError message={form.formState.errors.contacto?.message} /></div>
    <div className="space-y-2"><Label htmlFor="cargo">Cargo</Label><Input id="cargo" {...form.register('cargo')} /><FieldError message={form.formState.errors.cargo?.message} /></div>
    <div className="space-y-2"><Label htmlFor="email">Mail</Label><Input id="email" type="email" {...form.register('email')} /><FieldError message={form.formState.errors.email?.message} /></div>
    <div className="space-y-2"><Label htmlFor="telefono">Teléfono</Label><Input id="telefono" {...form.register('telefono')} /><FieldError message={form.formState.errors.telefono?.message} /></div>
    <div className="space-y-2"><Label htmlFor="industria">Rubro / industria</Label><select id="industria" value={selectedIndustry} onChange={(e) => handleIndustryChange(e.target.value as SegmentoIndustria)} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{INDUSTRIAS_HTS.map((item) => <option key={item.industria} value={item.industria}>{item.industria}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="subindustria">Subindustria</Label><Input id="subindustria" {...form.register('subindustria')} /></div>
    <div className="space-y-2"><Label htmlFor="zona">Zona</Label><Input id="zona" {...form.register('zona')} /></div>
    <div className="space-y-2"><Label htmlFor="tamaño">Tamaño</Label><select id="tamaño" {...form.register('tamaño')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{tamañoOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="tipoCuenta">Tipo de cuenta</Label><select id="tipoCuenta" {...form.register('tipoCuenta')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{tipoCuentaOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="estadoRelacion">Estado de relación</Label><select id="estadoRelacion" {...form.register('estadoRelacion')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{estadoRelacionOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="origen">Origen</Label><select id="origen" {...form.register('origen')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{origenOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="solucionPrioritaria">Solución HTS prioritaria</Label><select id="solucionPrioritaria" {...form.register('solucionPrioritaria')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{lineaOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="potencial">Potencial</Label><select id="potencial" {...form.register('potencial')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{potencialOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="prioridad">Prioridad</Label><select id="prioridad" {...form.register('prioridad')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{prioridadOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="canal">Canal</Label><select id="canal" {...form.register('canal')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{canalOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="responsable">Responsable</Label><select id="responsable" {...form.register('responsable')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{assignableUsers.map((u)=><option key={u.id} value={u.fullName}>{u.fullName}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="etapaComercial">Etapa comercial</Label><select id="etapaComercial" {...form.register('etapaComercial')} className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm">{etapaOptions.map((o)=><option key={o} value={o}>{o}</option>)}</select></div>
    <div className="space-y-2"><Label htmlFor="ultimoContacto">Último contacto</Label><Input id="ultimoContacto" type="date" {...form.register('ultimoContacto')} /></div>
    <div className="space-y-2 lg:col-span-2"><Label htmlFor="proximaAccion">Próxima acción</Label><Input id="proximaAccion" {...form.register('proximaAccion')} /></div>
    <div className="space-y-2"><Label htmlFor="fechaProximaAccion">Fecha próxima acción</Label><Input id="fechaProximaAccion" type="date" {...form.register('fechaProximaAccion')} /></div>
    <div className="space-y-2"><Label htmlFor="valorPotencial">Valor potencial</Label><Input id="valorPotencial" type="number" {...form.register('valorPotencial')} /></div>
    <div className="space-y-2"><Label htmlFor="probabilidad">Probabilidad %</Label><Input id="probabilidad" type="number" {...form.register('probabilidad')} /></div>
    <div className="space-y-2"><Label htmlFor="score">Score</Label><Input id="score" type="number" {...form.register('score')} /></div>
    <div className="space-y-2 lg:col-span-4"><Label htmlFor="notas">Notas</Label><Textarea id="notas" rows={5} {...form.register('notas')} /></div>
  </div>
  <div className="rounded-2xl border border-dashed p-4"><div className="flex items-start gap-3"><input id="syncCompanyData" type="checkbox" className="mt-1 h-4 w-4 rounded border" checked={syncCompanyData} onChange={(event) => setSyncCompanyData(event.target.checked)} /><div><Label htmlFor="syncCompanyData" className="text-sm font-medium">Aplicar datos de empresa a todos los contactos</Label></div></div></div>
</div>{previewWarnings.length > 0 ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><div className="mb-2 flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" />Chequeos operativos</div><ul className="list-disc pl-5">{previewWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div> : null}{submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}<DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? 'Guardando...' : contact ? 'Guardar cambios' : 'Crear contacto'}</Button></DialogFooter></form></DialogContent></Dialog>;
}
