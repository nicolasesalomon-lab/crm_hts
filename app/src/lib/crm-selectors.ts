import { ETAPAS_CIERRE } from '@/types/crm';
import type { Actividad, Contacto, Empresa, MetricasCRM, Oportunidad, PipelineItem } from '@/types/crm';
import { dateOnlyTimestamp } from '@/lib/date-utils';

const DAY_IN_MS = 1000 * 60 * 60 * 24;
const CLOSED_OPPORTUNITY_STAGES = new Set<string>(ETAPAS_CIERRE);
function parseDate(value: string | null) { return value ? new Date(`${value}T00:00:00`) : null; }
function getDaysUntil(date: string | null, now = new Date()) { const parsedDate = parseDate(date); if (!parsedDate) return 0; return Math.ceil((parsedDate.getTime() - now.getTime()) / DAY_IN_MS); }
function getDaysSince(date: string | null, now = new Date()) { const parsedDate = parseDate(date); if (!parsedDate) return 0; return Math.max(0, Math.ceil((now.getTime() - parsedDate.getTime()) / DAY_IN_MS)); }

export function normalizeContact(contact: Contacto, now = new Date()): Contacto {
  const ultimo = contact.ultimoContacto || contact.ultimaActividad || contact.fechaAlta;
  return {
    ...contact,
    fechaProximaAccion: contact.fechaProximaAccion || null,
    ultimoContacto: contact.ultimoContacto || contact.ultimaActividad || null,
    ultimaActividad: contact.ultimaActividad || contact.ultimoContacto || null,
    montoPonderado: Math.round(contact.valorPotencial * (contact.probabilidad / 100)),
    diasSinContacto: getDaysSince(ultimo, now),
    provincia: contact.provincia ?? '',
    segmento: contact.industria,
    ciudad: contact.zona,
    lineaSolucion: contact.solucionPrioritaria,
    estado: contact.etapaComercial,
  };
}

export function normalizeOpportunity(opportunity: Oportunidad): Oportunidad {
  return {
    ...opportunity,
    fechaProximaAccion: opportunity.fechaProximaAccion || null,
    ultimaActividad: opportunity.ultimaActividad || null,
    montoPonderado: Math.round(opportunity.valorPotencial * (opportunity.probabilidad / 100)),
    estado: opportunity.etapaComercial,
  };
}

export function buildPipelineData(
  opportunities: Oportunidad[],
  now = new Date(),
  options: { includeClosed?: boolean } = {}
): PipelineItem[] {
  return opportunities
    .filter((o) => options.includeClosed || !CLOSED_OPPORTUNITY_STAGES.has(o.etapaComercial))
    .map((o) => ({
      id: o.id,
      contactId: o.contactId,
      empresa: o.empresa,
      contacto: o.contacto,
      titulo: o.titulo,
      etapaComercial: o.etapaComercial,
      proximaAccion: o.proximaAccion,
      valorPotencial: o.valorPotencial,
      probabilidad: o.probabilidad,
      montoPonderado: Math.round(o.valorPotencial * (o.probabilidad / 100)),
      fechaProximaAccion: o.fechaProximaAccion,
      diasParaProximaAccion: getDaysUntil(o.fechaProximaAccion, now),
      prioridad: o.prioridad,
      ultimaActividad: o.ultimaActividad,
      responsable: o.responsable,
      score: o.score,
      estado: o.etapaComercial,
    }));
}

export function buildMetricasData(contacts: Contacto[], opportunities: Oportunidad[], pipeline: PipelineItem[]): MetricasCRM {
  const leadsTotales = contacts.length;
  const oportunidadesAbiertas = opportunities.filter((o) => !CLOSED_OPPORTUNITY_STAGES.has(o.etapaComercial)).length;
  const leadsConOportunidad = new Set(opportunities.map((o) => o.contactId)).size;
  const leadsSinOportunidad = Math.max(0, leadsTotales - leadsConOportunidad);
  const leadsActivos = new Set(opportunities.filter((o) => !CLOSED_OPPORTUNITY_STAGES.has(o.etapaComercial)).map((o) => o.contactId)).size;
  const oportunidadesGanadas = 0;
  const oportunidadesPerdidas = opportunities.filter((o) => Boolean(o.lostAt)).length;
  const oportunidadesCerradas = oportunidadesGanadas + oportunidadesPerdidas;
  const tasaCierre = oportunidadesCerradas > 0 ? Math.round((oportunidadesGanadas / oportunidadesCerradas) * 100) : 0;
  const valorPipeline = pipeline.reduce((sum, item) => sum + item.valorPotencial, 0);
  const montoPonderado = pipeline.reduce((sum, item) => sum + item.montoPonderado, 0);
  const vencidas = pipeline.filter((item) => item.diasParaProximaAccion < 0).length;
  const industriasCount = contacts.reduce<Record<string, number>>((acc, c) => { acc[c.industria] = (acc[c.industria] || 0) + 1; return acc; }, {});
  const topSegmento = Object.entries(industriasCount).sort((a,b)=> b[1]-a[1])[0]?.[0] || '-';
  const scoresActivos = pipeline.map((item) => item.score);
  const scorePromedio = scoresActivos.length ? Math.round(scoresActivos.reduce((a,b)=>a+b,0)/scoresActivos.length) : 0;
  const scoreMaximo = scoresActivos.length ? Math.max(...scoresActivos) : 0;
  const topOportunidad = [...pipeline].sort((a,b)=> b.montoPonderado-a.montoPonderado)[0]?.empresa || '-';
  return { leadsTotales, leadsActivos, leadsConOportunidad, leadsSinOportunidad, oportunidadesPipeline: pipeline.length, oportunidadesAbiertas, oportunidadesGanadas, oportunidadesPerdidas, tasaCierre, valorPipeline, montoPonderado, vencidas, topSegmento, scorePromedio, scoreMaximo, topOportunidad };
}

export function buildSegmentDistribution(contacts: Contacto[]) {
  const count = contacts.reduce<Record<string, number>>((acc, c) => { acc[c.industria] = (acc[c.industria] || 0) + 1; return acc; }, {});
  return Object.entries(count).map(([name, value]) => ({ name, value }));
}

export function buildCompanies(contacts: Contacto[], activities: Actividad[], opportunities: Oportunidad[]): Empresa[] {
  const contactIdsByCompany = contacts.reduce<Map<string, Set<string>>>((acc, c) => { const current = acc.get(c.empresa) ?? new Set<string>(); current.add(c.id); acc.set(c.empresa, current); return acc; }, new Map());
  const companies = contacts.reduce<Map<string, Contacto[]>>((acc, c) => { const current = acc.get(c.empresa) ?? []; current.push(c); acc.set(c.empresa, current); return acc; }, new Map());
  return Array.from(companies.entries()).map(([empresa, companyContacts]) => {
    const primary = companyContacts[0];
    const ids = contactIdsByCompany.get(empresa) ?? new Set<string>();
    const companyActivities = activities.filter((a) => a.empresa === empresa || (a.contactId && ids.has(a.contactId)) || a.contactIds?.some((contactId) => ids.has(contactId)));
    const companyOpportunities = opportunities.filter((o) => ids.has(o.contactId) || o.empresa === empresa);
    const nextTouchpoint = [...companyContacts].filter((c) => c.fechaProximaAccion).sort((l,r)=> dateOnlyTimestamp(l.fechaProximaAccion)-dateOnlyTimestamp(r.fechaProximaAccion))[0];
    return {
      empresa,
      industria: primary.industria,
      zona: primary.zona,
      solucionPrioritaria: primary.solucionPrioritaria,
      responsable: primary.responsable,
      tipoCuenta: primary.tipoCuenta,
      estadoRelacion: primary.estadoRelacion,
      potencial: primary.potencial,
      prioridad: primary.prioridad,
      primaryContactId: primary.id,
      contactIds: companyContacts.map((c) => c.id),
      contactCount: companyContacts.length,
      activityCount: companyActivities.length,
      totalPipeline: companyOpportunities.reduce((sum, o) => sum + o.valorPotencial, 0),
      averageScore: Math.round((companyOpportunities.length ? companyOpportunities.reduce((sum,o)=>sum+o.score,0)/companyOpportunities.length : 0)),
      nextAction: nextTouchpoint?.proximaAccion ?? null,
      nextActionDate: nextTouchpoint?.fechaProximaAccion ?? null,
      segmento: primary.industria,
      provincia: primary.provincia,
      ciudad: primary.zona,
      lineaSolucion: primary.solucionPrioritaria,
      etapaComercial: primary.etapaComercial,
    };
  }).sort((a,b)=> a.empresa.localeCompare(b.empresa));
}
