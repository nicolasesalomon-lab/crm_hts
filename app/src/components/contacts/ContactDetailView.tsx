import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { ContactFormDialog } from '@/components/contacts/ContactFormDialog';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { estadoColors, prioridadColors } from '@/data/crmData';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import { dateOnlyTimestamp, formatDateOnly } from '@/lib/date-utils';
import { formatLocationParts } from '@/lib/location';
import type { Oportunidad } from '@/types/crm';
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
  User,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const activityColors = {
  'Contacto comercial': 'border-blue-200 bg-blue-50 text-blue-700',
  Seguimiento: 'border-slate-200 bg-slate-50 text-slate-700',
  Reunión: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  'Validación técnica': 'border-sky-200 bg-sky-50 text-sky-700',
  'Coordinación logística': 'border-cyan-200 bg-cyan-50 text-cyan-700',
  'Envío de documentación': 'border-blue-200 bg-blue-50 text-blue-800',
  Otro: 'border-zinc-200 bg-zinc-50 text-zinc-700',
} as const;

export function ContactDetailView() {
  const { canMutate } = useAuth();
  const { contactId } = useParams();
  const {
    contacts,
    activities,
    companies,
    opportunities,
    upsertContact,
    upsertActivity,
    upsertOpportunity,
    deleteOpportunity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const [opportunityDialogOpen, setOpportunityDialogOpen] = useState(false);
  const [editingOpportunity, setEditingOpportunity] = useState<Oportunidad | null>(null);

  const contact = contacts.find((item) => item.id === contactId);

  const contactActivities = useMemo(() => {
    if (!contact) {
      return [];
    }

    return activities
      .filter(
        (activity) =>
          activity.contactId === contact.id || activity.contactIds?.includes(contact.id)
      )
      .sort((left, right) => dateOnlyTimestamp(right.fecha) - dateOnlyTimestamp(left.fecha));
  }, [activities, contact]);
  const contactOpportunities = useMemo(
    () =>
      opportunities
        .filter((opportunity) => opportunity.contactId === contactId)
        .sort((left, right) => right.score - left.score),
    [contactId, opportunities]
  );

  if (!contact) {
    return <Navigate to="/contactos" replace />;
  }

  const lastActivity = contactActivities[0];

  const openNewOpportunityDialog = () => {
    setEditingOpportunity(null);
    setOpportunityDialogOpen(true);
  };

  const openEditOpportunityDialog = (opportunity: Oportunidad) => {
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
      <ViewToolbar
        icon={<Building2 className="h-5 w-5" />}
        title={contact.empresa}
        description={`${contact.contacto}${contact.cargo ? ` · ${contact.cargo}` : ''}`}
        summary={`${contactActivities.length} actividades · ${contactOpportunities.length} oportunidades`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/contactos" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver
              </Link>
            </Button>
            {canMutate ? (
              <Button variant="outline" className="gap-2" onClick={() => setActivityDialogOpen(true)}>
                <Calendar className="h-4 w-4" />
                Registrar actividad
              </Button>
            ) : null}
            {canMutate ? (
              <Button className="gap-2" onClick={() => setDialogOpen(true)}>
                <Pencil className="h-4 w-4" />
                Editar contacto
              </Button>
            ) : null}
            {canMutate ? (
              <Button variant="outline" className="gap-2" onClick={openNewOpportunityDialog}>
                <Plus className="h-4 w-4" />
                Nueva oportunidad
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border bg-muted/20 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Potencial cuenta
          </p>
          <p className="mt-2 text-2xl font-semibold">{contact.potencial}</p>
        </div>
        <div className="rounded-2xl border bg-muted/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Oportunidades
          </p>
          <p className="mt-2 text-2xl font-semibold">{contactOpportunities.length}</p>
        </div>
        <div className="rounded-2xl border bg-muted/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Actividades
          </p>
          <p className="mt-2 text-2xl font-semibold">{contactActivities.length}</p>
        </div>
        <div className="rounded-2xl border bg-muted/20 p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Días sin contacto
          </p>
          <p className="mt-2 text-2xl font-semibold">{contact.diasSinContacto}</p>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle>Resumen</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Contacto</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-medium">
                  <User className="h-4 w-4 text-muted-foreground" />
                  {contact.contacto}
                </p>
                <p className="text-sm text-muted-foreground">{contact.cargo || 'Sin cargo cargado'}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Datos de contacto</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                  {contact.email ? (
                    <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 text-primary hover:underline">
                      <Mail className="h-4 w-4" />
                      {contact.email}
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <Mail className="h-4 w-4" />
                      Sin email
                    </span>
                  )}
                  {contact.telefono ? (
                    <a href={`tel:${contact.telefono}`} className="inline-flex items-center gap-2 text-primary hover:underline">
                      <Phone className="h-4 w-4" />
                      {contact.telefono}
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      Sin teléfono
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Ubicación</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  {formatLocationParts(contact.provincia, contact.ciudad) || 'Sin ubicación'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 rounded-xl bg-muted/30 p-3">
                <Badge variant="outline" className={estadoColors[contact.estado]}>
                  {contact.estado}
                </Badge>
                <Badge variant="outline" className={prioridadColors[contact.prioridad]}>
                  {contact.prioridad}
                </Badge>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Potencial de cuenta</p>
                <p className="mt-1 text-lg font-semibold">{contact.potencial}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Próxima acción</p>
                <p className="mt-1 text-sm font-medium">{contact.proximaAccion}</p>
                <p className="text-sm text-muted-foreground">
                  {contact.fechaProximaAccion
                    ? formatDateOnly(contact.fechaProximaAccion)
                    : 'Sin fecha'}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Notas</p>
                <p className="mt-1 text-sm text-muted-foreground">{contact.notas}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Última interacción</CardTitle>
            </CardHeader>
            <CardContent>
              {lastActivity ? (
                <div className="space-y-2">
                  <Badge variant="outline" className={activityColors[lastActivity.tipo]}>
                    {lastActivity.tipo}
                  </Badge>
                  <p className="text-sm font-medium">{lastActivity.resultado}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatDateOnly(lastActivity.fecha)} · {lastActivity.responsable}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Sin actividades.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Atajos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {canMutate ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => setActivityDialogOpen(true)}
                >
                  Registrar actividad
                </Button>
              ) : null}
              <Button variant="outline" className="w-full justify-start" asChild>
                <Link to={`/empresas/${encodeURIComponent(contact.empresa)}`}>
                  Ver empresa
                </Link>
              </Button>
              <Button variant="outline" className="w-full justify-start" asChild>
                <Link to={`/actividades?q=${encodeURIComponent(contact.empresa)}`}>
                  Ver en actividades
                </Link>
              </Button>
              <Button variant="outline" className="w-full justify-start" asChild>
                <Link to={`/pipeline?prioridad=${encodeURIComponent(contact.prioridad)}`}>
                  Ver pipeline similar
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Oportunidades del contacto</CardTitle>
          {canMutate ? (
            <Button variant="outline" size="sm" className="gap-2" onClick={openNewOpportunityDialog}>
              <Plus className="h-4 w-4" />
              Agregar
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {contactOpportunities.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {contactOpportunities.map((opportunity) => (
                <div key={opportunity.id} className="rounded-2xl border border-dashed p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Link
                        to={`/oportunidades/${opportunity.id}`}
                  className="font-medium text-primary hover:underline"
                >
                        {opportunity.titulo}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {opportunity.valorPotencial.toLocaleString('es-AR', {
                          style: 'currency',
                          currency: 'ARS',
                          maximumFractionDigits: 0,
                        })}{' '}
                        · {opportunity.probabilidad}% · score {opportunity.score}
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
                            <DropdownMenuItem onClick={() => openEditOpportunityDialog(opportunity)}>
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
          {contactActivities.length > 0 ? (
            <div className="space-y-4">
              {contactActivities.map((activity) => (
                <div
                  key={activity.id}
                  className="rounded-xl border border-dashed p-4 transition-colors hover:border-border"
                >
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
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
                      <p className="text-sm text-muted-foreground">{activity.notas}</p>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        {formatDateOnly(activity.fecha)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
                    <ArrowRight className="h-4 w-4 text-primary" />
                    <span className="font-medium">{activity.proximaAccion}</span>
                    <span className="text-muted-foreground">
                      {activity.fechaProxima
                        ? `· ${formatDateOnly(activity.fechaProxima)}`
                        : '· sin fecha'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Sin historial.</p>
          )}
        </CardContent>
      </Card>

      <ContactFormDialog
        key={`${contact.id}-${dialogOpen ? 'open' : 'closed'}-contact`}
        open={canMutate && dialogOpen}
        contact={contact}
        companies={companies}
        onOpenChange={setDialogOpen}
        onSave={upsertContact}
      />
      <ActivityFormDialog
        open={canMutate && activityDialogOpen}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        initialCompanyName={contact.empresa}
        initialContactId={contact.id}
        onOpenChange={setActivityDialogOpen}
        onSave={upsertActivity}
      />
      <OpportunityFormDialog
        open={canMutate && opportunityDialogOpen}
        opportunity={editingOpportunity}
        contacts={contacts}
        initialContactId={contact.id}
        onOpenChange={setOpportunityDialogOpen}
        onSave={upsertOpportunity}
      />
    </div>
  );
}
