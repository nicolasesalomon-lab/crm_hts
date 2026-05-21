import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import { dateOnlyTimestamp, formatDateInputValue, formatDateOnly } from '@/lib/date-utils';
import { readEnumParam, readStringParam, updateSearchParams } from '@/lib/search-params';
import type { Actividad, Contacto, TipoActividad } from '@/types/crm';
import { TIPOS_ACTIVIDAD } from '@/types/crm';
import {
  ArrowRight,
  Building2,
  Calendar,
  Clock,
  Link2,
  Pencil,
  Filter,
  History,
  Mail,
  MoreHorizontal,
  Phone,
  Plus,
  Trash2,
  User,
  Video,
} from 'lucide-react';

const tipoIcons: Record<TipoActividad, React.ReactNode> = {
  'Contacto comercial': <Phone className="h-4 w-4" />,
  Seguimiento: <ArrowRight className="h-4 w-4" />,
  Reunión: <User className="h-4 w-4" />,
  'Validación técnica': <Video className="h-4 w-4" />,
  'Coordinación logística': <Building2 className="h-4 w-4" />,
  'Envío de documentación': <Mail className="h-4 w-4" />,
  Otro: <History className="h-4 w-4" />,
};

const tipoColors: Record<TipoActividad, string> = {
  'Contacto comercial': 'bg-blue-100 text-blue-800 border-blue-200',
  Seguimiento: 'bg-slate-100 text-slate-800 border-slate-200',
  Reunión: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Validación técnica': 'bg-sky-100 text-sky-800 border-sky-200',
  'Coordinación logística': 'bg-cyan-100 text-cyan-800 border-cyan-200',
  'Envío de documentación': 'bg-blue-100 text-blue-900 border-blue-200',
  Otro: 'bg-zinc-100 text-zinc-800 border-zinc-200',
};

const tipos: Array<TipoActividad | 'Todos'> = ['Todos', ...TIPOS_ACTIVIDAD];
const vinculos = ['Todas', 'Con oportunidad', 'Sin oportunidad'] as const;

function getActivityContactSummary(activity: Actividad, contactMap: Map<string, Contacto>) {
  const rawContactIds = activity.contactIds?.length
    ? activity.contactIds
    : activity.contactId
      ? [activity.contactId]
      : [];
  const contactIds = Array.from(new Set(rawContactIds));
  const contactNames = activity.contacto
    .split(',')
    .map((contactName) => contactName.trim())
    .filter(Boolean);
  const primaryContactId = activity.contactId ?? contactIds[0] ?? null;
  const orderedContactIds = primaryContactId
    ? [primaryContactId, ...contactIds.filter((contactId) => contactId !== primaryContactId)]
    : contactIds;
  const primaryContactName =
    (primaryContactId ? contactMap.get(primaryContactId)?.contacto : null) ??
    contactNames[0] ??
    'Sin contacto';
  const extraCount = Math.max(
    contactIds.length > 0 ? contactIds.length - 1 : contactNames.length - 1,
    0
  );
  const label = extraCount > 0 ? `${primaryContactName} +${extraCount} más` : primaryContactName;
  const linkedContacts = orderedContactIds.length
    ? orderedContactIds.map((contactId, index) => {
      const contact = contactMap.get(contactId);

      return {
        id: contactId,
        name: contact?.contacto ?? contactNames[index] ?? contactId,
        isPrimary: contactId === primaryContactId,
        canOpen: Boolean(contact),
      };
    })
    : contactNames.map((contactName, index) => ({
      id: null,
      name: contactName,
      isPrimary: index === 0,
      canOpen: false,
    }));

  return {
    primaryContactId,
    primaryContactName,
    extraCount,
    label,
    fullLabel: activity.contacto || label,
    hasPrimaryContactLink: Boolean(primaryContactId && contactMap.has(primaryContactId)),
    linkedContacts,
  };
}

export function ActivitiesView() {
  const { canMutate } = useAuth();
  const {
    activities,
    contacts,
    companies,
    opportunities,
    upsertActivity,
    deleteActivity,
    isLoading,
    isMutating,
    error,
    reload,
  } =
    useCrm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Actividad | null>(null);

  const searchTerm = readStringParam(searchParams.get('q'));
  const filterTipo = readEnumParam(searchParams.get('tipo'), tipos, 'Todos');
  const filterVinculo = readEnumParam(searchParams.get('vinculo'), vinculos, 'Todas');

  const setFilters = (updates: Record<string, string>) => {
    setSearchParams(updateSearchParams(searchParams, updates), { replace: true });
  };

  const filteredActivities = useMemo(
    () =>
      activities.filter((actividad) => {
        const normalizedSearch = searchTerm.toLowerCase();
        const matchesSearch =
          actividad.empresa.toLowerCase().includes(normalizedSearch) ||
          actividad.contacto.toLowerCase().includes(normalizedSearch) ||
          actividad.resultado.toLowerCase().includes(normalizedSearch) ||
          (actividad.medio ?? '').toLowerCase().includes(normalizedSearch) ||
          (actividad.motivo ?? '').toLowerCase().includes(normalizedSearch);

        const matchesTipo = filterTipo === 'Todos' || actividad.tipo === filterTipo;
        const hasOpportunity = Boolean(actividad.opportunityId);
        const matchesVinculo =
          filterVinculo === 'Todas' ||
          (filterVinculo === 'Con oportunidad' && hasOpportunity) ||
          (filterVinculo === 'Sin oportunidad' && !hasOpportunity);

        return matchesSearch && matchesTipo && matchesVinculo;
      }),
    [activities, filterTipo, filterVinculo, searchTerm]
  );
  const contactMap = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts]
  );
  const opportunityMap = useMemo(
    () => new Map(opportunities.map((opportunity) => [opportunity.id, opportunity])),
    [opportunities]
  );
  const activityMap = useMemo(
    () => new Map(activities.map((activity) => [activity.id, activity])),
    [activities]
  );
  const followUpCountByActivityId = useMemo(() => {
    const counts = new Map<string, number>();

    for (const activity of activities) {
      if (!activity.parentActivityId) {
        continue;
      }

      counts.set(activity.parentActivityId, (counts.get(activity.parentActivityId) ?? 0) + 1);
    }

    return counts;
  }, [activities]);

  const linkedActivitiesCount = activities.filter((activity) => activity.opportunityId).length;
  const unlinkedActivitiesCount = activities.length - linkedActivitiesCount;
  const activeFilters = [
    searchTerm,
    filterTipo !== 'Todos',
    filterVinculo !== 'Todas',
  ].filter(Boolean).length;
  const now = new Date();
  const todayTimestamp = dateOnlyTimestamp(formatDateInputValue(now));
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  const weekAgoTimestamp = dateOnlyTimestamp(formatDateInputValue(weekAgo));

  const actividadesSemana = activities.filter((actividad) => {
    const fecha = dateOnlyTimestamp(actividad.fecha);
    return fecha >= weekAgoTimestamp && fecha <= todayTimestamp;
  }).length;

  const proximasAccionesPendientes = activities.filter(
    (actividad) => actividad.fechaProxima && dateOnlyTimestamp(actividad.fechaProxima) >= todayTimestamp
  ).length;

  const openCreateDialog = () => {
    setEditingActivity(null);
    setDialogOpen(true);
  };

  const openEditDialog = (activity: Actividad) => {
    setEditingActivity(activity);
    setDialogOpen(true);
  };

  const handleDelete = (activity: Actividad) => {
    if (!canMutate) {
      return;
    }

    if (!window.confirm(`Eliminar la actividad de ${activity.empresa}?`)) {
      return;
    }

    deleteActivity(activity.id);
  };

  return (
    <div className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={reload}
      />
      <ViewToolbar
        icon={<History className="h-5 w-5" />}
        title="Actividades"
        description="Historial y seguimiento."
        searchValue={searchTerm}
        searchPlaceholder="Buscar empresa, contacto o resultado..."
        onSearchChange={(value) =>
          setFilters({
            q: value,
            tipo: filterTipo === 'Todos' ? '' : filterTipo,
            vinculo: filterVinculo === 'Todas' ? '' : filterVinculo,
          })
        }
        activeFilters={activeFilters}
        onClearFilters={() => setSearchParams(new URLSearchParams(), { replace: true })}
        summary={`${filteredActivities.length} actividades · ${linkedActivitiesCount} vinculadas · ${unlinkedActivitiesCount} sin oportunidad`}
        actions={canMutate ? (
          <Button className="gap-2" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" />
            Nueva Actividad
          </Button>
        ) : null}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Filter className="h-4 w-4" />
              Interacción: {filterTipo}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              onClick={() =>
                setFilters({
                  q: searchTerm,
                  tipo: '',
                  vinculo: filterVinculo === 'Todas' ? '' : filterVinculo,
                })
              }
            >
              Todos
            </DropdownMenuItem>
            {TIPOS_ACTIVIDAD.map((tipo) => (
              <DropdownMenuItem
                key={tipo}
                onClick={() =>
                  setFilters({
                    q: searchTerm,
                    tipo,
                    vinculo: filterVinculo === 'Todas' ? '' : filterVinculo,
                  })
                }
              >
                {tipo}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Link2 className="h-4 w-4" />
              Vínculo: {filterVinculo}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {vinculos.map((vinculo) => (
              <DropdownMenuItem
                key={vinculo}
                onClick={() =>
                  setFilters({
                    q: searchTerm,
                    tipo: filterTipo === 'Todos' ? '' : filterTipo,
                    vinculo: vinculo === 'Todas' ? '' : vinculo,
                  })
                }
              >
                {vinculo}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ViewToolbar>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border px-3.5 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Vinculadas
          </p>
          <p className="mt-1 text-lg font-semibold">{linkedActivitiesCount}</p>
        </div>
        <button
          type="button"
          onClick={() =>
            setFilters({
              q: searchTerm,
              tipo: filterTipo === 'Todos' ? '' : filterTipo,
              vinculo: 'Sin oportunidad',
            })
          }
          className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 ${
            filterVinculo === 'Sin oportunidad' ? 'border-primary bg-primary/5' : ''
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Sin oportunidad
          </p>
          <p className="mt-1 text-lg font-semibold">{unlinkedActivitiesCount}</p>
        </button>
        <div className="rounded-xl border px-3.5 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Esta semana
          </p>
          <p className="mt-1 text-lg font-semibold">{actividadesSemana}</p>
        </div>
        <div className="rounded-xl border px-3.5 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Próximas
          </p>
          <p className="mt-1 text-lg font-semibold">{proximasAccionesPendientes}</p>
        </div>
      </div>

      <Card className="gap-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Actividades</CardTitle>
        </CardHeader>
        <CardContent>
          {filteredActivities.length === 0 ? (
            <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              No se encontraron actividades con los filtros actuales
            </div>
          ) : (
            <>
          <div className="space-y-3 md:hidden">
            {filteredActivities.map((actividad) => {
              const contactSummary = getActivityContactSummary(actividad, contactMap);
              const parentActivity = actividad.parentActivityId
                ? activityMap.get(actividad.parentActivityId)
                : null;
              const followUpCount = followUpCountByActivityId.get(actividad.id) ?? 0;

              return (
                <div key={actividad.id} className="rounded-2xl border p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={`gap-1.5 ${tipoColors[actividad.tipo]}`}>
                        {tipoIcons[actividad.tipo]}
                        {actividad.tipo}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateOnly(actividad.fecha)}
                        {actividad.hora ? ` · ${actividad.hora}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {actividad.medio ? (
                        <Badge variant="secondary" className="text-[11px]">
                          {actividad.medio}
                        </Badge>
                      ) : null}
                      {actividad.motivo ? (
                        <Badge variant="outline" className="text-[11px]">
                          {actividad.motivo}
                        </Badge>
                      ) : null}
                    </div>
                    <Link
                      to={`/actividades/${actividad.id}`}
                      className="block font-medium text-primary hover:underline"
                    >
                      {actividad.resultado}
                    </Link>
                    {parentActivity ? (
                      <Link
                        to={`/actividades/${parentActivity.id}`}
                        className="block max-w-full truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                        title={parentActivity.resultado}
                      >
                        Seguimiento de: {parentActivity.resultado}
                      </Link>
                    ) : followUpCount > 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {followUpCount} seguimiento{followUpCount === 1 ? '' : 's'} vinculado
                        {followUpCount === 1 ? '' : 's'}
                      </p>
                    ) : null}
                    <Link
                      to={`/empresas/${encodeURIComponent(actividad.empresa)}`}
                      className="block text-sm text-foreground hover:text-primary"
                    >
                      {actividad.empresa}
                    </Link>
                    {contactSummary.extraCount > 0 ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                            title={contactSummary.fullLabel}
                          >
                            <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                            <span className="shrink-0">+{contactSummary.extraCount} más</span>
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-64">
                          <DropdownMenuLabel>Contactos vinculados</DropdownMenuLabel>
                          {contactSummary.linkedContacts.map((linkedContact, index) =>
                            linkedContact.canOpen && linkedContact.id ? (
                              <DropdownMenuItem key={linkedContact.id} asChild>
                                <Link to={`/contactos/${linkedContact.id}`}>
                                  <User className="h-4 w-4" />
                                  <span className="min-w-0 flex-1 truncate">{linkedContact.name}</span>
                                  {linkedContact.isPrimary ? (
                                    <span className="text-xs text-muted-foreground">Principal</span>
                                  ) : null}
                                </Link>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem key={`${linkedContact.name}-${index}`} disabled>
                                <User className="h-4 w-4" />
                                <span className="min-w-0 flex-1 truncate">{linkedContact.name}</span>
                              </DropdownMenuItem>
                            )
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : contactSummary.hasPrimaryContactLink && contactSummary.primaryContactId ? (
                      <Link
                        to={`/contactos/${contactSummary.primaryContactId}`}
                        className="flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:text-primary"
                        title={contactSummary.fullLabel}
                      >
                        <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                        {contactSummary.extraCount > 0 ? (
                          <span className="shrink-0">+{contactSummary.extraCount} más</span>
                        ) : null}
                      </Link>
                    ) : (
                      <p
                        className="flex max-w-full items-center gap-1 text-xs text-muted-foreground"
                        title={contactSummary.fullLabel}
                      >
                        <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                        {contactSummary.extraCount > 0 ? (
                          <span className="shrink-0">+{contactSummary.extraCount} más</span>
                        ) : null}
                      </p>
                    )}
                    <div className="pt-1 text-xs text-muted-foreground">
                      {actividad.opportunityId && opportunityMap.get(actividad.opportunityId) ? (
                        <Link
                          to={`/oportunidades/${actividad.opportunityId}`}
                          className="hover:text-primary hover:underline"
                        >
                          {opportunityMap.get(actividad.opportunityId)?.titulo}
                        </Link>
                      ) : (
                        'Sin oportunidad'
                      )}
                      {' · '}
                      {actividad.responsable}
                    </div>
                  </div>

                  {canMutate ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link to={`/actividades/${actividad.id}`}>Ver detalle</Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openEditDialog(actividad)}>
                        <Pencil className="h-4 w-4" />
                        Editar
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-red-600"
                        onClick={() => handleDelete(actividad)}
                      >
                        <Trash2 className="h-4 w-4" />
                        Eliminar
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  ) : null}
                </div>

                <div className="mt-2.5 flex items-start gap-2 text-sm">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 text-primary" />
                  <div className="min-w-0">
                    <p className="font-medium">{actividad.proximaAccion || 'Sin seguimiento'}</p>
                    {actividad.fechaProxima ? (
                      <p className="text-xs text-muted-foreground">
                        {formatDateOnly(actividad.fechaProxima)}
                      </p>
                    ) : null}
                  </div>
                </div>
                </div>
              );
            })}

          </div>

          <div className="hidden rounded-md border md:block">
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Interacción</TableHead>
                  <TableHead>Medio/Motivo</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Próxima Acción</TableHead>
                  <TableHead>Responsable</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredActivities.map((actividad) => {
                  const contactSummary = getActivityContactSummary(actividad, contactMap);
                  const parentActivity = actividad.parentActivityId
                    ? activityMap.get(actividad.parentActivityId)
                    : null;
                  const followUpCount = followUpCountByActivityId.get(actividad.id) ?? 0;

                  return (
                    <TableRow key={actividad.id}>
                    <TableCell>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-muted-foreground" />
                          <span>{formatDateOnly(actividad.fecha)}</span>
                        </div>
                        {actividad.hora ? (
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            {actividad.hora}
                          </div>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`gap-1.5 ${tipoColors[actividad.tipo]}`}>
                        {tipoIcons[actividad.tipo]}
                        {actividad.tipo}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <p className="text-sm">{actividad.medio ?? 'Sin medio'}</p>
                        <p className="max-w-[160px] truncate text-xs text-muted-foreground">
                          {actividad.motivo ?? 'Sin motivo'}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Link
                        to={`/empresas/${encodeURIComponent(actividad.empresa)}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {actividad.empresa}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {contactSummary.extraCount > 0 ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="flex max-w-[180px] items-center gap-1.5 text-muted-foreground hover:text-primary"
                              title={contactSummary.fullLabel}
                            >
                              <User className="h-3.5 w-3.5 shrink-0" />
                              <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                              <span className="shrink-0">+{contactSummary.extraCount} más</span>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-64">
                            <DropdownMenuLabel>Contactos vinculados</DropdownMenuLabel>
                            {contactSummary.linkedContacts.map((linkedContact, index) =>
                              linkedContact.canOpen && linkedContact.id ? (
                                <DropdownMenuItem key={linkedContact.id} asChild>
                                  <Link to={`/contactos/${linkedContact.id}`}>
                                    <User className="h-4 w-4" />
                                    <span className="min-w-0 flex-1 truncate">{linkedContact.name}</span>
                                    {linkedContact.isPrimary ? (
                                      <span className="text-xs text-muted-foreground">Principal</span>
                                    ) : null}
                                  </Link>
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem key={`${linkedContact.name}-${index}`} disabled>
                                  <User className="h-4 w-4" />
                                  <span className="min-w-0 flex-1 truncate">{linkedContact.name}</span>
                                </DropdownMenuItem>
                              )
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : contactSummary.hasPrimaryContactLink && contactSummary.primaryContactId ? (
                        <Link
                          to={`/contactos/${contactSummary.primaryContactId}`}
                          className="flex max-w-[180px] items-center gap-1.5 text-primary hover:underline"
                          title={contactSummary.fullLabel}
                        >
                          <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                          {contactSummary.extraCount > 0 ? (
                            <span className="shrink-0">+{contactSummary.extraCount} más</span>
                          ) : null}
                        </Link>
                      ) : (
                        <div
                          className="flex max-w-[180px] items-center gap-1.5 text-muted-foreground"
                          title={contactSummary.fullLabel}
                        >
                          <User className="h-3.5 w-3.5 shrink-0" />
                          <span className="min-w-0 truncate">{contactSummary.primaryContactName}</span>
                          {contactSummary.extraCount > 0 ? (
                            <span className="shrink-0">+{contactSummary.extraCount} más</span>
                          ) : null}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <Link
                          to={`/actividades/${actividad.id}`}
                          className="block max-w-[200px] truncate text-primary hover:underline"
                          title={actividad.resultado}
                        >
                          {actividad.resultado}
                        </Link>
                        {parentActivity ? (
                          <Link
                            to={`/actividades/${parentActivity.id}`}
                            className="block max-w-[200px] truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                            title={parentActivity.resultado}
                          >
                            Seguimiento de: {parentActivity.resultado}
                          </Link>
                        ) : followUpCount > 0 ? (
                          <span className="block text-xs text-muted-foreground">
                            {followUpCount} seguimiento{followUpCount === 1 ? '' : 's'} vinculado
                            {followUpCount === 1 ? '' : 's'}
                          </span>
                        ) : null}
                        {actividad.opportunityId && opportunityMap.get(actividad.opportunityId) ? (
                          <Link
                            to={`/oportunidades/${actividad.opportunityId}`}
                            className="text-xs text-muted-foreground hover:text-primary hover:underline"
                          >
                            {opportunityMap.get(actividad.opportunityId)?.titulo}
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">Sin oportunidad</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {actividad.proximaAccion ? (
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5 text-sm">
                            <ArrowRight className="h-3.5 w-3.5 text-primary" />
                            <span className="max-w-[150px] truncate">{actividad.proximaAccion}</span>
                          </div>
                          {actividad.fechaProxima ? (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {formatDateOnly(actividad.fechaProxima)}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">Sin seguimiento</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {actividad.responsable}
                    </TableCell>
                    <TableCell>
                      {canMutate ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem asChild>
                            <Link to={`/actividades/${actividad.id}`}>Ver detalle</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openEditDialog(actividad)}>
                            <Pencil className="h-4 w-4" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-red-600"
                            onClick={() => handleDelete(actividad)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      ) : null}
                    </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>
          </div>
            </>
          )}
        </CardContent>
      </Card>

      {canMutate && dialogOpen ? (
        <ActivityFormDialog
          open={dialogOpen}
          activity={editingActivity}
          companies={companies}
          contacts={contacts}
          opportunities={opportunities}
          onOpenChange={setDialogOpen}
          onSave={upsertActivity}
        />
      ) : null}
    </div>
  );
}
