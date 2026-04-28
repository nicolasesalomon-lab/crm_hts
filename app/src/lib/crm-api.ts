import type {
  Actividad,
  CanalContacto,
  Contacto,
  LineaSolucionHTS,
  Oportunidad,
  Prioridad,
  TipoActividad,
  EtapaComercial,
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

export interface ApiCompany {
  id: string;
  name: string;
  segment: string | null;
  city: string | null;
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
  lastActivityDate: string | null; notes: string | null; score: number; createdAt: string; updatedAt: string;
  company?: ApiCompanyRelation; contact?: { id: string; fullName: string } | null;
}
interface ApiActivity {
  id: string; companyId: string; contactId: string | null; opportunityId: string | null; type: string; subject: string;
  notes: string | null; happenedAt: string; nextAction: string | null; nextActionDate: string | null; createdAt: string; updatedAt: string;
  company?: ApiCompanyRelation; contact?: { id: string; fullName: string } | null; opportunity?: { id: string; title: string } | null;
}

function parseNumber(value: string | number | null | undefined) { if (value == null || value === '') return 0; return typeof value === 'number' ? value : Number.parseFloat(value); }
function toDateOnly(value: string | null | undefined) { return value ? value.slice(0, 10) : null; }
function resolveSolutionLine(solutionLine?: string | null): LineaSolucionHTS { return (LINEAS_SOLUCION_HTS.find((item) => item === solutionLine) ?? 'Servicio técnico'); }
function resolveChannel(channel?: string | null): CanalContacto { return CANALES_CONTACTO.find((item) => item === channel) ?? 'Email'; }

function mapStageToEtapa(stage?: string | null): EtapaComercial {
  switch (stage) {
    case 'NUEVO': return 'Sin contactar';
    case 'CONTACTADO': return 'Contacto inicial';
    case 'CALIFICADO': return 'Oportunidad detectada';
    case 'REUNION_AGENDADA': return 'Reunión agendada';
    case 'REUNION_REALIZADA': return 'Reunión realizada';
    case 'PROPUESTA_ENVIADA': return 'Propuesta enviada';
    case 'NEGOCIACION': return 'Negociación';
    case 'GANADO': return 'Ganado';
    case 'PERDIDO': return 'Perdido';
    default: return 'Sin contactar';
  }
}
export function mapEstadoToStage(estado: EtapaComercial) {
  switch (estado) {
    case 'Sin contactar': return 'NUEVO';
    case 'Contacto inicial': return 'CONTACTADO';
    case 'Reunión agendada': return 'REUNION_AGENDADA';
    case 'Reunión realizada': return 'REUNION_REALIZADA';
    case 'Oportunidad detectada': return 'CALIFICADO';
    case 'Propuesta enviada': return 'PROPUESTA_ENVIADA';
    case 'Negociación': return 'NEGOCIACION';
    case 'Ganado': return 'GANADO';
    case 'Perdido': return 'PERDIDO';
  }
}
function mapPriorityToPrioridad(priority?: string | null): Prioridad { switch (priority) { case 'ALTA': return 'A'; case 'BAJA': return 'C'; default: return 'B'; } }
export function mapPrioridadToPriority(prioridad: Prioridad) { switch (prioridad) { case 'A': return 'ALTA'; case 'C': return 'BAJA'; default: return 'MEDIA'; } }
function mapActivityTypeToTipo(type?: string | null): TipoActividad { switch (type) { case 'LLAMADA': return 'Llamada'; case 'EMAIL': return 'Email'; case 'REUNION': return 'Reunión'; case 'WHATSAPP': return 'WhatsApp'; case 'DEMO': return 'Demo'; default: return 'Visita'; } }
export function mapTipoToActivityType(tipo: TipoActividad) { switch (tipo) { case 'Llamada': return 'LLAMADA'; case 'Email': return 'EMAIL'; case 'Reunión': return 'REUNION'; case 'WhatsApp': return 'WHATSAPP'; case 'Demo': return 'DEMO'; case 'Visita': return 'OTRO'; } }

export async function apiRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(getApiUrl(path), { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) } });
  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => null)) as T & { message?: string };
  if (!response.ok) throw new Error(payload?.message || 'Error al sincronizar datos');
  return payload;
}

export function mapApiContactToFrontend(contact: ApiContact, company?: ApiCompany): Contacto {
  const industria = resolveSegmentoIndustria(company?.segment);
  const solucion = resolveSolutionLine(company?.solutionLine);
  const etapa = mapStageToEtapa(contact.leadStage);
  const prioridad = mapPriorityToPrioridad(contact.priority);
  const ultimo = toDateOnly(contact.lastActivityDate);
  const potencial: PotencialCuenta = parseNumber(contact.potentialValue) >= 500000 ? 'Alto' : parseNumber(contact.potentialValue) >= 150000 ? 'Medio' : 'Bajo';
  const tipoCuenta: TipoCuenta = 'Prospecto';
  const estadoRelacion: EstadoRelacion = ultimo ? 'Activo' : 'Sin gestionar';
  return {
    id: contact.id,
    fechaAlta: toDateOnly(contact.createdAt) ?? new Date().toISOString().slice(0, 10),
    empresa: company?.name ?? contact.company?.name ?? 'Sin empresa',
    contacto: contact.fullName,
    cargo: contact.title ?? '',
    email: contact.email ?? '',
    telefono: contact.phone ?? '',
    industria,
    subindustria: '',
    zona: company?.city ?? contact.city ?? '',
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
    responsable: contact.ownerName ?? 'Sin asignar',
    etapaComercial: etapa,
    valorPotencial: parseNumber(contact.potentialValue),
    probabilidad: contact.probability ?? 0,
    montoPonderado: parseNumber(contact.weightedAmount),
    notas: contact.notes ?? '',
    score: contact.score ?? 0,
    ciudad: company?.city ?? contact.city ?? '',
    segmento: industria,
    lineaSolucion: solucion,
    estado: etapa,
    diasSinContacto: 0,
    ultimaActividad: ultimo,
    esClienteHistorico: false,
  };
}

export function mapApiOpportunityToFrontend(opportunity: ApiOpportunity, contactsById: Map<string, Contacto>, companiesById: Map<string, ApiCompany>): Oportunidad {
  const linkedContact = opportunity.contactId ? contactsById.get(opportunity.contactId) : null;
  const linkedCompany = companiesById.get(opportunity.companyId);
  const etapa = mapStageToEtapa(opportunity.stage);
  return {
    id: opportunity.id,
    contactId: opportunity.contactId ?? '',
    empresa: linkedCompany?.name ?? linkedContact?.empresa ?? opportunity.company?.name ?? 'Sin empresa',
    contacto: linkedContact?.contacto ?? opportunity.contact?.fullName ?? 'Sin contacto',
    titulo: opportunity.title,
    etapaComercial: etapa,
    prioridad: mapPriorityToPrioridad(opportunity.priority),
    proximaAccion: opportunity.nextAction ?? '',
    fechaProximaAccion: toDateOnly(opportunity.nextActionDate),
    ultimaActividad: toDateOnly(opportunity.lastActivityDate),
    responsable: linkedContact?.responsable ?? 'Sin asignar',
    valorPotencial: parseNumber(opportunity.potentialValue),
    probabilidad: opportunity.probability,
    montoPonderado: parseNumber(opportunity.weightedAmount),
    score: opportunity.score ?? 0,
    notas: opportunity.notes ?? '',
    createdAt: toDateOnly(opportunity.createdAt) ?? new Date().toISOString().slice(0, 10),
    estado: etapa,
  };
}

export function mapApiActivityToFrontend(activity: ApiActivity, contactsById: Map<string, Contacto>, companiesById: Map<string, ApiCompany>): Actividad {
  const linkedContact = activity.contactId ? contactsById.get(activity.contactId) : null;
  const linkedCompany = companiesById.get(activity.companyId);
  return {
    id: activity.id,
    contactId: activity.contactId ?? null,
    opportunityId: activity.opportunityId ?? null,
    fecha: toDateOnly(activity.happenedAt) ?? new Date().toISOString().slice(0, 10),
    empresa: linkedCompany?.name ?? linkedContact?.empresa ?? activity.company?.name ?? 'Sin empresa',
    contacto: linkedContact?.contacto ?? activity.contact?.fullName ?? 'Sin contacto',
    tipo: mapActivityTypeToTipo(activity.type),
    resultado: activity.subject,
    proximaAccion: activity.nextAction ?? '',
    fechaProxima: toDateOnly(activity.nextActionDate),
    responsable: linkedContact?.responsable ?? 'Sin asignar',
    notas: activity.notes ?? '',
  };
}

export type { ApiActivity, ApiContact, ApiOpportunity };
