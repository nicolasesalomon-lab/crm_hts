import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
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

  const activity = activities.find((item) => item.id === activityId);
  const activityContactId = activity?.contactId ?? null;
  const linkedOpportunity = activity?.opportunityId
    ? opportunities.find((item) => item.id === activity.opportunityId) ?? null
    : null;
  const contact = activity?.contactId
    ? contacts.find((item) => item.id === activity.contactId) ?? null
    : null;
  const relatedOpportunities = activityContactId
    ? opportunities
        .filter((opportunity) => opportunity.contactId === activityContactId)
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
              <Button className="gap-2" onClick={() => setDialogOpen(true)}>
                <Pencil className="h-4 w-4" />
                Editar actividad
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
                <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Contacto</p>
                {contact ? (
                  <Link
                    to={`/contactos/${contact.id}`}
                    className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
                  >
                    <User className="h-4 w-4" />
                    {activity.contacto}
                  </Link>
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
                  {new Date(activity.fecha).toLocaleDateString('es-AR')}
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
                    ? new Date(activity.fechaProxima).toLocaleDateString('es-AR')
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

      <Card>
        <CardHeader>
          <CardTitle>Seguimiento</CardTitle>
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
              {new Date(activity.fechaProxima).toLocaleDateString('es-AR')}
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
    </div>
  );
}
