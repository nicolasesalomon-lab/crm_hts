/* eslint-disable react-refresh/only-export-components */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { buildCompanies, buildMetricasData, buildPipelineData, normalizeContact, normalizeOpportunity } from '@/lib/crm-selectors';
import { normalizeBusinessRules, normalizeOpportunityRules } from '@/lib/crm-rules';
import { apiRequest, mapApiActivityToFrontend, mapApiContactToFrontend, mapApiOpportunityToFrontend, mapEstadoToStage, mapPrioridadToPriority, mapTipoToActivityType, type ApiActivity, type ApiCompany, type ApiContact, type ApiDashboardMetricsResponse, type ApiOpportunity } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import type { Actividad, Contacto, Empresa, MetricasCRM, Oportunidad, PipelineItem } from '@/types/crm';

interface CrmContextValue { contacts: Contacto[]; activities: Actividad[]; companies: Empresa[]; opportunities: Oportunidad[]; lostOpportunities: Oportunidad[]; pipeline: PipelineItem[]; metrics: MetricasCRM; isLoading: boolean; isMutating: boolean; error: string | null; reload: () => Promise<void>; upsertContact: (contact: Contacto, options?: { syncCompany?: boolean; previousCompanyName?: string | null }) => Promise<void>; deleteContact: (contactId: string) => Promise<void>; deleteCompany: (companyName: string) => Promise<void>; upsertActivity: (activity: Actividad) => Promise<void>; deleteActivity: (activityId: string) => Promise<void>; upsertOpportunity: (opportunity: Oportunidad) => Promise<void>; proposeOpportunityChange: (opportunity: Oportunidad) => Promise<void>; markOpportunityLost: (opportunityId: string, input: { reason: string; notes?: string | null }) => Promise<void>; reopenOpportunity: (opportunityId: string) => Promise<void>; deleteOpportunity: (opportunityId: string) => Promise<void>; }
const CrmContext = createContext<CrmContextValue | null>(null);
const EMPTY_METRICS = buildMetricasData([], [], []);
function buildCompanyMap(companies: ApiCompany[]) { return new Map(companies.map((company) => [company.id, company])); }
interface AssignableUser {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'USER' | 'BRANCH_MANAGER';
  departmentId?: string | null;
  department?: { id: string; key: string; name: string } | null;
  branchId?: string | null;
  branch?: { id: string; key: string; name: string } | null;
}

async function ensureCompany(token: string, companyCatalog: ApiCompany[], params: { companyName: string; segment?: string | null; province?: string | null; city?: string | null; leadStage?: string | null; accountType?: string | null; relationshipStatus?: string | null; accountPotential?: string | null; priority?: string | null; ownerName?: string | null; previousCompanyName?: string | null; syncCompany?: boolean; }) {
  const normalizedName = params.companyName.trim();
  const existingCompany = companyCatalog.find((company) => company.name === normalizedName) ?? (params.previousCompanyName ? companyCatalog.find((company) => company.name === params.previousCompanyName) : undefined) ?? null;
  const companyPayload = { name: normalizedName, segment: params.segment ?? null, province: params.province ?? null, city: params.city ?? null, leadStage: params.leadStage ?? null, accountType: params.accountType ?? null, relationshipStatus: params.relationshipStatus ?? null, accountPotential: params.accountPotential ?? null, priority: params.priority ?? null, ownerName: params.ownerName ?? null };
  if (!existingCompany) {
    const created = await apiRequest<{ company: ApiCompany }>('/api/companies', token, { method: 'POST', body: JSON.stringify(companyPayload) });
    return created.company;
  }
  if (params.syncCompany || existingCompany.name !== normalizedName) {
    const updated = await apiRequest<{ company: ApiCompany }>(`/api/companies/${existingCompany.id}`, token, { method: 'PATCH', body: JSON.stringify(companyPayload) });
    return updated.company;
  }
  return existingCompany;
}

function mapAccountPotentialToLegacyValue(potential: Contacto['potencial']) {
  if (potential === 'Alto') return 500000;
  if (potential === 'Medio') return 150000;
  return 0;
}

function buildContactoPayload(contact: Contacto, companyId: string) {
  return { companyId, fullName: contact.contacto, title: contact.cargo, email: contact.email, phone: contact.telefono, city: contact.ciudad, priority: mapPrioridadToPriority(contact.prioridad), nextAction: contact.proximaAccion, nextActionDate: contact.fechaProximaAccion, ownerName: contact.responsable, potentialValue: mapAccountPotentialToLegacyValue(contact.potencial), notes: contact.notas };
}
function shouldCreateContactActivity(contact: Contacto, existingContact?: Contacto | null) {
  if (!contact.ultimoContacto) {
    return false;
  }

  return !existingContact || contact.ultimoContacto !== existingContact.ultimoContacto;
}
function buildContactActivityPayload(contact: Contacto, companyId: string, contactId: string, isNewContact: boolean) {
  return {
    companyId,
    contactId,
    opportunityId: null,
    type: 'LLAMADA',
    medium: null,
    reason: isNewContact ? 'Primer contacto' : 'Seguimiento comercial',
    subject: isNewContact
      ? `Alta de contacto: ${contact.contacto}`
      : `Actualización de último contacto: ${contact.contacto}`,
    notes: contact.notas?.trim() || null,
    happenedAt: `${contact.ultimoContacto}T09:00:00.000Z`,
    nextAction: contact.proximaAccion || null,
    nextActionDate: contact.fechaProximaAccion || null,
  };
}
function buildOpportunityPayload(
  opportunity: Oportunidad,
  companyId: string,
  assignableUsers: AssignableUser[],
  options?: { includeActivitySnapshot?: boolean }
) {
  const owner =
    (opportunity.ownerUserId
      ? assignableUsers.find((user) => user.id === opportunity.ownerUserId)
      : null) ??
    assignableUsers.find((user) => user.fullName === opportunity.responsable) ??
    null;
  const contactIds = opportunity.contactIds?.length
    ? opportunity.contactIds
    : [opportunity.contactId].filter(Boolean);
  const payload = { companyId, contactId: opportunity.contactId || null, contactIds, contactLinks: contactIds.map((contactId) => ({ contactId, roleId: opportunity.contactRoleIds?.[contactId] ?? null, isPrimary: contactId === opportunity.contactId })), ownerUserId: owner?.id ?? null, collaboratorUserIds: opportunity.collaboratorUserIds ?? [], branchId: opportunity.branchId ?? null, title: opportunity.titulo, stage: mapEstadoToStage(opportunity.estado), priority: mapPrioridadToPriority(opportunity.prioridad), probability: opportunity.probabilidad, potentialValue: opportunity.valorPotencial, currency: opportunity.currency ?? 'USD', notes: opportunity.notas, score: opportunity.score };

  return options?.includeActivitySnapshot
    ? { ...payload, nextAction: opportunity.proximaAccion, nextActionDate: opportunity.fechaProximaAccion }
    : payload;
}
function buildActivityPayload(activity: Actividad, companyId: string) {
  const happenedAt = activity.hora
    ? `${activity.fecha}T${activity.hora}:00.000Z`
    : activity.fecha;
  const contactIds = activity.contactIds?.length
    ? activity.contactIds
    : [activity.contactId].filter(Boolean);

  return { companyId, contactId: activity.contactId, contactIds, opportunityId: activity.opportunityId, parentActivityId: activity.parentActivityId ?? null, type: mapTipoToActivityType(activity.tipo), medium: activity.medio ?? null, reason: activity.motivo ?? null, subject: activity.resultado, notes: activity.notas, happenedAt, nextAction: activity.proximaAccion, nextActionDate: activity.fechaProxima };
}

function getActivityTimestamp(activity: Actividad) {
  const timestamp = activity.hora
    ? Date.parse(`${activity.fecha}T${activity.hora}:00`)
    : Date.parse(`${activity.fecha}T00:00:00`);

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function getActivityContactIds(activity: Actividad) {
  return activity.contactIds?.length
    ? activity.contactIds
    : [activity.contactId].filter(Boolean);
}

function buildLatestActivityDateMap(activities: Actividad[], getKeys: (activity: Actividad) => Array<string | null>) {
  const latestByKey = new Map<string, { timestamp: number; date: string }>();

  for (const activity of activities) {
    const timestamp = getActivityTimestamp(activity);

    for (const key of getKeys(activity)) {
      if (!key) continue;
      const current = latestByKey.get(key);
      if (!current || timestamp > current.timestamp) {
        latestByKey.set(key, { timestamp, date: activity.fecha });
      }
    }
  }

  return latestByKey;
}

function buildLatestActivityActionMap(activities: Actividad[], getKeys: (activity: Actividad) => Array<string | null>) {
  const latestByKey = new Map<string, { timestamp: number; nextAction: string; nextActionDate: string | null }>();

  for (const activity of activities) {
    if (!activity.proximaAccion?.trim() && !activity.fechaProxima) continue;
    const timestamp = getActivityTimestamp(activity);

    for (const key of getKeys(activity)) {
      if (!key) continue;
      const current = latestByKey.get(key);
      if (!current || timestamp > current.timestamp) {
        latestByKey.set(key, {
          timestamp,
          nextAction: activity.proximaAccion,
          nextActionDate: activity.fechaProxima,
        });
      }
    }
  }

  return latestByKey;
}

function applyActivitySnapshotsToContacts(contacts: Contacto[], activities: Actividad[]) {
  const latestActivityDateByContact = buildLatestActivityDateMap(activities, getActivityContactIds);
  const latestActionByContact = buildLatestActivityActionMap(activities, getActivityContactIds);

  return contacts.map((contact) => {
    const latestActivityDate = latestActivityDateByContact.get(contact.id);
    const latestAction = latestActionByContact.get(contact.id);

    if (!latestActivityDate && !latestAction) {
      return contact;
    }

    return normalizeBusinessRules(normalizeContact({
      ...contact,
      ultimoContacto: latestActivityDate?.date ?? contact.ultimoContacto,
      ultimaActividad: latestActivityDate?.date ?? contact.ultimaActividad,
      proximaAccion: latestAction ? latestAction.nextAction : contact.proximaAccion,
      fechaProximaAccion: latestAction ? latestAction.nextActionDate : contact.fechaProximaAccion,
    }));
  });
}

function applyActivitySnapshotsToOpportunities(opportunities: Oportunidad[], activities: Actividad[]) {
  const latestActivityDateByOpportunity = buildLatestActivityDateMap(activities, (activity) => [activity.opportunityId]);
  const latestActionByOpportunity = buildLatestActivityActionMap(activities, (activity) => [activity.opportunityId]);

  return opportunities.map((opportunity) => {
    const latestActivityDate = latestActivityDateByOpportunity.get(opportunity.id);
    const latestAction = latestActionByOpportunity.get(opportunity.id);

    if (!latestActivityDate && !latestAction) {
      return opportunity;
    }

    return normalizeOpportunityRules(normalizeOpportunity({
      ...opportunity,
      ultimaActividad: latestActivityDate?.date ?? opportunity.ultimaActividad,
      proximaAccion: latestAction ? latestAction.nextAction : opportunity.proximaAccion,
      fechaProximaAccion: latestAction ? latestAction.nextActionDate : opportunity.fechaProximaAccion,
    }));
  });
}

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const { token, isAuthenticated } = useAuth();
  const [contacts, setContacts] = useState<Contacto[]>([]);
  const [activities, setActivities] = useState<Actividad[]>([]);
  const [opportunities, setOpportunities] = useState<Oportunidad[]>([]);
  const [lostOpportunities, setLostOpportunities] = useState<Oportunidad[]>([]);
  const [metrics, setMetrics] = useState<MetricasCRM>(EMPTY_METRICS);
  const [companyCatalog, setCompanyCatalog] = useState<ApiCompany[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    if (!token) { setContacts([]); setActivities([]); setOpportunities([]); setLostOpportunities([]); setMetrics(EMPTY_METRICS); setCompanyCatalog([]); setAssignableUsers([]); setError(null); return; }
    setIsLoading(true); setError(null);
    try {
      const [companyResponse, contactResponse, opportunityResponse, lostOpportunityResponse, activityResponse, userResponse, metricResponse] = await Promise.all([
        apiRequest<{ companies: ApiCompany[] }>('/api/companies', token),
        apiRequest<{ contacts: ApiContact[] }>('/api/contacts', token),
        apiRequest<{ opportunities: ApiOpportunity[] }>('/api/opportunities', token),
        apiRequest<{ opportunities: ApiOpportunity[] }>('/api/opportunities?outcome=lost', token),
        apiRequest<{ activities: ApiActivity[] }>('/api/activities', token),
        apiRequest<{ users: AssignableUser[] }>('/api/users/assignable', token),
        apiRequest<ApiDashboardMetricsResponse>('/api/dashboard/metrics', token),
      ]);
      const companies = companyResponse.companies;
      const companiesById = buildCompanyMap(companies);
      const apiContacts = contactResponse.contacts.map((contact) => normalizeBusinessRules(normalizeContact(mapApiContactToFrontend(contact, companiesById.get(contact.companyId)))));
      const apiContactsById = new Map(apiContacts.map((contact) => [contact.id, contact]));
      const nextActivities = activityResponse.activities.map((activity) => mapApiActivityToFrontend(activity, apiContactsById, companiesById));
      const nextContacts = applyActivitySnapshotsToContacts(apiContacts, nextActivities);
      const contactsById = new Map(nextContacts.map((contact) => [contact.id, contact]));
      const apiOpportunities = opportunityResponse.opportunities.filter((opportunity) => !opportunity.lostAt).map((opportunity) => normalizeOpportunityRules(normalizeOpportunity(mapApiOpportunityToFrontend(opportunity, contactsById, companiesById))));
      const nextOpportunities = applyActivitySnapshotsToOpportunities(apiOpportunities, nextActivities);
      const nextLostOpportunities = lostOpportunityResponse.opportunities.filter((opportunity) => Boolean(opportunity.lostAt)).map((opportunity) => normalizeOpportunityRules(normalizeOpportunity(mapApiOpportunityToFrontend(opportunity, contactsById, companiesById))));
      setCompanyCatalog(companies); setAssignableUsers(userResponse.users); setContacts(nextContacts); setOpportunities(nextOpportunities); setLostOpportunities(nextLostOpportunities); setMetrics(metricResponse.metrics); setActivities(nextActivities);
    } catch (refreshError) {
      const message = refreshError instanceof Error ? refreshError.message : 'No se pudo sincronizar el CRM';
      setError(message);
    } finally { setIsLoading(false); }
  }, [token]);

  const runMutation = useCallback(async (task: () => Promise<void>, successMessage?: string) => {
    setIsMutating(true); setError(null);
    try { await task(); if (successMessage) toast.success(successMessage); }
    catch (mutationError) { const message = mutationError instanceof Error ? mutationError.message : 'No se pudo guardar el cambio'; setError(message); toast.error(message); throw mutationError; }
    finally { setIsMutating(false); }
  }, []);

  useEffect(() => { if (!isAuthenticated || !token) { setContacts([]); setActivities([]); setOpportunities([]); setLostOpportunities([]); setMetrics(EMPTY_METRICS); setCompanyCatalog([]); setAssignableUsers([]); return; } void refreshData(); }, [isAuthenticated, refreshData, token]);

  const pipeline = useMemo(() => buildPipelineData(opportunities), [opportunities]);
  const companies = useMemo(() => buildCompanies(contacts, activities, opportunities), [activities, contacts, opportunities]);

  const value = useMemo<CrmContextValue>(() => ({
    contacts, activities, companies, opportunities, lostOpportunities, pipeline, metrics, isLoading, isMutating, error, reload: refreshData,
    upsertContact: async (contact, options) => {
      if (!token) return;
      await runMutation(async () => {
        const normalizedContact = normalizeBusinessRules(normalizeContact(contact));
        const company = await ensureCompany(token, companyCatalog, { companyName: normalizedContact.empresa, segment: normalizedContact.segmento, province: normalizedContact.provincia, city: normalizedContact.ciudad, leadStage: mapEstadoToStage(normalizedContact.etapaComercial), accountType: normalizedContact.tipoCuenta, relationshipStatus: normalizedContact.estadoRelacion, accountPotential: normalizedContact.potencial, priority: mapPrioridadToPriority(normalizedContact.prioridad), ownerName: normalizedContact.responsable, previousCompanyName: options?.previousCompanyName ?? null, syncCompany: options?.syncCompany ?? false });
        const payload = buildContactoPayload(normalizedContact, company.id);
        const existing = contacts.find((item) => item.id === normalizedContact.id);
        const shouldCreateActivity = shouldCreateContactActivity(normalizedContact, existing);
        const savedContact = existing
          ? await apiRequest<{ contact: ApiContact }>(`/api/contacts/${normalizedContact.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) })
          : await apiRequest<{ contact: ApiContact }>('/api/contacts', token, { method: 'POST', body: JSON.stringify(payload) });
        if (shouldCreateActivity) {
          await apiRequest('/api/activities', token, {
            method: 'POST',
            body: JSON.stringify(buildContactActivityPayload(
              normalizedContact,
              company.id,
              savedContact.contact.id,
              !existing
            )),
          });
        }
        await refreshData();
      }, contacts.some((item) => item.id === contact.id) ? 'Contacto actualizado' : 'Contacto creado');
    },
    deleteContact: async (contactId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/contacts/${contactId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Contacto eliminado'); },
    deleteCompany: async (companyName) => {
      if (!token) return;
      await runMutation(async () => {
        const company = companyCatalog.find((item) => item.name === companyName);
        if (!company) {
          throw new Error('Empresa no encontrada');
        }
        await apiRequest(`/api/companies/${company.id}`, token, { method: 'DELETE' });
        await refreshData();
      }, 'Empresa eliminada');
    },
    upsertActivity: async (activity) => { if (!token) return; await runMutation(async () => { const company = companyCatalog.find((item) => item.name === activity.empresa) ?? (await ensureCompany(token, companyCatalog, { companyName: activity.empresa })); const payload = buildActivityPayload(activity, company.id); const existing = activities.find((item) => item.id === activity.id); if (existing) await apiRequest(`/api/activities/${activity.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) }); else await apiRequest('/api/activities', token, { method: 'POST', body: JSON.stringify(payload) }); await refreshData(); }, activities.some((item) => item.id === activity.id) ? 'Actividad actualizada' : 'Actividad creada'); },
    deleteActivity: async (activityId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/activities/${activityId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Actividad eliminada'); },
    upsertOpportunity: async (opportunity) => {
      if (!token) return;
      await runMutation(async () => {
        const normalizedOpportunity = normalizeOpportunityRules(normalizeOpportunity(opportunity));
        const linkedContact = contacts.find((item) => item.id === normalizedOpportunity.contactId) ?? null;
        const company = await ensureCompany(token, companyCatalog, { companyName: linkedContact?.empresa ?? normalizedOpportunity.empresa, segment: linkedContact?.segmento ?? null, province: linkedContact?.provincia ?? null, city: linkedContact?.ciudad ?? null, leadStage: linkedContact ? mapEstadoToStage(linkedContact.etapaComercial) : null });
        const existing = opportunities.find((item) => item.id === normalizedOpportunity.id);
        const payload = buildOpportunityPayload(normalizedOpportunity, company.id, assignableUsers, { includeActivitySnapshot: !existing });
        if (existing) await apiRequest(`/api/opportunities/${normalizedOpportunity.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) });
        else await apiRequest('/api/opportunities', token, { method: 'POST', body: JSON.stringify(payload) });
        await refreshData();
      }, opportunities.some((item) => item.id === opportunity.id) ? 'Oportunidad actualizada' : 'Oportunidad creada');
    },
    proposeOpportunityChange: async (opportunity) => {
      if (!token) return;
      await runMutation(async () => {
        const normalizedOpportunity = normalizeOpportunityRules(normalizeOpportunity(opportunity));
        const linkedContact = contacts.find((item) => item.id === normalizedOpportunity.contactId) ?? null;
        const company = await ensureCompany(token, companyCatalog, { companyName: linkedContact?.empresa ?? normalizedOpportunity.empresa, segment: linkedContact?.segmento ?? null, province: linkedContact?.provincia ?? null, city: linkedContact?.ciudad ?? null, leadStage: linkedContact ? mapEstadoToStage(linkedContact.etapaComercial) : null });
        const payload = buildOpportunityPayload(normalizedOpportunity, company.id, assignableUsers, { includeActivitySnapshot: false });
        await apiRequest(`/api/opportunities/${normalizedOpportunity.id}/change-proposals`, token, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await refreshData();
      }, 'Propuesta de cambio enviada');
    },
    markOpportunityLost: async (opportunityId, input) => {
      if (!token) return;
      await runMutation(async () => {
        await apiRequest(`/api/opportunities/${opportunityId}/lost`, token, {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshData();
      }, 'Oportunidad marcada como perdida');
    },
    reopenOpportunity: async (opportunityId) => {
      if (!token) return;
      await runMutation(async () => {
        await apiRequest(`/api/opportunities/${opportunityId}/reopen`, token, { method: 'POST' });
        await refreshData();
      }, 'Oportunidad reabierta');
    },
    deleteOpportunity: async (opportunityId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/opportunities/${opportunityId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Oportunidad eliminada'); },
  }), [activities, assignableUsers, companies, companyCatalog, contacts, error, isLoading, isMutating, lostOpportunities, metrics, opportunities, pipeline, refreshData, runMutation, token]);

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm() { const context = useContext(CrmContext); if (!context) throw new Error('useCrm debe usarse dentro de CrmProvider'); return context; }
