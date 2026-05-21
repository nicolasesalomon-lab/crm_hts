import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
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
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { formatDateInputValue } from '@/lib/date-utils';
import { generateId } from '@/lib/id';
import { getContactWarnings, normalizeBusinessRules } from '@/lib/crm-rules';
import {
  ARGENTINA_PROVINCE_OPTIONS,
  formatLocationParts,
  formatProvinceSelection,
  parseProvinceSelection,
} from '@/lib/location';
import {
  ESTADOS_RELACION,
  ETAPAS_COMERCIALES,
  formatTipoCuenta,
  getIndustriaSolucionSugerida,
  INDUSTRIAS_HTS,
  LINEAS_SOLUCION_HTS,
  POTENCIALES,
  PRIORIDADES,
  resolveSegmentoIndustria,
  TIPOS_CUENTA,
} from '@/types/crm';
import type {
  Contacto,
  Empresa,
  EstadoRelacion,
  EtapaComercial,
  LineaSolucionHTS,
  OrigenLead,
  PotencialCuenta,
  Prioridad,
  SegmentoIndustria,
  TamañoEmpresa,
  TipoCuenta,
} from '@/types/crm';

const industriaOptions = INDUSTRIAS_HTS.map((item) => item.industria) as [
  SegmentoIndustria,
  ...SegmentoIndustria[],
];
const lineaOptions = [...LINEAS_SOLUCION_HTS] as [LineaSolucionHTS, ...LineaSolucionHTS[]];
const prioridadOptions = [...PRIORIDADES] as [Prioridad, ...Prioridad[]];
const potencialOptions = [...POTENCIALES] as [PotencialCuenta, ...PotencialCuenta[]];
const tipoCuentaOptions = [...TIPOS_CUENTA] as [TipoCuenta, ...TipoCuenta[]];
const estadoRelacionOptions = [...ESTADOS_RELACION] as [EstadoRelacion, ...EstadoRelacion[]];
const etapaOptions = [...ETAPAS_COMERCIALES] as [EtapaComercial, ...EtapaComercial[]];
const tamañoOptions = ['Micro', 'Pequeña', 'Mediana', 'Grande', 'Corporativa'] as [
  TamañoEmpresa,
  ...TamañoEmpresa[],
];
const origenOptions = [
  'Web HTS',
  'LinkedIn',
  'Referido',
  'Base de datos',
  'Feria / Evento',
] as [OrigenLead, ...OrigenLead[]];

const optionalTextSchema = z.string().trim();
const optionalEmailSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || z.string().email().safeParse(value).success, {
    message: 'Ingresá un email válido o dejá el campo vacío',
  });

const contactFormSchema = z
  .object({
    fechaAlta: z.string().min(1, 'Ingresá la fecha de alta'),
    empresa: z.string().min(2, 'Ingresá la empresa'),
    contacto: z.string().min(2, 'Ingresá el nombre del contacto'),
    cargo: optionalTextSchema,
    email: optionalEmailSchema,
    telefono: optionalTextSchema,
    industria: z.enum(industriaOptions),
    subindustria: optionalTextSchema,
    provincia: optionalTextSchema,
    ciudad: optionalTextSchema,
    tamaño: z.enum(tamañoOptions),
    tipoCuenta: z.enum(tipoCuentaOptions),
    estadoRelacion: z.enum(estadoRelacionOptions),
    origen: z.enum(origenOptions),
    solucionPrioritaria: z.enum(lineaOptions),
    potencial: z.enum(potencialOptions),
    prioridad: z.enum(prioridadOptions),
    ultimoContacto: z.string().optional(),
    proximaAccion: optionalTextSchema,
    fechaProximaAccion: z.string().optional(),
    responsable: z.string().min(2, 'Seleccioná un responsable'),
    etapaComercial: z.enum(etapaOptions),
    notas: z.string(),
  })
  .superRefine((values, context) => {
    if (!values.email.trim() && !values.telefono.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Completá email o teléfono: al menos uno es obligatorio',
      });
    }
  });

type ContactFormInput = z.input<typeof contactFormSchema>;
type ContactFormValues = z.output<typeof contactFormSchema>;

interface ContactFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contact?: Contacto | null;
  companies: Empresa[];
  initialCompanyName?: string | null;
  mode?: 'contact' | 'company';
  onSave: (
    contact: Contacto,
    options?: { syncCompany?: boolean; previousCompanyName?: string | null }
  ) => Promise<void> | void;
}

function getTodayDate() {
  return formatDateInputValue();
}

function formatLocation(provincia?: string | null, ciudad?: string | null) {
  return formatLocationParts(provincia, ciudad) || 'Sin ubicación';
}

function normalizeOrigenLead(value: OrigenLead | string): OrigenLead {
  if (origenOptions.includes(value as OrigenLead)) {
    return value as OrigenLead;
  }

  if (value === 'Gastón' || value === 'Nicolás') {
    return 'Referido';
  }

  return 'Base de datos';
}

function buildDefaultValues(defaultResponsible = ''): ContactFormInput {
  const today = getTodayDate();

  return {
    fechaAlta: today,
    empresa: '',
    contacto: '',
    cargo: '',
    email: '',
    telefono: '',
    industria: INDUSTRIAS_HTS[0].industria,
    subindustria: '',
    provincia: '',
    ciudad: '',
    tamaño: 'Mediana',
    tipoCuenta: 'Prospecto',
    estadoRelacion: 'Sin gestionar',
    origen: 'Base de datos',
    solucionPrioritaria: INDUSTRIAS_HTS[0].solucionSugerida,
    potencial: 'Medio',
    prioridad: 'B',
    ultimoContacto: '',
    proximaAccion: '',
    fechaProximaAccion: '',
    responsable: defaultResponsible,
    etapaComercial: 'Sin contacto',
    notas: '',
  };
}

function applyCompanyToFormValues(values: ContactFormInput, company?: Empresa | null): ContactFormInput {
  if (!company) {
    return values;
  }

  const industria = resolveSegmentoIndustria(company.industria);

  return {
    ...values,
    empresa: company.empresa,
    industria,
    provincia: company.provincia,
    ciudad: company.ciudad,
    etapaComercial: company.etapaComercial,
    tipoCuenta: company.tipoCuenta,
    estadoRelacion: company.estadoRelacion,
    potencial: company.potencial,
    prioridad: company.prioridad,
    responsable: company.responsable,
    solucionPrioritaria:
      company.solucionPrioritaria || getIndustriaSolucionSugerida(industria),
  };
}

function mapContactToFormValues(contact: Contacto): ContactFormInput {
  return {
    fechaAlta: contact.fechaAlta,
    empresa: contact.empresa,
    contacto: contact.contacto,
    cargo: contact.cargo,
    email: contact.email,
    telefono: contact.telefono,
    industria: contact.industria,
    subindustria: contact.subindustria,
    provincia: contact.provincia,
    ciudad: contact.ciudad,
    tamaño: contact.tamaño,
    tipoCuenta: contact.tipoCuenta,
    estadoRelacion: contact.estadoRelacion,
    origen: normalizeOrigenLead(contact.origen),
    solucionPrioritaria: contact.solucionPrioritaria,
    potencial: contact.potencial,
    prioridad: contact.prioridad,
    ultimoContacto: contact.ultimoContacto || '',
    proximaAccion: contact.proximaAccion,
    fechaProximaAccion: contact.fechaProximaAccion || '',
    responsable: contact.responsable,
    etapaComercial: contact.etapaComercial,
    notas: contact.notas,
  };
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-red-600">{message}</p> : null;
}

function ProvinceMultiSelect({
  value,
  onChange,
}: {
  value?: string | null;
  onChange: (value: string) => void;
}) {
  const selectedValues = parseProvinceSelection(value);
  const knownOptions = new Set(ARGENTINA_PROVINCE_OPTIONS);
  const extraOptions = selectedValues.filter((item) => !knownOptions.has(item as typeof ARGENTINA_PROVINCE_OPTIONS[number]));
  const options = [...ARGENTINA_PROVINCE_OPTIONS, ...extraOptions];
  const selectedSet = new Set(selectedValues);
  const selectedLabel = selectedValues.length > 0
    ? selectedValues.join(', ')
    : 'Seleccionar provincia/s';

  const toggleProvince = (option: string) => {
    const nextValues = selectedSet.has(option)
      ? selectedValues.filter((item) => item !== option)
      : [...selectedValues, option];

    onChange(formatProvinceSelection(nextValues));
  };

  return (
    <div className="space-y-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            id="provincia"
            type="button"
            variant="outline"
            className="h-9 w-full justify-between gap-2 px-3 text-left font-normal"
            title={selectedLabel}
          >
            <span className={selectedValues.length > 0 ? 'truncate' : 'truncate text-muted-foreground'}>
              {selectedLabel}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className="max-h-72 w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
        >
          {options.map((option) => {
            const isSelected = selectedSet.has(option);

            return (
              <DropdownMenuCheckboxItem
                key={option}
                checked={isSelected}
                onCheckedChange={() => toggleProvince(option)}
                onSelect={(event) => event.preventDefault()}
              >
                {option}
              </DropdownMenuCheckboxItem>
            );
          })}
          {selectedValues.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  onChange('');
                }}
              >
                Limpiar selección
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <p className="text-xs text-muted-foreground">
        Podés elegir más de una. Al cerrar, queda visible la selección.
      </p>
    </div>
  );
}

export function ContactFormDialog({
  open,
  onOpenChange,
  contact,
  companies,
  initialCompanyName,
  mode = 'contact',
  onSave,
}: ContactFormDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const defaultValues = useMemo(() => {
    if (contact) {
      return mapContactToFormValues(contact);
    }

    const baseValues = {
      ...buildDefaultValues(defaultResponsible),
      empresa: initialCompanyName ?? '',
    };

    return applyCompanyToFormValues(
      baseValues,
      companies.find((item) => item.empresa === initialCompanyName) ?? null
    );
  }, [companies, contact, defaultResponsible, initialCompanyName]);
  const [useExistingCompany, setUseExistingCompany] = useState(
    Boolean(contact?.empresa || initialCompanyName)
  );
  const [syncCompanyData, setSyncCompanyData] = useState(mode === 'company');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<ContactFormInput, undefined, ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues,
  });
  const companyField = form.register('empresa');
  const formValues = useWatch({ control: form.control });
  const selectedIndustry = resolveSegmentoIndustria(formValues.industria ?? defaultValues.industria);
  const selectedCompanyProfile = useMemo(
    () => companies.find((item) => item.empresa === formValues.empresa) ?? null,
    [companies, formValues.empresa]
  );
  const showCompanyFields = mode === 'company' || !useExistingCompany;
  const isCreatingContact = mode === 'contact' && !contact;

  useEffect(() => {
    if (!open || assignableUsers.length === 0) {
      return;
    }

    const currentResponsible = form.getValues('responsable');
    const hasValidResponsible = assignableUsers.some((user) => user.fullName === currentResponsible);

    if (!hasValidResponsible) {
      form.setValue('responsable', defaultResponsible, { shouldValidate: true });
    }
  }, [assignableUsers, defaultResponsible, form, open]);

  const handleIndustryChange = (industria: SegmentoIndustria) => {
    form.setValue('industria', industria);
    form.setValue('solucionPrioritaria', getIndustriaSolucionSugerida(industria), {
      shouldDirty: true,
    });
  };

  const applyCompanyProfile = (companyName: string) => {
    const profile = companies.find((item) => item.empresa === companyName);
    form.setValue('empresa', companyName, { shouldDirty: true });

    if (!profile) {
      return;
    }

    const normalizedIndustry = resolveSegmentoIndustria(profile.industria);
    form.setValue('industria', normalizedIndustry, { shouldDirty: true });
    form.setValue('provincia', profile.provincia, { shouldDirty: true });
    form.setValue('ciudad', profile.ciudad, { shouldDirty: true });
    form.setValue('etapaComercial', profile.etapaComercial, { shouldDirty: true });
    form.setValue('tipoCuenta', profile.tipoCuenta, { shouldDirty: true });
    form.setValue('estadoRelacion', profile.estadoRelacion, { shouldDirty: true });
    form.setValue('potencial', profile.potencial, { shouldDirty: true });
    form.setValue('prioridad', profile.prioridad, { shouldDirty: true });
    form.setValue('responsable', profile.responsable, { shouldDirty: true });
    form.setValue(
      'solucionPrioritaria',
      profile.solucionPrioritaria || getIndustriaSolucionSugerida(normalizedIndustry),
      { shouldDirty: true }
    );
  };

  const previewWarnings = getContactWarnings(
    normalizeBusinessRules({
      id: contact?.id ?? 'preview',
      fechaAlta: formValues.fechaAlta || defaultValues.fechaAlta,
      empresa: formValues.empresa || '',
      contacto: formValues.contacto || '',
      cargo: formValues.cargo || '',
      email: formValues.email || '',
      telefono: formValues.telefono || '',
      industria: selectedIndustry,
      subindustria: formValues.subindustria || '',
      provincia: formValues.provincia || '',
      zona: formValues.ciudad || '',
      tamaño: formValues.tamaño || defaultValues.tamaño,
      tipoCuenta: formValues.tipoCuenta || defaultValues.tipoCuenta,
      estadoRelacion: formValues.estadoRelacion || defaultValues.estadoRelacion,
      origen: formValues.origen || defaultValues.origen,
      solucionPrioritaria: formValues.solucionPrioritaria || defaultValues.solucionPrioritaria,
      potencial: formValues.potencial || defaultValues.potencial,
      prioridad: formValues.prioridad || defaultValues.prioridad,
      canal: contact?.canal ?? 'Email',
      ultimoContacto: formValues.ultimoContacto || null,
      proximaAccion: formValues.proximaAccion || '',
      fechaProximaAccion: formValues.fechaProximaAccion || null,
      responsable: formValues.responsable || '',
      etapaComercial: formValues.etapaComercial || defaultValues.etapaComercial,
      valorPotencial: contact?.valorPotencial ?? 0,
      probabilidad: contact?.probabilidad ?? 0,
      montoPonderado: contact?.montoPonderado ?? 0,
      notas: formValues.notas || '',
      score: contact?.score ?? 0,
      ciudad: formValues.ciudad || '',
      segmento: selectedIndustry,
      lineaSolucion: formValues.solucionPrioritaria || defaultValues.solucionPrioritaria,
      estado: formValues.etapaComercial || defaultValues.etapaComercial,
      diasSinContacto: contact?.diasSinContacto ?? 0,
      ultimaActividad: formValues.ultimoContacto || null,
      esClienteHistorico: (formValues.tipoCuenta || defaultValues.tipoCuenta) !== 'Prospecto',
    })
  );
  const visiblePreviewWarnings = isCreatingContact
    ? previewWarnings.filter(
        (warning) =>
          !['Sin último contacto', 'Sin próxima acción', 'Sin fecha próxima acción'].includes(
            warning
          )
      )
    : previewWarnings;

  const handleSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);

    try {
      const companyProfile = useExistingCompany
        ? companies.find((item) => item.empresa === values.empresa) ?? null
        : null;
      const reusedCompanyProfile = companyProfile && !showCompanyFields ? companyProfile : null;
      const resolvedIndustry = reusedCompanyProfile
        ? resolveSegmentoIndustria(reusedCompanyProfile.industria)
        : values.industria;
      const resolvedProvince = reusedCompanyProfile ? reusedCompanyProfile.provincia : values.provincia;
      const resolvedCity = reusedCompanyProfile ? reusedCompanyProfile.ciudad : values.ciudad;
      const resolvedStage = reusedCompanyProfile ? reusedCompanyProfile.etapaComercial : values.etapaComercial;
      const resolvedSolution = reusedCompanyProfile
        ? reusedCompanyProfile.solucionPrioritaria
        : values.solucionPrioritaria;
      const resolvedTipoCuenta = reusedCompanyProfile ? reusedCompanyProfile.tipoCuenta : values.tipoCuenta;
      const resolvedEstadoRelacion = reusedCompanyProfile
        ? reusedCompanyProfile.estadoRelacion
        : values.estadoRelacion;
      const resolvedPotencial = reusedCompanyProfile ? reusedCompanyProfile.potencial : values.potencial;
      const resolvedPrioridad = reusedCompanyProfile ? reusedCompanyProfile.prioridad : values.prioridad;
      const resolvedResponsable = reusedCompanyProfile
        ? reusedCompanyProfile.responsable
        : values.responsable;

      await onSave(
        normalizeBusinessRules({
          id: contact?.id ?? generateId('contact-'),
          fechaAlta: values.fechaAlta,
          empresa: values.empresa,
          contacto: values.contacto,
          cargo: values.cargo,
          email: values.email,
          telefono: values.telefono,
          industria: resolvedIndustry,
          subindustria: values.subindustria,
          provincia: resolvedProvince,
          zona: resolvedCity,
          tamaño: values.tamaño,
          tipoCuenta: resolvedTipoCuenta,
          estadoRelacion: resolvedEstadoRelacion,
          origen: values.origen,
          solucionPrioritaria: resolvedSolution,
          potencial: resolvedPotencial,
          prioridad: resolvedPrioridad,
          canal: contact?.canal ?? 'Email',
          ultimoContacto: isCreatingContact ? null : values.ultimoContacto || null,
          proximaAccion: isCreatingContact ? '' : values.proximaAccion,
          fechaProximaAccion: isCreatingContact ? null : values.fechaProximaAccion || null,
          responsable: resolvedResponsable,
          etapaComercial: resolvedStage,
          valorPotencial: contact?.valorPotencial ?? 0,
          probabilidad: contact?.probabilidad ?? 0,
          montoPonderado: contact?.montoPonderado ?? 0,
          notas: values.notas,
          score: contact?.score ?? 0,
          ciudad: resolvedCity,
          segmento: resolvedIndustry,
          lineaSolucion: resolvedSolution,
          estado: resolvedStage,
          diasSinContacto: contact?.diasSinContacto ?? 0,
          ultimaActividad: isCreatingContact ? null : values.ultimoContacto || null,
          esClienteHistorico: resolvedTipoCuenta !== 'Prospecto',
        }),
        {
          syncCompany: showCompanyFields && syncCompanyData,
          previousCompanyName: contact?.empresa ?? initialCompanyName ?? null,
        }
      );
      onOpenChange(false);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar el contacto');
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {mode === 'company' ? 'Editar empresa' : contact ? 'Editar contacto' : 'Nuevo contacto'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-4">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 sm:pr-2">
            <div className="rounded-2xl border border-dashed p-4">
              <p className="text-sm font-semibold">Empresa</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Provincia, ciudad, etapa comercial, tipo, potencial, prioridad y responsable
                pertenecen a la empresa. Si la empresa ya existe, esos datos se reutilizan
                automáticamente.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={useExistingCompany ? 'default' : 'outline'}
                  onClick={() => {
                    setUseExistingCompany(true);
                    setSyncCompanyData(mode === 'company');
                    applyCompanyProfile(form.getValues('empresa'));
                  }}
                >
                  Empresa existente
                </Button>
                <Button
                  type="button"
                  variant={!useExistingCompany ? 'default' : 'outline'}
                  onClick={() => {
                    setUseExistingCompany(false);
                    setSyncCompanyData(true);
                    form.setValue('empresa', initialCompanyName ?? contact?.empresa ?? '', {
                      shouldDirty: true,
                    });
                  }}
                >
                  Nueva empresa / editar empresa
                </Button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2 lg:col-span-2">
                <Label htmlFor="empresa">Empresa</Label>
                {useExistingCompany ? (
                  <>
                    <Input
                      id="empresa"
                      list="crm-company-options"
                      {...companyField}
                      onChange={(event) => {
                        companyField.onChange(event);
                        applyCompanyProfile(event.target.value);
                      }}
                    />
                    <datalist id="crm-company-options">
                      {companies.map((item) => (
                        <option key={item.empresa} value={item.empresa}>
                          {item.industria} · {formatLocation(item.provincia, item.ciudad)}
                        </option>
                      ))}
                    </datalist>
                  </>
                ) : (
                  <Input id="empresa" {...form.register('empresa')} />
                )}
                <FieldError message={form.formState.errors.empresa?.message} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="contacto">Contacto</Label>
                <Input id="contacto" {...form.register('contacto')} />
                <FieldError message={form.formState.errors.contacto?.message} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="cargo">Cargo (opcional)</Label>
                <Input id="cargo" {...form.register('cargo')} />
                <FieldError message={form.formState.errors.cargo?.message} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">Mail</Label>
                <Input id="email" type="email" {...form.register('email')} />
                <FieldError message={form.formState.errors.email?.message} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="telefono">Teléfono</Label>
                <Input id="telefono" {...form.register('telefono')} />
                <FieldError message={form.formState.errors.telefono?.message} />
              </div>

              <p className="text-xs text-muted-foreground md:col-span-2">
                Mail y teléfono son opcionales individualmente, pero al menos uno debe estar
                completo.
              </p>

              {showCompanyFields ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="industria">Rubro / industria</Label>
                    <select
                      id="industria"
                      value={selectedIndustry}
                      onChange={(event) => handleIndustryChange(event.target.value as SegmentoIndustria)}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {INDUSTRIAS_HTS.map((item) => (
                        <option key={item.industria} value={item.industria}>
                          {item.industria}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="subindustria">Subindustria (opcional)</Label>
                    <Input id="subindustria" {...form.register('subindustria')} />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="provincia">Provincia/s (opcional)</Label>
                    <ProvinceMultiSelect
                      value={formValues.provincia}
                      onChange={(value) => form.setValue('provincia', value, { shouldDirty: true })}
                    />
                    <FieldError message={form.formState.errors.provincia?.message} />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="ciudad">Ciudad (opcional)</Label>
                    <Input id="ciudad" {...form.register('ciudad')} />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="etapaComercial">Etapa comercial de la empresa</Label>
                    <select
                      id="etapaComercial"
                      {...form.register('etapaComercial')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {etapaOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tamaño">Tamaño</Label>
                    <select
                      id="tamaño"
                      {...form.register('tamaño')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {tamañoOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tipoCuenta">Tipo de cuenta</Label>
                    <select
                      id="tipoCuenta"
                      {...form.register('tipoCuenta')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {tipoCuentaOptions.map((option) => (
                        <option key={option} value={option}>
                          {formatTipoCuenta(option)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="estadoRelacion">Estado de relación</Label>
                    <select
                      id="estadoRelacion"
                      {...form.register('estadoRelacion')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {estadoRelacionOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="potencial">Potencial de cuenta</Label>
                    <select
                      id="potencial"
                      {...form.register('potencial')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {potencialOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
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
                      {prioridadOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="responsable">Responsable</Label>
                    <select
                      id="responsable"
                      {...form.register('responsable')}
                      className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                    >
                      {assignableUsers.map((user) => (
                        <option key={user.id} value={user.fullName}>
                          {user.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : selectedCompanyProfile ? (
                <div className="rounded-xl border border-dashed bg-muted/30 p-3 text-xs text-muted-foreground lg:col-span-2">
                  <p className="font-medium text-foreground">Datos de empresa reutilizados</p>
                  <p className="mt-1">
                    {selectedCompanyProfile.industria} ·{' '}
                    {formatLocation(selectedCompanyProfile.provincia, selectedCompanyProfile.ciudad)} ·{' '}
                    {selectedCompanyProfile.etapaComercial} · {formatTipoCuenta(selectedCompanyProfile.tipoCuenta)} ·{' '}
                    {selectedCompanyProfile.estadoRelacion} · {selectedCompanyProfile.potencial} ·{' '}
                    Prioridad {selectedCompanyProfile.prioridad} · {selectedCompanyProfile.responsable}
                  </p>
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="origen">Origen</Label>
                <select
                  id="origen"
                  {...form.register('origen')}
                  className="border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm"
                >
                  {origenOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              {!isCreatingContact ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="ultimoContacto">Último contacto</Label>
                    <Input id="ultimoContacto" type="date" {...form.register('ultimoContacto')} />
                    <p className="text-xs text-muted-foreground">
                      Si modificás esta fecha, se registra una actividad en el historial.
                    </p>
                  </div>

                  <div className="space-y-2 lg:col-span-2">
                    <Label htmlFor="proximaAccion">Próxima acción</Label>
                    <Input id="proximaAccion" {...form.register('proximaAccion')} />
                    <p className="text-xs text-muted-foreground">
                      Si hay actividades cargadas, el CRM muestra la próxima acción tomada de la
                      última actividad con seguimiento.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="fechaProximaAccion">Fecha próxima acción</Label>
                    <Input
                      id="fechaProximaAccion"
                      type="date"
                      {...form.register('fechaProximaAccion')}
                    />
                    <p className="text-xs text-muted-foreground">
                      Este dato queda como fallback manual si todavía no hay actividad de
                      seguimiento.
                    </p>
                  </div>
                </>
              ) : null}

              <div className="space-y-2 lg:col-span-4">
                <Label htmlFor="notas">Notas</Label>
                <Textarea id="notas" rows={5} {...form.register('notas')} />
              </div>
            </div>

            {showCompanyFields ? (
              <div className="rounded-2xl border border-dashed p-4">
                <div className="flex items-start gap-3">
                  <input
                    id="syncCompanyData"
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border"
                    checked={syncCompanyData}
                    onChange={(event) => setSyncCompanyData(event.target.checked)}
                  />
                  <div>
                    <Label htmlFor="syncCompanyData" className="text-sm font-medium">
                      Aplicar datos de empresa a todos los contactos
                    </Label>
                  </div>
                </div>
              </div>
            ) : null}

            {visiblePreviewWarnings.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <div className="mb-2 flex items-center gap-2 font-medium">
                  <AlertTriangle className="h-4 w-4" />
                  Chequeos operativos
                </div>
                <ul className="list-disc pl-5">
                  {visiblePreviewWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}
          </div>

          <DialogFooter className="shrink-0 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting
                ? 'Guardando...'
                : contact
                  ? 'Guardar cambios'
                  : 'Crear contacto'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
