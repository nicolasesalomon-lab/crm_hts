import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import { readEnumParam, readStringParam, updateSearchParams } from '@/lib/search-params';
import type { Actividad, TipoActividad } from '@/types/crm';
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
  MessageSquare,
  MoreHorizontal,
  Phone,
  Plus,
  Trash2,
  User,
  Video,
} from 'lucide-react';

const tipoIcons: Record<TipoActividad, React.ReactNode> = {
  Llamada: <Phone className="h-4 w-4" />,
  Email: <Mail className="h-4 w-4" />,
  Reunión: <User className="h-4 w-4" />,
  WhatsApp: <MessageSquare className="h-4 w-4" />,
  Demo: <Video className="h-4 w-4" />,
  Visita: <Building2 className="h-4 w-4" />,
};

const tipoColors: Record<TipoActividad, string> = {
  Llamada: 'bg-blue-100 text-blue-800 border-blue-200',
  Email: 'bg-purple-100 text-purple-800 border-purple-200',
  Reunión: 'bg-green-100 text-green-800 border-green-200',
  WhatsApp: 'bg-green-100 text-green-700 border-green-200',
  Demo: 'bg-orange-100 text-orange-800 border-orange-200',
  Visita: 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

const tipos: Array<TipoActividad | 'Todos'> = ['Todos', ...TIPOS_ACTIVIDAD];
const vinculos = ['Todas', 'Con oportunidad', 'Sin oportunidad'] as const;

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
          actividad.resultado.toLowerCase().includes(normalizedSearch);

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

  const linkedActivitiesCount = activities.filter((activity) => activity.opportunityId).length;
  const unlinkedActivitiesCount = activities.length - linkedActivitiesCount;
  const activeFilters = [
    searchTerm,
    filterTipo !== 'Todos',
    filterVinculo !== 'Todas',
  ].filter(Boolean).length;
  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);

  const actividadesSemana = activities.filter((actividad) => {
    const fecha = new Date(actividad.fecha);
    return fecha >= weekAgo && fecha <= now;
  }).length;

  const proximasAccionesPendientes = activities.filter(
    (actividad) => actividad.fechaProxima && new Date(actividad.fechaProxima) >= now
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
              Tipo: {filterTipo}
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
            {filteredActivities.map((actividad) => (
              <div key={actividad.id} className="rounded-2xl border p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={`gap-1.5 ${tipoColors[actividad.tipo]}`}>
                        {tipoIcons[actividad.tipo]}
                        {actividad.tipo}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {new Date(actividad.fecha).toLocaleDateString('es-AR')}
                      </span>
                    </div>
                    <Link
                      to={`/actividades/${actividad.id}`}
                      className="block font-medium text-primary hover:underline"
                    >
                      {actividad.resultado}
                    </Link>
                    <Link
                      to={`/empresas/${encodeURIComponent(actividad.empresa)}`}
                      className="block text-sm text-foreground hover:text-primary"
                    >
                      {actividad.empresa}
                    </Link>
                    {actividad.contactId && contactMap.get(actividad.contactId) ? (
                      <Link
                        to={`/contactos/${actividad.contactId}`}
                        className="block text-xs text-muted-foreground hover:text-primary"
                      >
                        {actividad.contacto}
                      </Link>
                    ) : (
                      <p className="text-xs text-muted-foreground">{actividad.contacto}</p>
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
                        {new Date(actividad.fechaProxima).toLocaleDateString('es-AR')}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}

          </div>

          <div className="hidden rounded-md border md:block">
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Resultado</TableHead>
                  <TableHead>Próxima Acción</TableHead>
                  <TableHead>Responsable</TableHead>
                  <TableHead className="w-[50px]"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredActivities.map((actividad) => (
                  <TableRow key={actividad.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        <span>{new Date(actividad.fecha).toLocaleDateString('es-AR')}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`gap-1.5 ${tipoColors[actividad.tipo]}`}>
                        {tipoIcons[actividad.tipo]}
                        {actividad.tipo}
                      </Badge>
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
                      {actividad.contactId && contactMap.get(actividad.contactId) ? (
                        <Link
                          to={`/contactos/${actividad.contactId}`}
                          className="flex items-center gap-1.5 text-primary hover:underline"
                        >
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          {actividad.contacto}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <User className="h-3.5 w-3.5" />
                          {actividad.contacto}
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
                              {new Date(actividad.fechaProxima).toLocaleDateString('es-AR')}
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
                ))}
              </TableBody>
            </Table>
            </div>
          </div>
            </>
          )}
        </CardContent>
      </Card>

      <ActivityFormDialog
        open={canMutate && dialogOpen}
        activity={editingActivity}
        companies={companies}
        contacts={contacts}
        opportunities={opportunities}
        onOpenChange={setDialogOpen}
        onSave={upsertActivity}
      />
    </div>
  );
}
