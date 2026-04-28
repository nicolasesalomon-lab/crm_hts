import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ContactFormDialog } from '@/components/contacts/ContactFormDialog';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { estadoColors, prioridadColors } from '@/data/crmData';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import type { Oportunidad } from '@/types/crm';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Mail,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Trash2,
  TrendingUp,
  User,
} from 'lucide-react';

const activityColors = {
  Llamada: 'border-blue-200 bg-blue-50 text-blue-700',
  Email: 'border-purple-200 bg-purple-50 text-purple-700',
  Reunión: 'border-green-200 bg-green-50 text-green-700',
  WhatsApp: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Demo: 'border-orange-200 bg-orange-50 text-orange-700',
  Visita: 'border-indigo-200 bg-indigo-50 text-indigo-700',
} as const;

export function CompanyDetailView() {
  const { canMutate } = useAuth();
  const { companyName } = useParams();
  const {
    contacts,
    activities,
    companies,
    opportunities,
    upsertContact,
    upsertOpportunity,
    deleteOpportunity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCompanyContact, setEditingCompanyContact] = useState(false);
  const [opportunityDialogOpen, setOpportunityDialogOpen] = useState(false);
  const [editingOpportunity, setEditingOpportunity] = useState<Oportunidad | null>(null);

  const company = companyName ? decodeURIComponent(companyName) : '';
  const companyProfile = useMemo(
    () => companies.find((item) => item.empresa === company) ?? null,
    [companies, company]
  );
  const companyContacts = useMemo(
    () => contacts.filter((contact) => contact.empresa === company),
    [company, contacts]
  );

  const companyActivities = useMemo(
    () =>
      activities
        .filter(
          (activity) =>
            companyProfile?.contactIds.includes(activity.contactId ?? '') || activity.empresa === company
        )
        .sort((left, right) => new Date(right.fecha).getTime() - new Date(left.fecha).getTime()),
    [activities, company, companyProfile]
  );
  const companyOpportunities = useMemo(
    () =>
      opportunities
        .filter(
          (opportunity) =>
            companyProfile?.contactIds.includes(opportunity.contactId) || opportunity.empresa === company
        )
        .sort((left, right) => right.score - left.score),
    [company, companyProfile, opportunities]
  );

  if (!company || companyContacts.length === 0 || !companyProfile) {
    return <Navigate to="/contactos" replace />;
  }

  const mainContact = companyContacts[0];

  const openNewContact = () => {
    setEditingCompanyContact(false);
    setDialogOpen(true);
  };

  const openEditCompany = () => {
    setEditingCompanyContact(true);
    setDialogOpen(true);
  };

  const openNewOpportunity = () => {
    setEditingOpportunity(null);
    setOpportunityDialogOpen(true);
  };

  const openEditOpportunity = (opportunity: Oportunidad) => {
    setEditingOpportunity(opportunity);
    setOpportunityDialogOpen(true);
  };

  const handleDeleteOpportunity = (opportunity: Oportunidad) => {
    if (!canMutate) {
      return;
    }

    if (!window.confirm(`Eliminar la oportunidad ${opportunity.titulo}?`)) {
      return;
    }

    deleteOpportunity(opportunity.id);
  };

  return (
    <div className="space-y-6">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={reload}
      />
      <div className="rounded-3xl border bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-slate-200">
              <Building2 className="h-3.5 w-3.5" />
              Empresa
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{company}</h1>
              <p className="mt-1 text-sm text-slate-300">
                {companyProfile.segmento} · {companyProfile.ciudad} · {companyProfile.contactCount}{' '}
                contacto{companyProfile.contactCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
            <Button variant="secondary" asChild>
              <Link to="/contactos" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver a contactos
              </Link>
            </Button>
            {canMutate ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={openEditCompany}
              >
                <Pencil className="h-4 w-4" />
                Editar empresa
              </Button>
            ) : null}
            {canMutate ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={openNewContact}
              >
                <Plus className="h-4 w-4" />
                Nuevo contacto
              </Button>
            ) : null}
            <Button variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10" asChild>
              <Link to={`/actividades?q=${encodeURIComponent(company)}`}>
                Ver actividades
              </Link>
            </Button>
            {canMutate ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={openNewOpportunity}
              >
                <TrendingUp className="h-4 w-4" />
                Nueva oportunidad
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-300">Contactos</p>
            <p className="mt-2 text-2xl font-semibold">{companyProfile.contactCount}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Pipeline total</p>
            <p className="mt-2 text-2xl font-semibold">
              ${companyProfile.totalPipeline.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Score promedio</p>
            <p className="mt-2 text-2xl font-semibold">{companyProfile.averageScore}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Próximo paso</p>
            <p className="mt-2 text-sm font-medium">
              {companyProfile.nextAction ?? 'Sin próxima acción'}
            </p>
            <p className="mt-2 text-xs text-slate-300">
              {companyProfile.nextActionDate
                ? new Date(companyProfile.nextActionDate).toLocaleDateString('es-AR')
                : 'Sin fecha'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <CardHeader>
            <CardTitle>Contactos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {companyContacts.map((contact) => (
              <div key={contact.id} className="rounded-2xl border border-dashed p-4">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="space-y-3">
                    <div>
                      <Link
                        to={`/contactos/${contact.id}`}
                        className="inline-flex items-center gap-2 text-base font-semibold text-primary hover:underline"
                      >
                        <User className="h-4 w-4" />
                        {contact.contacto}
                      </Link>
                      <p className="text-sm text-muted-foreground">{contact.cargo}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline" className={estadoColors[contact.estado]}>
                        {contact.estado}
                      </Badge>
                      <Badge variant="outline" className={prioridadColors[contact.prioridad]}>
                        {contact.prioridad}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                      <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 text-primary hover:underline">
                        <Mail className="h-4 w-4" />
                        {contact.email}
                      </a>
                      <a href={`tel:${contact.telefono}`} className="inline-flex items-center gap-2 text-primary hover:underline">
                        <Phone className="h-4 w-4" />
                        {contact.telefono}
                      </a>
                    </div>
                  </div>

                  <div className="min-w-0 rounded-xl bg-muted/40 p-3 text-sm sm:min-w-[13rem]">
                    <p className="font-medium">Próxima acción</p>
                    <p className="mt-1">{contact.proximaAccion}</p>
                    <p className="mt-2 text-muted-foreground">
                      {contact.fechaProximaAccion
                        ? new Date(contact.fechaProximaAccion).toLocaleDateString('es-AR')
                        : 'Sin fecha'}
                    </p>
                    <p className="mt-3 inline-flex items-center gap-2 font-medium">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      ${contact.valorPotencial.toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Resumen</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="h-4 w-4" />
                {companyProfile.ciudad}
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Calendar className="h-4 w-4" />
                {companyProfile.activityCount} actividad
                {companyProfile.activityCount === 1 ? '' : 'es'} registradas
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <TrendingUp className="h-4 w-4" />
                Responsable comercial: {companyProfile.responsable}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>Oportunidades</CardTitle>
              {canMutate ? (
                <Button variant="outline" size="sm" className="gap-2" onClick={openNewOpportunity}>
                  <Plus className="h-4 w-4" />
                  Agregar
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {companyOpportunities.length > 0 ? (
                <div className="space-y-3">
                  {companyOpportunities.slice(0, 4).map((opportunity) => (
                    <div key={opportunity.id} className="rounded-xl border border-dashed p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Link
                            to={`/oportunidades/${opportunity.id}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {opportunity.titulo}
                          </Link>
                          <p className="text-sm text-muted-foreground">
                            {opportunity.contacto} · {opportunity.probabilidad}% · score {opportunity.score}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={estadoColors[opportunity.estado]}>
                            {opportunity.estado}
                          </Badge>
                          {canMutate ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => openEditOpportunity(opportunity)}>
                                  <Pencil className="h-4 w-4" />
                                  Editar
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-red-600"
                                  onClick={() => handleDeleteOpportunity(opportunity)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Eliminar
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Sin oportunidades.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Actividades</CardTitle>
            </CardHeader>
            <CardContent>
              {companyActivities.length > 0 ? (
                <div className="space-y-4">
                  {companyActivities.map((activity) => (
                    <div key={activity.id} className="rounded-xl border border-dashed p-4">
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="space-y-2">
                          <Badge variant="outline" className={activityColors[activity.tipo]}>
                            {activity.tipo}
                          </Badge>
                          <Link
                            to={`/actividades/${activity.id}`}
                            className="text-sm font-medium text-primary hover:underline"
                          >
                            {activity.resultado}
                          </Link>
                          <p className="text-sm text-muted-foreground">
                            {activity.contacto} · {activity.notas}
                          </p>
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {new Date(activity.fecha).toLocaleDateString('es-AR')}
                        </div>
                      </div>
                      <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
                        <ArrowRight className="h-4 w-4 text-primary" />
                        <span className="font-medium">{activity.proximaAccion}</span>
                        <span className="text-muted-foreground">
                          {activity.fechaProxima
                            ? `· ${new Date(activity.fechaProxima).toLocaleDateString('es-AR')}`
                            : '· sin fecha'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Sin actividades.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ContactFormDialog
        key={`${company}-${editingCompanyContact ? 'company' : 'contact'}-${dialogOpen ? 'open' : 'closed'}`}
        open={canMutate && dialogOpen}
        contact={editingCompanyContact ? mainContact : null}
        companies={companies}
        initialCompanyName={company}
        mode={editingCompanyContact ? 'company' : 'contact'}
        onOpenChange={setDialogOpen}
        onSave={upsertContact}
      />
      <OpportunityFormDialog
        open={canMutate && opportunityDialogOpen}
        opportunity={editingOpportunity}
        contacts={contacts}
        initialCompanyName={company}
        onOpenChange={setOpportunityDialogOpen}
        onSave={upsertOpportunity}
      />
    </div>
  );
}
