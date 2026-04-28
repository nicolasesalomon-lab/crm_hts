/* eslint-disable react-refresh/only-export-components */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { buildCompanies, buildMetricasData, buildPipelineData, normalizeContact, normalizeOpportunity } from '@/lib/crm-selectors';
import { normalizeBusinessRules, normalizeOpportunityRules } from '@/lib/crm-rules';
import { apiRequest, mapApiActivityToFrontend, mapApiContactToFrontend, mapApiOpportunityToFrontend, mapEstadoToStage, mapPrioridadToPriority, mapTipoToActivityType, type ApiActivity, type ApiCompany, type ApiContact, type ApiOpportunity } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import type { Actividad, Contacto, Empresa, MetricasCRM, Oportunidad, PipelineItem } from '@/types/crm';

interface CrmContextValue { contacts: Contacto[]; activities: Actividad[]; companies: Empresa[]; opportunities: Oportunidad[]; pipeline: PipelineItem[]; metrics: MetricasCRM; isLoading: boolean; isMutating: boolean; error: string | null; reload: () => Promise<void>; upsertContact: (contact: Contacto, options?: { syncCompany?: boolean; previousCompanyName?: string | null }) => Promise<void>; deleteContact: (contactId: string) => Promise<void>; upsertActivity: (activity: Actividad) => Promise<void>; deleteActivity: (activityId: string) => Promise<void>; upsertOpportunity: (opportunity: Oportunidad) => Promise<void>; deleteOpportunity: (opportunityId: string) => Promise<void>; }
const CrmContext = createContext<CrmContextValue | null>(null);
function buildCompanyMap(companies: ApiCompany[]) { return new Map(companies.map((company) => [company.id, company])); }

async function ensureCompany(token: string, companyCatalog: ApiCompany[], params: { companyName: string; segment?: string | null; city?: string | null; solutionLine?: string | null; previousCompanyName?: string | null; syncCompany?: boolean; }) {
  const normalizedName = params.companyName.trim();
  const existingCompany = companyCatalog.find((company) => company.name === normalizedName) ?? (params.previousCompanyName ? companyCatalog.find((company) => company.name === params.previousCompanyName) : undefined) ?? null;
  if (!existingCompany) {
    const created = await apiRequest<{ company: ApiCompany }>('/api/companies', token, { method: 'POST', body: JSON.stringify({ name: normalizedName, segment: params.segment ?? null, city: params.city ?? null, solutionLine: params.solutionLine ?? null }) });
    return created.company;
  }
  if (params.syncCompany || existingCompany.name !== normalizedName || existingCompany.segment !== (params.segment ?? null) || existingCompany.city !== (params.city ?? null) || existingCompany.solutionLine !== (params.solutionLine ?? null)) {
    const updated = await apiRequest<{ company: ApiCompany }>(`/api/companies/${existingCompany.id}`, token, { method: 'PATCH', body: JSON.stringify({ name: normalizedName, segment: params.segment ?? null, city: params.city ?? null, solutionLine: params.solutionLine ?? null }) });
    return updated.company;
  }
  return existingCompany;
}

function buildContactoPayload(contact: Contacto, companyId: string) {
  return { companyId, fullName: contact.contacto, title: contact.cargo, channel: contact.canal, email: contact.email, phone: contact.telefono, city: contact.ciudad, leadStage: mapEstadoToStage(contact.estado), priority: mapPrioridadToPriority(contact.prioridad), nextAction: contact.proximaAccion, nextActionDate: contact.fechaProximaAccion, ownerName: contact.responsable, potentialValue: contact.valorPotencial, probability: contact.probabilidad, notes: contact.notas, score: contact.score };
}
function buildOpportunityPayload(opportunity: Oportunidad, companyId: string) {
  return { companyId, contactId: opportunity.contactId || null, title: opportunity.titulo, stage: mapEstadoToStage(opportunity.estado), priority: mapPrioridadToPriority(opportunity.prioridad), probability: opportunity.probabilidad, potentialValue: opportunity.valorPotencial, nextAction: opportunity.proximaAccion, nextActionDate: opportunity.fechaProximaAccion, notes: opportunity.notas, score: opportunity.score };
}
function buildActivityPayload(activity: Actividad, companyId: string) {
  return { companyId, contactId: activity.contactId, opportunityId: activity.opportunityId, type: mapTipoToActivityType(activity.tipo), subject: activity.resultado, notes: activity.notas, happenedAt: activity.fecha, nextAction: activity.proximaAccion, nextActionDate: activity.fechaProxima };
}

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const { token, isAuthenticated } = useAuth();
  const [contacts, setContacts] = useState<Contacto[]>([]);
  const [activities, setActivities] = useState<Actividad[]>([]);
  const [opportunities, setOpportunities] = useState<Oportunidad[]>([]);
  const [companyCatalog, setCompanyCatalog] = useState<ApiCompany[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    if (!token) { setContacts([]); setActivities([]); setOpportunities([]); setCompanyCatalog([]); setError(null); return; }
    setIsLoading(true); setError(null);
    try {
      const [companyResponse, contactResponse, opportunityResponse, activityResponse] = await Promise.all([
        apiRequest<{ companies: ApiCompany[] }>('/api/companies', token),
        apiRequest<{ contacts: ApiContact[] }>('/api/contacts', token),
        apiRequest<{ opportunities: ApiOpportunity[] }>('/api/opportunities', token),
        apiRequest<{ activities: ApiActivity[] }>('/api/activities', token),
      ]);
      const companies = companyResponse.companies;
      const companiesById = buildCompanyMap(companies);
      const nextContacts = contactResponse.contacts.map((contact) => normalizeBusinessRules(normalizeContact(mapApiContactToFrontend(contact, companiesById.get(contact.companyId)))));
      const contactsById = new Map(nextContacts.map((contact) => [contact.id, contact]));
      const nextOpportunities = opportunityResponse.opportunities.map((opportunity) => normalizeOpportunityRules(normalizeOpportunity(mapApiOpportunityToFrontend(opportunity, contactsById, companiesById))));
      const nextActivities = activityResponse.activities.map((activity) => mapApiActivityToFrontend(activity, contactsById, companiesById));
      setCompanyCatalog(companies); setContacts(nextContacts); setOpportunities(nextOpportunities); setActivities(nextActivities);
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

  useEffect(() => { if (!isAuthenticated || !token) { setContacts([]); setActivities([]); setOpportunities([]); setCompanyCatalog([]); return; } void refreshData(); }, [isAuthenticated, refreshData, token]);

  const pipeline = useMemo(() => buildPipelineData(opportunities), [opportunities]);
  const metrics = useMemo(() => buildMetricasData(contacts, opportunities, pipeline), [contacts, opportunities, pipeline]);
  const companies = useMemo(() => buildCompanies(contacts, activities, opportunities), [activities, contacts, opportunities]);

  const value = useMemo<CrmContextValue>(() => ({
    contacts, activities, companies, opportunities, pipeline, metrics, isLoading, isMutating, error, reload: refreshData,
    upsertContact: async (contact, options) => {
      if (!token) return;
      await runMutation(async () => {
        const normalizedContact = normalizeBusinessRules(normalizeContact(contact));
        const company = await ensureCompany(token, companyCatalog, { companyName: normalizedContact.empresa, segment: normalizedContact.segmento, city: normalizedContact.ciudad, solutionLine: normalizedContact.lineaSolucion, previousCompanyName: options?.previousCompanyName ?? null, syncCompany: options?.syncCompany ?? false });
        const payload = buildContactoPayload(normalizedContact, company.id);
        const existing = contacts.find((item) => item.id === normalizedContact.id);
        if (existing) await apiRequest(`/api/contacts/${normalizedContact.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) });
        else await apiRequest('/api/contacts', token, { method: 'POST', body: JSON.stringify(payload) });
        await refreshData();
      }, contacts.some((item) => item.id === contact.id) ? 'Contacto actualizado' : 'Contacto creado');
    },
    deleteContact: async (contactId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/contacts/${contactId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Contacto eliminado'); },
    upsertActivity: async (activity) => { if (!token) return; await runMutation(async () => { const company = companyCatalog.find((item) => item.name === activity.empresa) ?? (await ensureCompany(token, companyCatalog, { companyName: activity.empresa })); const payload = buildActivityPayload(activity, company.id); const existing = activities.find((item) => item.id === activity.id); if (existing) await apiRequest(`/api/activities/${activity.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) }); else await apiRequest('/api/activities', token, { method: 'POST', body: JSON.stringify(payload) }); await refreshData(); }, activities.some((item) => item.id === activity.id) ? 'Actividad actualizada' : 'Actividad creada'); },
    deleteActivity: async (activityId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/activities/${activityId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Actividad eliminada'); },
    upsertOpportunity: async (opportunity) => {
      if (!token) return;
      await runMutation(async () => {
        const normalizedOpportunity = normalizeOpportunityRules(normalizeOpportunity(opportunity));
        const linkedContact = contacts.find((item) => item.id === normalizedOpportunity.contactId) ?? null;
        const company = await ensureCompany(token, companyCatalog, { companyName: linkedContact?.empresa ?? normalizedOpportunity.empresa, segment: linkedContact?.segmento ?? null, city: linkedContact?.ciudad ?? null, solutionLine: linkedContact?.lineaSolucion ?? null });
        const payload = buildOpportunityPayload(normalizedOpportunity, company.id);
        const existing = opportunities.find((item) => item.id === normalizedOpportunity.id);
        if (existing) await apiRequest(`/api/opportunities/${normalizedOpportunity.id}`, token, { method: 'PATCH', body: JSON.stringify(payload) });
        else await apiRequest('/api/opportunities', token, { method: 'POST', body: JSON.stringify(payload) });
        await refreshData();
      }, opportunities.some((item) => item.id === opportunity.id) ? 'Oportunidad actualizada' : 'Oportunidad creada');
    },
    deleteOpportunity: async (opportunityId) => { if (!token) return; await runMutation(async () => { await apiRequest(`/api/opportunities/${opportunityId}`, token, { method: 'DELETE' }); await refreshData(); }, 'Oportunidad eliminada'); },
  }), [activities, companies, companyCatalog, contacts, error, isLoading, isMutating, metrics, opportunities, pipeline, refreshData, runMutation, token]);

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm() { const context = useContext(CrmContext); if (!context) throw new Error('useCrm debe usarse dentro de CrmProvider'); return context; }
