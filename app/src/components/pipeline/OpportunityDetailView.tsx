import { useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { estadoColors, prioridadColors } from '@/data/crmData';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  Pencil,
  Target,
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

export function OpportunityDetailView() {
  const { canMutate } = useAuth();
  const { opportunityId } = useParams();
  const {
    contacts,
    companies,
    opportunities,
    activities,
    upsertOpportunity,
    upsertActivity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);

  const opportunity = opportunities.find((item) => item.id === opportunityId);

  const linkedContact = useMemo(
    () =>
      contacts.find((contact) => contact.id === opportunity?.contactId) ??
      contacts.find(
        (contact) =>
          contact.empresa === opportunity?.empresa && contact.contacto === opportunity?.contacto
      ) ??
      null,
    [contacts, opportunity]
  );

  const relatedActivities = useMemo(() => {
    if (!opportunity) {
      return [];
    }

    return activities
      .filter(
        (activity) =>
          activity.opportunityId === opportunity.id ||
          (!activity.opportunityId &&
            ((opportunity.contactId && activity.contactId === opportunity.contactId) ||
              (activity.empresa === opportunity.empresa &&
                activity.contacto === opportunity.contacto)))
      )
      .sort((left, right) => new Date(right.fecha).getTime() - new Date(left.fecha).getTime());
  }, [activities, opportunity]);

  if (!opportunity) {
    return <Navigate to="/pipeline" replace />;
  }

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
              <Target className="h-3.5 w-3.5" />
              Oportunidad
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{opportunity.titulo}</h1>
              <p className="mt-1 text-sm text-slate-300">
                {opportunity.empresa} · {opportunity.contacto}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
            <Button variant="secondary" asChild>
              <Link to="/pipeline" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Volver a pipeline
              </Link>
            </Button>
            {canMutate ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => setDialogOpen(true)}
              >
                <Pencil className="h-4 w-4" />
                Editar oportunidad
              </Button>
            ) : null}
            {canMutate ? (
              <Button
                variant="outline"
                className="border-white/20 bg-white/5 text-white hover:bg-white/10"
                onClick={() => setActivityDialogOpen(true)}
              >
                <Calendar className="h-4 w-4" />
                Registrar actividad
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 sm:p-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-slate-300">Valor</p>
            <p className="mt-2 text-2xl font-semibold">
              ${opportunity.valorPotencial.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Ponderado</p>
            <p className="mt-2 text-2xl font-semibold">
              ${opportunity.montoPonderado.toLocaleString()}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Probabilidad</p>
            <p className="mt-2 text-2xl font-semibold">{opportunity.probabilidad}%</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-slate-300">Score</p>
            <p className="mt-2 text-2xl font-semibold">{opportunity.score}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle>Resumen de oportunidad</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 rounded-xl bg-muted/30 p-3">
                <Badge variant="outline" className={estadoColors[opportunity.estado]}>
                  {opportunity.estado}
                </Badge>
                <Badge variant="outline" className={prioridadColors[opportunity.prioridad]}>
                  {opportunity.prioridad}
                </Badge>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Próxima acción
                </p>
                <p className="mt-1 text-sm font-medium">{opportunity.proximaAccion}</p>
                <p className="text-sm text-muted-foreground">
                  {opportunity.fechaProximaAccion
                    ? new Date(opportunity.fechaProximaAccion).toLocaleDateString('es-AR')
                    : 'Sin fecha'}
                </p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Notas</p>
                <p className="mt-1 text-sm text-muted-foreground">{opportunity.notas}</p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Empresa</p>
                <Link
                  to={`/empresas/${encodeURIComponent(opportunity.empresa)}`}
                  className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                >
                  <Building2 className="h-4 w-4" />
                  {opportunity.empresa}
                </Link>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Contacto</p>
                {linkedContact ? (
                  <Link
                    to={`/contactos/${linkedContact.id}`}
                    className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                  >
                    <User className="h-4 w-4" />
                    {opportunity.contacto}
                  </Link>
                ) : (
                  <p className="mt-1 text-sm">{opportunity.contacto}</p>
                )}
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Responsable</p>
                <p className="mt-1 text-sm">{opportunity.responsable}</p>
              </div>
              <div className="rounded-xl bg-muted/30 p-3">
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Última actividad
                </p>
                <p className="mt-1 text-sm">
                  {opportunity.ultimaActividad
                    ? new Date(opportunity.ultimaActividad).toLocaleDateString('es-AR')
                    : 'Sin actividad'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atajos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link to={`/pipeline?estado=${encodeURIComponent(opportunity.estado)}`}>
                Ver etapa actual
              </Link>
            </Button>
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link to={`/actividades?q=${encodeURIComponent(opportunity.empresa)}`}>
                Ver actividades relacionadas
              </Link>
            </Button>
            {linkedContact ? (
              <Button variant="outline" className="w-full justify-start" asChild>
                <Link to={`/contactos/${linkedContact.id}`}>Abrir ficha del contacto</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Timeline relacionado</CardTitle>
        </CardHeader>
        <CardContent>
          {relatedActivities.length > 0 ? (
            <div className="space-y-4">
              {relatedActivities.map((activity) => (
                <div key={activity.id} className="rounded-xl border border-dashed p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="outline" className={activityColors[activity.tipo]}>
                          {activity.tipo}
                        </Badge>
                        {activity.opportunityId === opportunity.id ? (
                          <Badge variant="secondary">Vinculada</Badge>
                        ) : null}
                      </div>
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
                        {new Date(activity.fecha).toLocaleDateString('es-AR')}
                      </div>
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
            <p className="text-sm text-muted-foreground">
              Esta oportunidad todavía no tiene actividad relacionada visible.
            </p>
          )}
        </CardContent>
      </Card>

      <OpportunityFormDialog
        open={canMutate && dialogOpen}
        opportunity={opportunity}
        contacts={contacts}
        initialContactId={linkedContact?.id ?? null}
        onOpenChange={setDialogOpen}
        onSave={upsertOpportunity}
      />
      <ActivityFormDialog
        open={canMutate && activityDialogOpen}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        initialCompanyName={opportunity.empresa}
        initialContactId={linkedContact?.id ?? opportunity.contactId}
        initialOpportunityId={opportunity.id}
        onOpenChange={setActivityDialogOpen}
        onSave={upsertActivity}
      />
    </div>
  );
}
