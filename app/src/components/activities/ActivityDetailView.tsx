import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { ActivityEvidencePanel } from '@/components/activities/ActivityEvidencePanel';
import { InternalTaskFormDialog } from '@/components/internal-tasks/InternalTaskFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import { formatDateOnly } from '@/lib/date-utils';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  Pencil,
  Plus,
  Target,
  User,
} from 'lucide-react';
import type { Actividad } from '@/types/crm';

const activityColors = {
  'Contacto comercial': 'border-blue-200 bg-blue-50 text-blue-700',
  Seguimiento: 'border-slate-200 bg-slate-50 text-slate-700',
  Reunión: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  'Validación técnica': 'border-sky-200 bg-sky-50 text-sky-700',
  'Coordinación logística': 'border-cyan-200 bg-cyan-50 text-cyan-700',
  'Envío de documentación': 'border-blue-200 bg-blue-50 text-blue-800',
  Otro: 'border-zinc-200 bg-zinc-50 text-zinc-700',
} as const;

function getActivityTimestamp(activity: Actividad) {
  const timestamp = activity.hora
    ? Date.parse(`${activity.fecha}T${activity.hora}:00`)
    : Date.parse(`${activity.fecha}T00:00:00`);

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function compareActivitiesByDate(left: Actividad, right: Actividad) {
  return getActivityTimestamp(left) - getActivityTimestamp(right);
}

function buildFollowUpThread(activity: Actividad, activities: Actividad[]) {
  const activitiesById = new Map(activities.map((item) => [item.id, item]));
  const seenAncestors = new Set([activity.id]);
  let rootActivity = activity;

  while (rootActivity.parentActivityId) {
    const parentActivity = activitiesById.get(rootActivity.parentActivityId);

    if (!parentActivity || seenAncestors.has(parentActivity.id)) {
      break;
    }

    seenAncestors.add(parentActivity.id);
    rootActivity = parentActivity;
  }

  const childrenByParent = new Map<string, Actividad[]>();

  for (const candidate of activities) {
    if (!candidate.parentActivityId) {
      continue;
    }

    const siblings = childrenByParent.get(candidate.parentActivityId) ?? [];
    siblings.push(candidate);
    childrenByParent.set(candidate.parentActivityId, siblings);
  }

  for (const siblings of childrenByParent.values()) {
    siblings.sort(compareActivitiesByDate);
  }

  const thread: Actividad[] = [];
  const seenThreadItems = new Set<string>();
  const appendActivity = (item: Actividad) => {
    if (seenThreadItems.has(item.id)) {
      return;
    }

    seenThreadItems.add(item.id);
    thread.push(item);

    for (const child of childrenByParent.get(item.id) ?? []) {
      appendActivity(child);
    }
  };

  appendActivity(rootActivity);

  return thread.some((item) => item.id === activity.id) ? thread : [...thread, activity];
}

export function ActivityDetailView() {
  const { canMutate } = useAuth();
  const { activityId } = useParams();
  const {
    activities,
    contacts,
    companies,
    opportunities,
    upsertActivity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [followUpDialogOpen, setFollowUpDialogOpen] = useState(false);
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);

  const activity = activities.find((item) => item.id === activityId);
  const followUpThread = useMemo(
    () => (activity ? buildFollowUpThread(activity, activities) : []),
    [activities, activity]
  );
  const hasFollowUpThread = followUpThread.length > 1 || Boolean(activity?.parentActivityId);
  const activityContactIds = activity?.contactIds?.length
    ? activity.contactIds
    : activity?.contactId
      ? [activity.contactId]
      : [];
  const linkedOpportunity = activity?.opportunityId
    ? opportunities.find((item) => item.id === activity.opportunityId) ?? null
    : null;
  const linkedContacts = activityContactIds
    .map((contactId) => contacts.find((item) => item.id === contactId) ?? null)
    .filter((contact): contact is NonNullable<typeof contact> => Boolean(contact));
  const contact = linkedContacts[0] ?? null;
  const relatedOpportunities = activityContactIds.length > 0
    ? opportunities
        .filter((opportunity) =>
          activityContactIds.some(
            (contactId) =>
              opportunity.contactId === contactId ||
              opportunity.contactIds?.includes(contactId)
          )
        )
        .sort((left, right) => right.score - left.score)
    : [];

  if (!activity) {
    return <Navigate to="/actividades" replace />;
  }

  return (
    <div className="space-y-6">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={reload}
      />
      <ViewToolbar
        icon={<Calendar className="h-5 w-5" />}
        title={`${activity.tipo} · ${activity.empresa}`}
        description={activity.contacto}
        summary={`${relatedOpportunities.length} oportunidades relacionadas`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/actividades" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver a actividades
              </Link>
            </Button>
            {canMutate ? (
              <Button className="gap-2" onClick={() => setFollowUpDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Registrar seguimiento
              </Button>
            ) : null}
            {canMutate ? (
              <Button className="gap-2" onClick={() => setDialogOpen(true)}>
                <Pencil className="h-4 w-4" />
                Editar actividad
              </Button>
            ) : null}
            {canMutate ? (
              <Button variant="outline" onClick={() => setTaskDialogOpen(true)}>
                Delegar solicitud
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle>Resumen</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-4">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Empresa</p>
                <Link
                  to={`/empresas/${encodeURIComponent(activity.empresa)}`}
                  className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                >
                  <Building2 className="h-4 w-4" />
                  {activity.empresa}
                </Link>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Contacto/s</p>
                {linkedContacts.length === 1 && contact ? (
                  <Link
                    to={`/contactos/${contact.id}`}
                    className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                  >
                    <User className="h-4 w-4" />
                    {activity.contacto}
                  </Link>
                ) : linkedContacts.length > 1 ? (
                  <div className="mt-1 flex flex-wrap gap-1.5 text-sm font-medium">
                    {linkedContacts.map((linkedContact) => (
                      <Link
                        key={linkedContact.id}
                        to={`/contactos/${linkedContact.id}`}
                        className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-primary hover:underline"
                      >
                        <User className="h-3.5 w-3.5" />
                        {linkedContact.contacto}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 inline-flex items-center gap-2 text-sm font-medium">
                    <User className="h-4 w-4 text-muted-foreground" />
                    {activity.contacto}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Fecha</p>
                <p className="mt-1 text-sm font-medium">
                  {formatDateOnly(activity.fecha)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Hora</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-medium">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  {activity.hora ?? 'Sin hora'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Oportunidad
                </p>
                {linkedOpportunity ? (
                  <Link
                    to={`/oportunidades/${linkedOpportunity.id}`}
                    className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                  >
                    <Target className="h-4 w-4" />
                    {linkedOpportunity.titulo}
                  </Link>
                ) : (
                  <p className="mt-1 text-sm text-muted-foreground">Sin oportunidad</p>
                )}
              </div>
            </div>
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className={activityColors[activity.tipo]}>
                  {activity.tipo}
                </Badge>
                {activity.medio ? <Badge variant="secondary">{activity.medio}</Badge> : null}
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Motivo</p>
                <p className="mt-1 text-sm font-medium">{activity.motivo ?? 'Sin motivo'}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Resultado</p>
                <p className="mt-1 text-sm font-medium">{activity.resultado}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Próxima acción</p>
                <p className="mt-1 text-sm font-medium">{activity.proximaAccion}</p>
                <p className="text-sm text-muted-foreground">
                  {activity.fechaProxima
                    ? formatDateOnly(activity.fechaProxima)
                    : 'Sin fecha'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Notas</p>
                <p className="mt-1 text-sm text-muted-foreground">{activity.notas}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Oportunidades relacionadas</CardTitle>
          </CardHeader>
          <CardContent>
            {relatedOpportunities.length > 0 ? (
              <div className="space-y-3">
                {relatedOpportunities.map((opportunity) => (
                  <div key={opportunity.id} className="rounded-xl border border-dashed p-4">
                    <Link
                      to={`/oportunidades/${opportunity.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {opportunity.titulo}
                    </Link>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {opportunity.estado} · {opportunity.probabilidad}% · score {opportunity.score}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin oportunidades relacionadas.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <ActivityEvidencePanel activityId={activity.id} />

      <Card>
        <CardHeader>
          <CardTitle>Hilo de seguimiento</CardTitle>
        </CardHeader>
        <CardContent>
          {hasFollowUpThread ? (
            <div className="space-y-3">
              {followUpThread.map((threadActivity, index) => {
                const isCurrentActivity = threadActivity.id === activity.id;
                const isRootActivity = index === 0;

                return (
                  <div
                    key={threadActivity.id}
                    className={`rounded-xl border p-3.5 ${
                      isCurrentActivity ? 'border-primary bg-primary/5' : 'border-dashed'
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <Link
                          to={`/actividades/${threadActivity.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {threadActivity.resultado}
                        </Link>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {threadActivity.tipo} · {formatDateOnly(threadActivity.fecha)}
                          {threadActivity.hora ? ` · ${threadActivity.hora}` : ''}
                        </p>
                        <p className="mt-1 truncate text-sm text-muted-foreground">
                          {threadActivity.empresa} · {threadActivity.contacto}
                        </p>
                      </div>
                      <Badge variant={isCurrentActivity ? 'default' : 'outline'} className="w-fit">
                        {isCurrentActivity ? 'Actual' : isRootActivity ? 'Origen' : 'Seguimiento'}
                      </Badge>
                    </div>
                    {threadActivity.proximaAccion ? (
                      <div className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span>
                          {threadActivity.proximaAccion}
                          {threadActivity.fechaProxima
                            ? ` · ${formatDateOnly(threadActivity.fechaProxima)}`
                            : ''}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Esta actividad todavía no tiene seguimientos vinculados.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>Seguimiento</span>
            {canMutate ? (
              <Button size="sm" className="gap-2 rounded-xl" onClick={() => setFollowUpDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                Continuar seguimiento
              </Button>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex items-center gap-2">
            <ArrowRight className="h-4 w-4 text-primary" />
            <span className="font-medium">{activity.proximaAccion}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Target className="h-4 w-4" />
            Responsable: {activity.responsable}
          </div>
          {activity.fechaProxima ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="h-4 w-4" />
              {formatDateOnly(activity.fechaProxima)}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ActivityFormDialog
        open={canMutate && dialogOpen}
        activity={activity}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        onOpenChange={setDialogOpen}
        onSave={upsertActivity}
      />
      <ActivityFormDialog
        key={`follow-up-${activity.id}-${followUpDialogOpen ? 'open' : 'closed'}`}
        open={canMutate && followUpDialogOpen}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        initialCompanyName={activity.empresa}
        initialContactId={activity.contactId}
        initialOpportunityId={activity.opportunityId}
        followUpFrom={activity}
        onOpenChange={setFollowUpDialogOpen}
        onSave={upsertActivity}
      />
      <InternalTaskFormDialog
        open={canMutate && taskDialogOpen}
        companyName={activity.empresa}
        opportunityId={activity.opportunityId}
        activityId={activity.id}
        defaultTitle={`Gestionar: ${activity.resultado}`}
        onOpenChange={setTaskDialogOpen}
      />
    </div>
  );
}
