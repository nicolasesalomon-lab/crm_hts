import type {
  Actividad,
  CanalContacto,
  Contacto,
  LineaSolucionHTS,
  Oportunidad,
  Prioridad,
  TipoActividad,
  EtapaComercial,
  MetricasCRM,
  PotencialCuenta,
  TipoCuenta,
  EstadoRelacion,
} from '@/types/crm';
import {
  CANALES_CONTACTO,
  LINEAS_SOLUCION_HTS,
  resolveSegmentoIndustria,
} from '@/types/crm';
import { getApiUrl } from '@/lib/api-base';
import { formatDateInputValue } from '@/lib/date-utils';
import { formatLocationLabel } from '@/lib/location';

export interface ApiCompany {
  id: string;
  name: string;
  segment: string | null;
  province: string | null;
  city: string | null;
  leadStage: string | null;
  accountType: string | null;
  relationshipStatus: string | null;
  accountPotential: string | null;
  priority: string | null;
  ownerName: string | null;
  solutionLine: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}
interface ApiCompanyRelation { id: string; name: string; }
interface ApiContact {
  id: string; companyId: string; fullName: string; title: string | null; channel: string | null;
  email: string | null; phone: string | null; city: string | null; leadStage: string | null; priority: string;
  nextAction: string | null; nextActionDate: string | null; lastActivityDate: string | null; ownerName: string | null;
  potentialValue: string | number | null; probability: number | null; weightedAmount: string | number | null;
  notes: string | null; score: number | null; createdAt: string; updatedAt: string; company?: ApiCompanyRelation;
}
interface ApiOpportunity {
  id: string; companyId: string; contactId: string | null; title: string; stage: string; priority: string; probability: number;
  potentialValue: string | number; weightedAmount: string | number; nextAction: string | null; nextActionDate: string | null;
  lastActivityDate: string | null; notes: string | null; score: number; createdAt: string; updatedAt: string; currency?: string;
  lostAt?: string | null; lostReason?: string | null; lostNotes?: string | null;
  ownerUserId?: string | null; company?: ApiCompanyRelation; contact?: { id: string; fullName: string } | null;
  ownerUser?: { id: string; fullName: string; email: string } | null;
  branchId?: string | null;
  branch?: { id: string; key: string; name: string } | null;
  contacts?: Array<{
    contactId: string;
    roleId?: string | null;
    isPrimary: boolean;
    contact: { id: string; fullName: string; title?: string | null; email?: string | null };
    role?: { id: string; key: string; label: string } | null;
  }>;
  collaborators?: Array<{
    userId: string;
    user: { id: string; fullName: string; email: string };
  }>;
}
interface ApiActivity {
  id: string; companyId: string; contactId: string | null; opportunityId: string | null; parentActivityId?: string | null; type: string; subject: string;
  medium: string | null; reason: string | null; notes: string | null; happenedAt: string; nextAction: string | null; nextActionDate: string | null; createdAt: string; updatedAt: string;
  company?: ApiCompanyRelation; contact?: { id: string; fullName: string } | null;
  contacts?: Array<{
    contactId: string;
    isPrimary?: boolean;
    contact: { id: string; fullName: string };
  }>;
  opportunity?: {
    id: string;
    title: string;
    ownerUserId?: string | null;
    ownerUser?: { id: string; fullName: string; email: string } | null;
  } | null;
  project?: {
    id: string;
    title: string;
    status: string;
    ownerUserId?: string | null;
    ownerUser?: { id: string; fullName: string; email: string } | null;
  } | null;
}
interface ApiValidationIssues {
  fieldErrors?: Record<string, string[] | undefined>;
  formErrors?: string[];
}
interface ApiErrorPayload {
  message?: string;
  issues?: ApiValidationIssues;
}
export interface ApiDashboardMetricsResponse {
  metrics: MetricasCRM;
  topOpportunity: null | {
    id: string;
    title: string;
    companyName: string;
    stage: string;
    amount: number;
    weightedAmount: number;
    ownerName: string | null;
  };
}

const apiFieldLabels: Record<string, string> = {
  companyId: 'Empresa',
  companyIds: 'Empresas',
  companyName: 'Empresa',
  contactId: 'Contacto',
  contactIds: 'Contactos',
  contactLinks: 'Contactos asignados',
  fullName: 'Contacto',
  title: 'Título',
  stage: 'Etapa comercial',
  leadStage: 'Etapa comercial',
  priority: 'Prioridad',
  probability: 'Probabilidad',
  potentialValue: 'Valor potencial',
  currency: 'Moneda',
  nextAction: 'Próxima acción',
  nextActionDate: 'Fecha próxima acción',
  ownerName: 'Responsable',
  ownerUserId: 'Responsable',
  branchId: 'Sucursal',
  accountType: 'Tipo de cuenta',
  relationshipStatus: 'Estado de relación',
  accountPotential: 'Potencial de cuenta',
  collaboratorUserIds: 'Colaboradores',
  type: 'Tipo',
  medium: 'Medio/canal',
  reason: 'Motivo',
  subject: 'Resultado',
  notes: 'Notas',
  happenedAt: 'Fecha y hora',
  email: 'Email',
  phone: 'Teléfono',
  city: 'Ciudad',
  province: 'Provincia',
  score: 'Score',
  projectId: 'Proyecto',
  opportunityId: 'Oportunidad',
  parentActivityId: 'Actividad origen',
};

function parseNumber(value: string | number | null | undefined) { if (value == null || value === '') return 0; return typeof value === 'number' ? value : Number.parseFloat(value); }
function toDateOnly(value: string | null | undefined) { return value ? value.slice(0, 10) : null; }
function toTimeOnly(value: string | null | undefined) { return value ? value.slice(11, 16) : null; }
function resolveSolutionLine(solutionLine?: string | null): LineaSolucionHTS { return (LINEAS_SOLUCION_HTS.find((item) => item === solutionLine) ?? 'Servicio técnico'); }
function resolveChannel(channel?: string | null): CanalContacto { return CANALES_CONTACTO.find((item) => item === channel) ?? 'Email'; }
function resolveTipoCuenta(value?: string | null): TipoCuenta {
  return value === 'Cliente' || value === 'Excliente' || value === 'Prospecto' ? value : 'Prospecto';
}
function resolveEstadoRelacion(value?: string | null): EstadoRelacion {
  if (value === 'En prospección') return 'En desarrollo';
  return value === 'Activo' || value === 'Dormido' || value === 'En desarrollo' || value === 'Sin gestionar'
    ? value
    : 'Sin gestionar';
}
function resolvePotencialCuenta(value?: string | null, fallbackAmount = 0): PotencialCuenta {
  if (value === 'Alto' || value === 'Medio' || value === 'Bajo') return value;
  if (fallbackAmount >= 500000) return 'Alto';
  if (fallbackAmount >= 150000) return 'Medio';
  return 'Bajo';
}

function getFieldLabel(fieldName: string) {
  return apiFieldLabels[fieldName] ?? fieldName;
}

function translateValidationMessage(message: string) {
  const normalized = message.toLowerCase();
  const minimumMatch = message.match(/>=\s?(\d+)/);

  if (
    normalized.includes('required') ||
    normalized.includes('received undefined') ||
    normalized.includes('received null')
  ) {
    return 'requerido';
  }

  if (normalized.includes('invalid email')) {
    return 'email inválido';
  }

  if (normalized.includes('invalid option') || normalized.includes('invalid enum')) {
    return 'valor no válido para la lista';
  }

  if (normalized.includes('too small')) {
    if (normalized.includes('string') && minimumMatch) {
      return `mínimo ${minimumMatch[1]} caracteres`;
    }

    if (normalized.includes('number') && minimumMatch) {
      return `debe ser mayor o igual a ${minimumMatch[1]}`;
    }

    return 'valor demasiado bajo';
  }

  if (normalized.includes('too big')) {
    return 'valor demasiado alto';
  }

  if (normalized.includes('expected number') || normalized.includes('received nan')) {
    return 'ingresá un número válido';
  }

  if (normalized.includes('expected date') || normalized.includes('invalid date')) {
    return 'ingresá una fecha válida';
  }

  if (normalized.includes('invalid input')) {
    return 'valor no válido';
  }

  return message;
}

function formatValidationIssues(issues?: ApiValidationIssues) {
  if (!issues) {
    return '';
  }

  const details: string[] = [];

  for (const [fieldName, fieldMessages] of Object.entries(issues.fieldErrors ?? {})) {
    const messages = (fieldMessages ?? []).filter(Boolean);

    if (messages.length === 0) {
      continue;
    }

    details.push(
      `${getFieldLabel(fieldName)}: ${messages.map(translateValidationMessage).join(', ')}`
    );
  }

  for (const formMessage of issues.formErrors ?? []) {
    if (formMessage) {
      details.push(translateValidationMessage(formMessage));
    }
  }

  if (details.length === 0) {
    return '';
  }

  const visibleDetails = details.slice(0, 8).join('; ');
  const hiddenCount = details.length - 8;

  return hiddenCount > 0 ? `${visibleDetails}; y ${hiddenCount} error(es) más` : visibleDetails;
}

function formatApiError(payload: ApiErrorPayload | null) {
  const baseMessage = payload?.message || 'Error al sincronizar datos';
  const validationDetails = formatValidationIssues(payload?.issues);

  return validationDetails ? `${baseMessage}: ${validationDetails}` : baseMessage;
}

function mapStageToEtapa(stage?: string | null): EtapaComercial {
  switch (stage) {
    case 'NUEVO': return 'Sin contacto';
    case 'CONTACTADO': return 'Contacto establecido';
    case 'CALIFICADO': return 'Oportunidad detectada';
    case 'REUNION_AGENDADA':
    case 'REUNION_REALIZADA': return 'Contacto establecido';
    case 'PROPUESTA_ENVIADA': return 'Cotización enviada';
    case 'NEGOCIACION': return 'Negociación en curso';
    case 'GANADO':
    case 'PERDIDO':
      return 'Negociación en curso';
    default: return 'Sin contacto';
  }
}
export function mapEstadoToStage(estado: EtapaComercial | string) {
  switch (estado) {
    case 'Sin contacto':
    case 'Sin contactar': return 'NUEVO';
    case 'Contacto establecido':
    case 'Contacto inicial':
    case 'Reunión agendada':
    case 'Reunión realizada': return 'CONTACTADO';
    case 'Oportunidad detectada': return 'CALIFICADO';
    case 'Cotización enviada':
    case 'Propuesta enviada': return 'PROPUESTA_ENVIADA';
    case 'Negociación en curso':
    case 'Negociación': return 'NEGOCIACION';
    case 'Ganada':
    case 'Ganado':
    case 'Perdida':
    case 'Perdido':
      return 'NEGOCIACION';
    default: return 'NUEVO';
  }
}
function mapPriorityToPrioridad(priority?: string | null): Prioridad { switch (priority) { case 'ALTA': return 'A'; case 'BAJA': return 'C'; default: return 'B'; } }
export function mapPrioridadToPriority(prioridad: Prioridad) { switch (prioridad) { case 'A': return 'ALTA'; case 'C': return 'BAJA'; default: return 'MEDIA'; } }
function mapActivityTypeToTipo(type?: string | null): TipoActividad {
  switch (type) {
    case 'REUNION':
      return 'Reunión';
    case 'DEMO':
      return 'Validación técnica';
    case 'PROPUESTA':
      return 'Envío de documentación';
    case 'EMAIL':
      return 'Seguimiento';
    case 'WHATSAPP':
      return 'Coordinación logística';
    case 'OTRO':
      return 'Otro';
    case 'LLAMADA':
    default:
      return 'Contacto comercial';
  }
}
export function mapTipoToActivityType(tipo: TipoActividad) {
  switch (tipo) {
    case 'Seguimiento':
      return 'EMAIL';
    case 'Reunión':
      return 'REUNION';
    case 'Validación técnica':
      return 'DEMO';
    case 'Coordinación logística':
      return 'WHATSAPP';
    case 'Envío de documentación':
      return 'PROPUESTA';
    case 'Otro':
      return 'OTRO';
    case 'Contacto comercial':
    default:
      return 'LLAMADA';
  }
}

export async function apiRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);

  if (init?.body !== undefined && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(getApiUrl(path), { ...init, headers });
  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => null)) as (T & ApiErrorPayload) | null;
  if (!response.ok) throw new Error(formatApiError(payload));
  return payload as T;
}

export function mapApiContactToFrontend(contact: ApiContact, company?: ApiCompany): Contacto {
  const industria = resolveSegmentoIndustria(company?.segment);
  const solucion = resolveSolutionLine(company?.solutionLine);
  const etapa = mapStageToEtapa(company?.leadStage ?? contact.leadStage);
  const prioridad = mapPriorityToPrioridad(company?.priority ?? contact.priority);
  const ultimo = toDateOnly(contact.lastActivityDate);
  const legacyPotentialValue = parseNumber(contact.potentialValue);
  const potencial = resolvePotencialCuenta(company?.accountPotential, legacyPotentialValue);
  const tipoCuenta = resolveTipoCuenta(company?.accountType);
  const estadoRelacion = resolveEstadoRelacion(company?.relationshipStatus ?? (ultimo ? 'Activo' : 'Sin gestionar'));
  return {
    id: contact.id,
    fechaAlta: toDateOnly(contact.createdAt) ?? formatDateInputValue(),
    empresa: company?.name ?? contact.company?.name ?? 'Sin empresa',
    contacto: contact.fullName,
    cargo: contact.title ?? '',
    email: contact.email ?? '',
    telefono: contact.phone ?? '',
    industria,
    subindustria: '',
    provincia: formatLocationLabel(company?.province),
    zona: formatLocationLabel(company?.city ?? contact.city),
    tamaño: 'Mediana',
    tipoCuenta,
    estadoRelacion,
    origen: 'Base de datos',
    solucionPrioritaria: solucion,
    potencial,
    prioridad,
    canal: resolveChannel(contact.channel),
    ultimoContacto: ultimo,
    proximaAccion: contact.nextAction ?? '',
    fechaProximaAccion: toDateOnly(contact.nextActionDate),
    responsable: company?.ownerName ?? contact.ownerName ?? 'Sin asignar',
    etapaComercial: etapa,
    valorPotencial: parseNumber(contact.potentialValue),
    probabilidad: contact.probability ?? 0,
    montoPonderado: parseNumber(contact.weightedAmount),
    notas: contact.notes ?? '',
    score: contact.score ?? 0,
    ciudad: formatLocationLabel(company?.city ?? contact.city),
    segmento: industria,
    lineaSolucion: solucion,
    estado: etapa,
    diasSinContacto: 0,
    ultimaActividad: ultimo,
    esClienteHistorico: false,
  };
}

export function mapApiOpportunityToFrontend(opportunity: ApiOpportunity, contactsById: Map<string, Contacto>, companiesById: Map<string, ApiCompany>): Oportunidad {
  const linkedContactIds =
    opportunity.contacts?.map((item) => item.contactId) ??
    (opportunity.contactId ? [opportunity.contactId] : []);
  const primaryContactLink =
    opportunity.contacts?.find((item) => item.isPrimary) ?? opportunity.contacts?.[0] ?? null;
  const primaryContactId = primaryContactLink?.contactId ?? opportunity.contactId ?? linkedContactIds[0] ?? '';
  const linkedContact = primaryContactId ? contactsById.get(primaryContactId) : null;
  const linkedCompany = companiesById.get(opportunity.companyId);
  const etapa = mapStageToEtapa(opportunity.stage);
  return {
    id: opportunity.id,
    contactId: primaryContactId,
    contactIds: linkedContactIds,
    contactRoleIds: Object.fromEntries(
      (opportunity.contacts ?? []).map((item) => [item.contactId, item.roleId ?? item.role?.id ?? null])
    ),
    ownerUserId: opportunity.ownerUserId ?? opportunity.ownerUser?.id ?? null,
    collaboratorUserIds: opportunity.collaborators?.map((collaborator) => collaborator.userId) ?? [],
    branchId: opportunity.branchId ?? opportunity.branch?.id ?? null,
    branch: opportunity.branch ?? null,
    empresa: linkedCompany?.name ?? linkedContact?.empresa ?? opportunity.company?.name ?? 'Sin empresa',
    contacto:
      linkedContact?.contacto ??
      primaryContactLink?.contact.fullName ??
      opportunity.contact?.fullName ??
      'Sin contacto',
    titulo: opportunity.title,
    etapaComercial: etapa,
    prioridad: mapPriorityToPrioridad(opportunity.priority),
    proximaAccion: opportunity.nextAction ?? '',
    fechaProximaAccion: toDateOnly(opportunity.nextActionDate),
    ultimaActividad: toDateOnly(opportunity.lastActivityDate),
    responsable: opportunity.ownerUser?.fullName ?? linkedContact?.responsable ?? 'Sin asignar',
    valorPotencial: parseNumber(opportunity.potentialValue),
    currency: opportunity.currency === 'ARS' ? 'ARS' : 'USD',
    probabilidad: opportunity.probability,
    montoPonderado: parseNumber(opportunity.weightedAmount),
    score: opportunity.score ?? 0,
    notas: opportunity.notes ?? '',
    createdAt: toDateOnly(opportunity.createdAt) ?? formatDateInputValue(),
    estado: etapa,
    lostAt: toDateOnly(opportunity.lostAt),
    lostReason: opportunity.lostReason ?? null,
    lostNotes: opportunity.lostNotes ?? null,
  };
}

export function mapApiActivityToFrontend(activity: ApiActivity, contactsById: Map<string, Contacto>, companiesById: Map<string, ApiCompany>): Actividad {
  const linkedContactIds =
    activity.contacts?.map((item) => item.contactId) ??
    (activity.contactId ? [activity.contactId] : []);
  const primaryContactLink =
    activity.contacts?.find((item) => item.isPrimary) ?? activity.contacts?.[0] ?? null;
  const primaryContactId = activity.contactId ?? primaryContactLink?.contactId ?? linkedContactIds[0] ?? null;
  const linkedContact = primaryContactId ? contactsById.get(primaryContactId) : null;
  const linkedContactNames = linkedContactIds
    .map((contactId) =>
      contactsById.get(contactId)?.contacto ??
      activity.contacts?.find((item) => item.contactId === contactId)?.contact.fullName
    )
    .filter(Boolean);
  const linkedCompany = companiesById.get(activity.companyId);
  const responsibleName =
    activity.project?.ownerUser?.fullName ??
    activity.opportunity?.ownerUser?.fullName ??
    linkedContact?.responsable ??
    'Sin asignar';
  return {
    id: activity.id,
    contactId: primaryContactId,
    contactIds: linkedContactIds,
    opportunityId: activity.opportunityId ?? null,
    parentActivityId: activity.parentActivityId ?? null,
    fecha: toDateOnly(activity.happenedAt) ?? formatDateInputValue(),
    hora: toTimeOnly(activity.happenedAt),
    empresa: linkedCompany?.name ?? linkedContact?.empresa ?? activity.company?.name ?? 'Sin empresa',
    contacto: linkedContactNames.length > 0
      ? linkedContactNames.join(', ')
      : linkedContact?.contacto ?? activity.contact?.fullName ?? 'Sin contacto',
    tipo: mapActivityTypeToTipo(activity.type),
    medio: activity.medium ?? null,
    motivo: activity.reason ?? null,
    resultado: activity.subject,
    proximaAccion: activity.nextAction ?? '',
    fechaProxima: toDateOnly(activity.nextActionDate),
    responsable: responsibleName,
    notas: activity.notes ?? '',
  };
}

export type { ApiActivity, ApiContact, ApiOpportunity };
