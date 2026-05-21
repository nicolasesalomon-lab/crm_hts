import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ActivityFormDialog } from '@/components/activities/ActivityFormDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { prioridadColors } from '@/data/crmData';
import { useAuth } from '@/lib/auth';
import { useCrm } from '@/lib/crm-store';
import { buildPipelineData } from '@/lib/crm-selectors';
import { formatDateOnly } from '@/lib/date-utils';
import { readEnumParam, readStringParam, updateSearchParams } from '@/lib/search-params';
import type { EstadoLead, Oportunidad, PipelineItem, Prioridad } from '@/types/crm';
import { ETAPAS_PIPELINE } from '@/types/crm';
import {
  Calendar,
  DollarSign,
  Filter,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';

const estadosOrden: EstadoLead[] = [...ETAPAS_PIPELINE];
const timingOptions = ['Todos', 'Vencidas', 'Hoy', 'Proximas'] as const;
const activityOptions = ['Todas', 'Sin actividad', 'Sin actividad reciente', 'Actividad reciente'] as const;

const estadoColors: Record<EstadoLead, string> = {
  'Sin contacto': 'bg-slate-600',
  'Contacto establecido': 'bg-sky-700',
  'Oportunidad detectada': 'bg-primary',
  'Cotización enviada': 'bg-emerald-600',
  'Negociación en curso': 'bg-sky-900',
};

interface PipelineCardProps {
  item: PipelineItem;
  canMutate: boolean;
  onEdit: (opportunityId: string) => void;
  onDelete: (opportunityId: string) => void;
  onAddActivity: (opportunityId: string) => void;
}

function PipelineCard({ item, canMutate, onEdit, onDelete, onAddActivity }: PipelineCardProps) {
  const getDaysSinceLastActivity = (date: string | null) => {
    if (!date) {
      return null;
    }

    return Math.max(
      0,
      Math.ceil((new Date().getTime() - new Date(`${date}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24))
    );
  };
  const getDiasColor = (dias: number) => {
    if (dias < 0) return 'bg-destructive/12 text-destructive';
    if (dias === 0) return 'bg-primary/12 text-primary dark:text-sky-300';
    if (dias <= 2) return 'bg-yellow-500/12 text-yellow-700 dark:text-yellow-300';
    return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  };

  const formatDias = (dias: number) => {
    if (dias < 0) return `Vencido ${Math.abs(dias)}d`;
    if (dias === 0) return 'Hoy';
    return `${dias} días`;
  };
  const daysSinceLastActivity = getDaysSinceLastActivity(item.ultimaActividad);
  const lastActivityTone =
    daysSinceLastActivity === null
      ? 'bg-muted text-muted-foreground'
      : daysSinceLastActivity > 7
        ? 'bg-destructive/12 text-destructive'
        : daysSinceLastActivity > 3
          ? 'bg-yellow-500/12 text-yellow-700 dark:text-yellow-300'
          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';

  return (
    <div className="w-full min-w-0 max-w-full overflow-hidden whitespace-normal rounded-lg border bg-card p-2.5 shadow-sm transition-shadow hover:shadow-md">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to={`/oportunidades/${item.id}`}
            className="line-clamp-2 max-w-full break-words text-[13px] font-medium leading-tight text-primary hover:underline"
          >
            {item.titulo}
          </Link>
          <p className="max-w-full break-words text-xs leading-snug text-muted-foreground">
            <Link
              to={`/empresas/${encodeURIComponent(item.empresa)}`}
              className="break-words hover:underline"
            >
              {item.empresa}
            </Link>
            {' · '}
            {item.contactId ? (
              <Link to={`/contactos/${item.contactId}`} className="break-words hover:underline">
                {item.contacto}
              </Link>
            ) : (
              <span className="break-words">{item.contacto}</span>
            )}
          </p>
        </div>
        {canMutate ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="-mr-1 -mt-1 h-6 w-6"
                aria-label={`Abrir acciones para ${item.titulo}`}
                title={`Abrir acciones para ${item.titulo}`}
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={`/oportunidades/${item.id}`}>Ver oportunidad</Link>
              </DropdownMenuItem>
              {item.contactId ? (
                <DropdownMenuItem asChild>
                  <Link to={`/contactos/${item.contactId}`}>Ver contacto</Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => onEdit(item.id)}>
                <Pencil className="h-4 w-4" />
                Editar oportunidad
              </DropdownMenuItem>
              <DropdownMenuItem className="text-red-600" onClick={() => onDelete(item.id)}>
                <Trash2 className="h-4 w-4" />
                Eliminar oportunidad
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onAddActivity(item.id)}>
                <History className="h-4 w-4" />
                Registrar actividad
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      <div className="mb-1.5 flex items-center gap-1.5">
        <Badge variant="outline" className={`px-1.5 py-0 text-[11px] ${prioridadColors[item.prioridad]}`}>
          {item.prioridad}
        </Badge>
        <div className="flex items-center gap-1 text-[11px]">
          <TrendingUp className="h-3 w-3 text-primary" />
          <span>{item.score}</span>
        </div>
      </div>

      <div className="mb-2.5 space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-muted-foreground">
            <DollarSign className="h-3 w-3" />
            Valor:
          </span>
          <span className="font-medium">${(item.valorPotencial / 1000).toFixed(0)}k</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-muted-foreground">
            <Target className="h-3 w-3" />
            Prob:
          </span>
          <span className="font-medium">{item.probabilidad}%</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-muted-foreground">
            <DollarSign className="h-3 w-3" />
            Pond:
          </span>
          <span className="font-medium text-emerald-600 dark:text-emerald-400">
            ${(item.montoPonderado / 1000).toFixed(0)}k
          </span>
        </div>
      </div>

      <div className="mb-2 rounded-md bg-muted px-2 py-1.5 text-[11px] leading-snug text-foreground">
        <span className="font-medium">Próxima acción:</span>{' '}
        <span className="block line-clamp-2">{item.proximaAccion?.trim() ? item.proximaAccion : 'Sin próxima acción definida'}</span>
      </div>

      <div className={`mb-2 rounded px-2 py-1 text-[11px] ${lastActivityTone}`}>
        <span className="font-medium">Última actividad:</span>{' '}
        {daysSinceLastActivity === null
          ? 'Sin actividad'
          : daysSinceLastActivity === 0
            ? 'Hoy'
            : `Hace ${daysSinceLastActivity} días`}
      </div>

      {item.fechaProximaAccion ? (
        <div className={`flex items-center justify-between rounded px-2 py-1 text-[11px] ${getDiasColor(item.diasParaProximaAccion)}`}>
          <span className="flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            Próx:
          </span>
          <span className="font-medium">{formatDias(item.diasParaProximaAccion)}</span>
        </div>
      ) : null}

      <div className="mt-2.5 flex gap-1.5">
        <Button variant="outline" size="sm" className="h-8 min-w-0 flex-1 px-2 text-[11px]" asChild>
          <Link to={`/oportunidades/${item.id}`}>Ver</Link>
        </Button>
        {canMutate ? (
          <Button
            variant="outline"
            size="sm"
            className="h-8 min-w-0 flex-1 gap-1 px-2 text-[11px]"
            onClick={() => onAddActivity(item.id)}
          >
            <History className="h-3.5 w-3.5" />
            Actividad
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface ColumnProps {
  estado: EstadoLead;
  items: PipelineItem[];
  canMutate: boolean;
  canManageOpportunity: (opportunityId: string) => boolean;
  onEdit: (opportunityId: string) => void;
  onDelete: (opportunityId: string) => void;
  onAddActivity: (opportunityId: string) => void;
}

function PipelineColumn({ estado, items, canMutate, canManageOpportunity, onEdit, onDelete, onAddActivity }: ColumnProps) {
  const totalValor = items.reduce((sum, item) => sum + item.valorPotencial, 0);
  const totalPonderado = items.reduce((sum, item) => sum + item.montoPonderado, 0);

  return (
    <div className="w-[min(86vw,18rem)] min-w-0 flex-none sm:w-[280px]">
      <div className="flex h-[min(78dvh,44rem)] min-h-[30rem] w-full min-w-0 max-w-full flex-col overflow-hidden rounded-lg border bg-muted/40 sm:h-[min(74dvh,42rem)] sm:min-h-[28rem]">
        <div className={`rounded-t-lg p-3 text-white ${estadoColors[estado]}`}>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-sm font-semibold">{estado}</h3>
            <Badge variant="secondary" className="border-0 bg-white/20 text-white">
              {items.length}
            </Badge>
          </div>
          <div className="mt-2 text-xs opacity-90">
            <div className="flex min-w-0 justify-between gap-3">
              <span className="min-w-0 truncate">Valor: ${(totalValor / 1000).toFixed(0)}k</span>
              <span className="min-w-0 truncate text-right">Pond: ${(totalPonderado / 1000).toFixed(0)}k</span>
            </div>
          </div>
        </div>

        <ScrollArea className="min-h-0 min-w-0 flex-1">
          <div className="w-full min-w-0 max-w-full space-y-3 p-3">
            {items.map((item) => (
              <PipelineCard
                key={item.id}
                item={item}
                canMutate={canMutate && canManageOpportunity(item.id)}
                onEdit={onEdit}
                onDelete={onDelete}
                onAddActivity={onAddActivity}
              />
            ))}
            {items.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">Sin oportunidades</div>
            ) : null}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

function PipelineMobileStage({
  estado,
  items,
  canMutate,
  canManageOpportunity,
  onEdit,
  onDelete,
  onAddActivity,
}: ColumnProps) {
  const totalValor = items.reduce((sum, item) => sum + item.valorPotencial, 0);
  const totalPonderado = items.reduce((sum, item) => sum + item.montoPonderado, 0);

  return (
    <section className="overflow-hidden rounded-xl border bg-muted/40">
      <div className={`p-3 text-white ${estadoColors[estado]}`}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <h3 className="min-w-0 truncate text-sm font-semibold">{estado}</h3>
          <Badge variant="secondary" className="border-0 bg-white/20 text-white">
            {items.length}
          </Badge>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs opacity-90">
          <span className="truncate">Valor: ${(totalValor / 1000).toFixed(0)}k</span>
          <span className="truncate text-right">Pond: ${(totalPonderado / 1000).toFixed(0)}k</span>
        </div>
      </div>

      <div className="grid gap-3 p-3">
        {items.map((item) => (
          <PipelineCard
            key={item.id}
            item={item}
            canMutate={canMutate && canManageOpportunity(item.id)}
            onEdit={onEdit}
            onDelete={onDelete}
            onAddActivity={onAddActivity}
          />
        ))}
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed bg-background/70 px-4 py-8 text-center text-sm text-muted-foreground">
            Sin oportunidades en esta etapa.
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function PipelineView() {
  const { canMutate, isAdmin, user } = useAuth();
  const {
    contacts,
    companies,
    opportunities,
    lostOpportunities,
    pipeline,
    upsertOpportunity,
    deleteOpportunity,
    upsertActivity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const [editingOpportunity, setEditingOpportunity] = useState<Oportunidad | null>(null);
  const [activitySeedOpportunity, setActivitySeedOpportunity] = useState<Oportunidad | null>(null);
  const [mobileEstado, setMobileEstado] = useState<EstadoLead>(estadosOrden[0]);
  const prioridades: Array<Prioridad | 'Todos'> = ['Todos', 'A', 'B', 'C'];
  const estados: Array<EstadoLead | 'Todos'> = ['Todos', ...estadosOrden];
  const searchTerm = readStringParam(searchParams.get('q'));
  const filterPrioridad = readEnumParam(searchParams.get('prioridad'), prioridades, 'Todos');
  const filterEstado = readEnumParam(searchParams.get('estado'), estados, 'Todos');
  const filterTiming = readEnumParam(searchParams.get('timing'), timingOptions, 'Todos');
  const filterActividad = readEnumParam(searchParams.get('actividad'), activityOptions, 'Todas');
  const lostView = searchParams.get('vista') === 'perdidas';
  const [pipelineNow] = useState(() => new Date());
  const boardPipeline = useMemo(
    () => buildPipelineData(opportunities, pipelineNow),
    [opportunities, pipelineNow]
  );

  const filteredPipeline = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();
    const getDaysSinceLastActivity = (date: string | null) => {
      if (!date) {
        return null;
      }

      return Math.max(
        0,
        Math.ceil((new Date().getTime() - new Date(`${date}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24))
      );
    };

    return boardPipeline.filter((item) => {
      const matchesSearch =
        item.empresa.toLowerCase().includes(normalizedSearch) ||
        item.contacto.toLowerCase().includes(normalizedSearch) ||
        item.titulo.toLowerCase().includes(normalizedSearch) ||
        item.proximaAccion.toLowerCase().includes(normalizedSearch);
      const matchesPrioridad =
        filterPrioridad === 'Todos' || item.prioridad === filterPrioridad;
      const matchesEstado = filterEstado === 'Todos' || item.estado === filterEstado;
      const matchesTiming =
        filterTiming === 'Todos' ||
        (filterTiming === 'Vencidas' && item.diasParaProximaAccion < 0) ||
        (filterTiming === 'Hoy' && item.diasParaProximaAccion === 0) ||
        (filterTiming === 'Proximas' &&
          item.diasParaProximaAccion > 0 &&
          item.diasParaProximaAccion <= 7);
      const daysSinceLastActivity = getDaysSinceLastActivity(item.ultimaActividad);
      const matchesActividad =
        filterActividad === 'Todas' ||
        (filterActividad === 'Sin actividad' && daysSinceLastActivity === null) ||
        (filterActividad === 'Sin actividad reciente' &&
          (daysSinceLastActivity === null || daysSinceLastActivity > 7)) ||
        (filterActividad === 'Actividad reciente' &&
          daysSinceLastActivity !== null &&
          daysSinceLastActivity <= 7);

      return matchesSearch && matchesPrioridad && matchesEstado && matchesTiming && matchesActividad;
    });
  }, [boardPipeline, filterActividad, filterEstado, filterPrioridad, filterTiming, searchTerm]);
  const filteredLostOpportunities = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();

    return lostOpportunities.filter((opportunity) =>
      normalizedSearch.length === 0 ||
      opportunity.empresa.toLowerCase().includes(normalizedSearch) ||
      opportunity.contacto.toLowerCase().includes(normalizedSearch) ||
      opportunity.titulo.toLowerCase().includes(normalizedSearch) ||
      (opportunity.lostReason ?? '').toLowerCase().includes(normalizedSearch)
    );
  }, [lostOpportunities, searchTerm]);

  const totalValor = filteredPipeline.reduce((sum, item) => sum + item.valorPotencial, 0);
  const manageableOpportunityIds = useMemo(
    () =>
      new Set(
        opportunities
          .filter((opportunity) => isAdmin || opportunity.ownerUserId === user?.id)
          .map((opportunity) => opportunity.id)
      ),
    [isAdmin, opportunities, user?.id]
  );
  const canManageOpportunity = (opportunityId: string) =>
    manageableOpportunityIds.has(opportunityId);
  const activeFilters =
    Number(searchTerm.length > 0) +
    Number(filterPrioridad !== 'Todos') +
    Number(filterEstado !== 'Todos') +
    Number(filterTiming !== 'Todos') +
    Number(filterActividad !== 'Todas');
  const selectedMobileEstado = filterEstado !== 'Todos' ? filterEstado : mobileEstado;
  const selectedMobileItems = filteredPipeline.filter(
    (item) => item.estado === selectedMobileEstado
  );
  const quickCounts = useMemo(
    () => {
      const getDaysSinceLastActivity = (date: string | null) => {
        if (!date) {
          return null;
        }

        return Math.max(
          0,
          Math.ceil((new Date().getTime() - new Date(`${date}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24))
        );
      };

      return {
      vencidas: pipeline.filter((item) => item.diasParaProximaAccion < 0).length,
      hoy: pipeline.filter((item) => item.diasParaProximaAccion === 0).length,
      proximas: pipeline.filter(
        (item) => item.diasParaProximaAccion > 0 && item.diasParaProximaAccion <= 7
      ).length,
      alta: pipeline.filter((item) => item.prioridad === 'A').length,
      frias: pipeline.filter((item) => {
        const daysSinceLastActivity = getDaysSinceLastActivity(item.ultimaActividad);
        return daysSinceLastActivity === null || daysSinceLastActivity > 7;
      }).length,
    };
    },
    [pipeline]
  );

  const applyQuickFilters = (updates: Record<string, string>) => {
    setSearchParams(
      updateSearchParams(searchParams, {
        q: searchTerm,
        prioridad: filterPrioridad === 'Todos' ? '' : filterPrioridad,
        estado: filterEstado === 'Todos' ? '' : filterEstado,
        timing: filterTiming === 'Todos' ? '' : filterTiming,
        actividad: filterActividad === 'Todas' ? '' : filterActividad,
        ...updates,
      }),
      { replace: true }
    );
  };

  const openCreateDialog = () => {
    setEditingOpportunity(null);
    setDialogOpen(true);
  };

  const openEditDialog = (opportunityId: string) => {
    if (!canManageOpportunity(opportunityId)) {
      return;
    }

    const opportunity = opportunities.find((item) => item.id === opportunityId) ?? null;
    setEditingOpportunity(opportunity);
    setDialogOpen(true);
  };

  const handleDelete = (opportunityId: string) => {
    if (!canMutate || !canManageOpportunity(opportunityId)) {
      return;
    }

    const opportunity = opportunities.find((item) => item.id === opportunityId);

    if (!opportunity) {
      return;
    }

    if (!window.confirm(`Eliminar la oportunidad ${opportunity.titulo}?`)) {
      return;
    }

    deleteOpportunity(opportunityId);
  };

  const openActivityDialog = (opportunityId: string) => {
    if (!canMutate || !canManageOpportunity(opportunityId)) {
      return;
    }

    const opportunity = opportunities.find((item) => item.id === opportunityId) ?? null;

    if (!opportunity) {
      return;
    }

    setActivitySeedOpportunity(opportunity);
    setActivityDialogOpen(true);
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
        icon={<Target className="h-5 w-5" />}
        title="Pipeline de ventas"
        description="Oportunidades por etapa."
        searchValue={searchTerm}
        searchPlaceholder="Buscar empresa, contacto o título..."
        onSearchChange={(value) =>
          setSearchParams(
            updateSearchParams(searchParams, {
              q: value,
              prioridad: filterPrioridad === 'Todos' ? '' : filterPrioridad,
              estado: filterEstado === 'Todos' ? '' : filterEstado,
              timing: filterTiming === 'Todos' ? '' : filterTiming,
              actividad: filterActividad === 'Todas' ? '' : filterActividad,
            }),
            { replace: true }
          )
        }
        activeFilters={activeFilters}
        onClearFilters={() => setSearchParams(new URLSearchParams(), { replace: true })}
        summary={
          lostView
            ? `${filteredLostOpportunities.length} oportunidades perdidas`
            : `${filteredPipeline.length} oportunidades · $${totalValor.toLocaleString()} potenciales · ${quickCounts.frias} sin actividad reciente`
        }
        actions={
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              variant={lostView ? 'default' : 'outline'}
              className="gap-2"
              onClick={() =>
                setSearchParams(
                  updateSearchParams(searchParams, { vista: lostView ? '' : 'perdidas' }),
                  { replace: true }
                )
              }
            >
              Oportunidades perdidas
              <Badge variant="secondary">{lostOpportunities.length}</Badge>
            </Button>
            {canMutate ? (
              <Button className="gap-2" onClick={openCreateDialog}>
                <Plus className="h-4 w-4" />
                Nueva oportunidad
              </Button>
            ) : null}
          </div>
        }
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm">
              <Filter className="h-4 w-4" />
              Prioridad: {filterPrioridad}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              onClick={() =>
                setSearchParams(
                    updateSearchParams(searchParams, {
                      q: searchTerm,
                      prioridad: '',
                      estado: filterEstado === 'Todos' ? '' : filterEstado,
                      timing: filterTiming === 'Todos' ? '' : filterTiming,
                      actividad: filterActividad === 'Todas' ? '' : filterActividad,
                    }),
                  { replace: true }
                )
              }
            >
              Todas
            </DropdownMenuItem>
            {prioridades.map((prioridad) => (
              prioridad === 'Todos' ? null : (
              <DropdownMenuItem
                key={prioridad}
                onClick={() =>
                  setSearchParams(
                    updateSearchParams(searchParams, {
                      q: searchTerm,
                      prioridad,
                      estado: filterEstado === 'Todos' ? '' : filterEstado,
                      timing: filterTiming === 'Todos' ? '' : filterTiming,
                      actividad: filterActividad === 'Todas' ? '' : filterActividad,
                    }),
                    { replace: true }
                  )
                }
              >
                {prioridad}
              </DropdownMenuItem>
              )
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm">
              <Filter className="h-4 w-4" />
              Estado: {filterEstado}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {estados.map((estado) => (
              <DropdownMenuItem
                key={estado}
                onClick={() =>
                  setSearchParams(
                    updateSearchParams(searchParams, {
                      q: searchTerm,
                      prioridad: filterPrioridad === 'Todos' ? '' : filterPrioridad,
                      estado: estado === 'Todos' ? '' : estado,
                      timing: filterTiming === 'Todos' ? '' : filterTiming,
                      actividad: filterActividad === 'Todas' ? '' : filterActividad,
                    }),
                    { replace: true }
                  )
                }
              >
                {estado}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm">
              <Filter className="h-4 w-4" />
              Timing: {filterTiming}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {timingOptions.map((timing) => (
              <DropdownMenuItem
                key={timing}
                onClick={() =>
                  setSearchParams(
                    updateSearchParams(searchParams, {
                      q: searchTerm,
                      prioridad: filterPrioridad === 'Todos' ? '' : filterPrioridad,
                      estado: filterEstado === 'Todos' ? '' : filterEstado,
                      timing: timing === 'Todos' ? '' : timing,
                      actividad: filterActividad === 'Todas' ? '' : filterActividad,
                    }),
                    { replace: true }
                  )
                }
              >
                {timing}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm">
              <History className="h-4 w-4" />
              Actividad: {filterActividad}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {activityOptions.map((actividad) => (
              <DropdownMenuItem
                key={actividad}
                onClick={() =>
                  setSearchParams(
                    updateSearchParams(searchParams, {
                      q: searchTerm,
                      prioridad: filterPrioridad === 'Todos' ? '' : filterPrioridad,
                      estado: filterEstado === 'Todos' ? '' : filterEstado,
                      timing: filterTiming === 'Todos' ? '' : filterTiming,
                      actividad: actividad === 'Todas' ? '' : actividad,
                    }),
                    { replace: true }
                  )
                }
              >
                {actividad}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ViewToolbar>

      {lostView ? (
        <div className="grid gap-3">
          {filteredLostOpportunities.map((opportunity) => (
            <div key={opportunity.id} className="rounded-2xl border bg-card p-4 shadow-sm">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">Perdida</Badge>
                    {opportunity.lostReason ? (
                      <Badge variant="secondary">{opportunity.lostReason}</Badge>
                    ) : null}
                  </div>
                  <Link
                    to={`/oportunidades/${opportunity.id}`}
                    className="mt-2 block text-base font-semibold text-primary hover:underline"
                  >
                    {opportunity.titulo}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {opportunity.empresa} · {opportunity.contacto} · {opportunity.responsable}
                  </p>
                  {opportunity.lostNotes ? (
                    <p className="mt-2 text-sm text-muted-foreground">{opportunity.lostNotes}</p>
                  ) : null}
                </div>
                <div className="text-sm text-muted-foreground">
                  {opportunity.lostAt
                    ? formatDateOnly(opportunity.lostAt)
                    : 'Sin fecha'}
                </div>
              </div>
            </div>
          ))}
          {filteredLostOpportunities.length === 0 ? (
            <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
              No hay oportunidades perdidas para los filtros actuales.
            </div>
          ) : null}
        </div>
      ) : (
        <>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [&>*]:shrink-0 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
        <Button
          variant={filterTiming === 'Vencidas' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() =>
            applyQuickFilters({ timing: filterTiming === 'Vencidas' ? '' : 'Vencidas' })
          }
        >
          <Calendar className="h-4 w-4" />
          Vencidas
          <Badge variant="secondary" className="ml-1">
            {quickCounts.vencidas}
          </Badge>
        </Button>
        <Button
          variant={filterTiming === 'Hoy' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() => applyQuickFilters({ timing: filterTiming === 'Hoy' ? '' : 'Hoy' })}
        >
          <Calendar className="h-4 w-4" />
          Hoy
          <Badge variant="secondary" className="ml-1">
            {quickCounts.hoy}
          </Badge>
        </Button>
        <Button
          variant={filterTiming === 'Proximas' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() =>
            applyQuickFilters({ timing: filterTiming === 'Proximas' ? '' : 'Proximas' })
          }
        >
          <Calendar className="h-4 w-4" />
          Próximos 7 días
          <Badge variant="secondary" className="ml-1">
            {quickCounts.proximas}
          </Badge>
        </Button>
        <Button
          variant={filterPrioridad === 'A' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() =>
            applyQuickFilters({ prioridad: filterPrioridad === 'A' ? '' : 'A' })
          }
        >
          <TrendingUp className="h-4 w-4" />
          Prioridad Alta
          <Badge variant="secondary" className="ml-1">
            {quickCounts.alta}
          </Badge>
        </Button>
        <Button
          variant={filterActividad === 'Sin actividad reciente' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() =>
            applyQuickFilters({
              actividad:
                filterActividad === 'Sin actividad reciente' ? '' : 'Sin actividad reciente',
            })
          }
        >
          <History className="h-4 w-4" />
          Sin actividad reciente
          <Badge variant="secondary" className="ml-1">
            {quickCounts.frias}
          </Badge>
        </Button>
      </div>

      <div className="grid gap-3 md:hidden">
        <div className="rounded-xl border bg-card p-3">
          <label className="text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
            Etapa visible
          </label>
          <Select
            value={selectedMobileEstado}
            onValueChange={(value) => {
              const nextEstado = value as EstadoLead;
              setMobileEstado(nextEstado);

              if (filterEstado !== 'Todos') {
                applyQuickFilters({ estado: nextEstado });
              }
            }}
          >
            <SelectTrigger className="mt-2 w-full">
              <SelectValue placeholder="Seleccionar etapa" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {estadosOrden.map((estado) => (
                  <SelectItem key={estado} value={estado}>
                    {estado} ({filteredPipeline.filter((item) => item.estado === estado).length})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <PipelineMobileStage
          estado={selectedMobileEstado}
          items={selectedMobileItems}
          canMutate={canMutate}
          canManageOpportunity={canManageOpportunity}
          onEdit={openEditDialog}
          onDelete={handleDelete}
          onAddActivity={openActivityDialog}
        />
      </div>

      <ScrollArea className="hidden w-full md:block">
        <div className="flex min-w-0 gap-4 pb-4">
          {estadosOrden.map((estado) => (
              <PipelineColumn
                key={estado}
                estado={estado}
                items={filteredPipeline.filter((item) => item.estado === estado)}
                canMutate={canMutate}
                canManageOpportunity={canManageOpportunity}
                onEdit={openEditDialog}
                onDelete={handleDelete}
                onAddActivity={openActivityDialog}
            />
          ))}
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
        </>
      )}

      {canMutate && dialogOpen ? (
        <OpportunityFormDialog
          open={dialogOpen}
          opportunity={editingOpportunity}
          contacts={contacts}
          onOpenChange={setDialogOpen}
          onSave={upsertOpportunity}
        />
      ) : null}
      {canMutate && activityDialogOpen ? (
        <ActivityFormDialog
          open={activityDialogOpen}
          companies={companies}
          contacts={contacts}
          opportunities={opportunities}
          initialCompanyName={activitySeedOpportunity?.empresa ?? null}
          initialContactId={activitySeedOpportunity?.contactId ?? null}
          initialOpportunityId={activitySeedOpportunity?.id ?? null}
          onOpenChange={setActivityDialogOpen}
          onSave={upsertActivity}
        />
      ) : null}
    </div>
  );
}
