import { Fragment, startTransition, useDeferredValue, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Building2, Calendar, MoreHorizontal, Pencil, Plus, Tag, Trash2, User } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ContactFormDialog } from '@/components/contacts/ContactFormDialog';
import { OpportunityFormDialog } from '@/components/pipeline/OpportunityFormDialog';
import { RemoteStateAlert } from '@/components/RemoteStateAlert';
import { ViewToolbar } from '@/components/ViewToolbar';
import { estadoColors, prioridadColors } from '@/data/crmData';
import { useAuth } from '@/lib/auth';
import { getContactWarnings } from '@/lib/crm-rules';
import { useCrm } from '@/lib/crm-store';
import { formatDateInputValue, formatDateOnly } from '@/lib/date-utils';
import { formatLocationParts } from '@/lib/location';
import { readEnumParam, updateSearchParams } from '@/lib/search-params';
import { cn } from '@/lib/utils';
import { formatTipoCuenta } from '@/types/crm';
import type {
  Contacto,
  Empresa,
  EstadoRelacion,
  PotencialCuenta,
  Prioridad,
  TipoCuenta,
} from '@/types/crm';

type AccionFilter = 'Todas' | 'Vencidas' | 'Hoy' | 'Proximas';

const prioridades: Array<Prioridad | 'Todas'> = ['Todas', 'A', 'B', 'C'];
const potenciales: Array<PotencialCuenta | 'Todos'> = ['Todos', 'Alto', 'Medio', 'Bajo'];
const tiposCuenta: Array<TipoCuenta | 'Todos'> = ['Todos', 'Cliente', 'Excliente', 'Prospecto'];
const acciones: AccionFilter[] = ['Todas', 'Vencidas', 'Hoy', 'Proximas'];
const accionLabels: Record<AccionFilter, string> = {
  Todas: 'Todas',
  Vencidas: 'Vencidas',
  Hoy: 'Hoy',
  Proximas: 'Próx. 7 días',
};
const estadosRelacion: Array<EstadoRelacion | 'Todos'> = [
  'Todos',
  'Activo',
  'Dormido',
  'En desarrollo',
  'Sin gestionar',
];

const smartViews = [
  {
    key: 'sin-gestionar',
    label: 'Sin gestionar',
    filters: {
      estadoRelacion: 'Sin gestionar',
      tipoCuenta: '',
      prioridad: '',
      potencial: '',
      q: '',
    },
  },
  {
    key: 'dormidos',
    label: 'Dormidos',
    filters: {
      estadoRelacion: 'Dormido',
      tipoCuenta: '',
      prioridad: '',
      potencial: '',
      q: '',
    },
  },
  {
    key: 'potenciales-calientes',
    label: 'Potenciales clientes',
    filters: {
      estadoRelacion: 'En desarrollo',
      tipoCuenta: 'Prospecto',
      prioridad: 'A',
      potencial: '',
      q: '',
    },
  },
  {
    key: 'clientes-activos',
    label: 'Clientes activos',
    filters: {
      estadoRelacion: 'Activo',
      tipoCuenta: 'Cliente',
      prioridad: '',
      potencial: '',
      q: '',
    },
  },
  {
    key: 'alto-potencial',
    label: 'Alto potencial',
    filters: {
      estadoRelacion: '',
      tipoCuenta: '',
      prioridad: '',
      potencial: 'Alto',
      q: '',
    },
  },
] as const;
const COMPANIES_PER_PAGE = 30;

type DeleteTarget =
  | {
      kind: 'contact';
      id: string;
      name: string;
      companyName: string;
    }
  | {
      kind: 'company';
      name: string;
      contactCount: number;
      opportunityCount: number;
      activityCount: number;
    };

function FilterButton({
  label,
  value,
  defaultValue,
  options,
  onSelect,
  icon,
  getOptionLabel,
  triggerClassName,
  contentClassName,
}: {
  label: string;
  value: string;
  defaultValue: string;
  options: readonly string[];
  onSelect: (nextValue: string) => void;
  icon: React.ReactNode;
  getOptionLabel?: (option: string) => string;
  triggerClassName?: string;
  contentClassName?: string;
}) {
  const isActive = value !== defaultValue;
  const displayValue = getOptionLabel?.(value) ?? value;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={isActive ? 'default' : 'outline'}
          className={cn('h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm', triggerClassName)}
        >
          <span className="hidden sm:inline-flex">{icon}</span>
          <span className="truncate">
            {label}: {displayValue}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className={contentClassName}>
        {options.map((option) => (
          <DropdownMenuItem
            key={option}
            onClick={() => onSelect(option === value ? defaultValue : option)}
          >
            {getOptionLabel?.(option) ?? option}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatDate(value: string | null) {
  return formatDateOnly(value);
}

function buildCompanyWarnings(contacts: Contacto[]) {
  return Array.from(new Set(contacts.flatMap((contact) => getContactWarnings(contact)))).slice(0, 2);
}

function addDaysIso(dateIso: string, days: number) {
  const date = new Date(`${dateIso}T00:00:00`);
  date.setDate(date.getDate() + days);
  return formatDateInputValue(date);
}

function contactCountLabel(visibleCount: number, totalCount: number) {
  const suffix = totalCount === 1 ? '' : 's';

  if (visibleCount === totalCount) {
    return `${totalCount} contacto${suffix}`;
  }

  return `${visibleCount} de ${totalCount} contactos`;
}

function isInteractiveRowTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        'a, button, input, select, textarea, [role="button"], [role="menuitem"], [data-no-row-toggle]'
      )
    )
  );
}

function matchesActionFilter(
  contact: Contacto,
  actionFilter: AccionFilter,
  todayIso: string,
  weekAheadIso: string
) {
  if (actionFilter === 'Todas') {
    return true;
  }

  if (!contact.fechaProximaAccion) {
    return false;
  }

  if (actionFilter === 'Vencidas') {
    return contact.fechaProximaAccion < todayIso;
  }

  if (actionFilter === 'Hoy') {
    return contact.fechaProximaAccion === todayIso;
  }

  return contact.fechaProximaAccion > todayIso && contact.fechaProximaAccion <= weekAheadIso;
}

function matchesContactFilters(
  contact: Contacto,
  companyClasificacion: string | null,
  normalizedSearch: string,
  filterPrioridad: Prioridad | 'Todas',
  filterPotencial: PotencialCuenta | 'Todos',
  filterTipoCuenta: TipoCuenta | 'Todos',
  filterEstadoRelacion: EstadoRelacion | 'Todos',
  filterClasificacion: string,
  filterAccion: AccionFilter,
  filterResponsable: string,
  todayIso: string,
  weekAheadIso: string,
  coverageFilter: string | null,
  listFilter: string | null,
  opportunityCount: number
) {
  const warnings = getContactWarnings(contact);
  const matchesSearch = [
    contact.empresa,
    contact.contacto,
    contact.email,
    contact.industria,
    contact.subindustria,
    contact.provincia,
    contact.ciudad,
    contact.responsable,
  ]
    .join(' ')
    .toLowerCase()
    .includes(normalizedSearch);
  const matchesPrioridad = filterPrioridad === 'Todas' || contact.prioridad === filterPrioridad;
  const matchesPotencial = filterPotencial === 'Todos' || contact.potencial === filterPotencial;
  const matchesTipoCuenta = filterTipoCuenta === 'Todos' || contact.tipoCuenta === filterTipoCuenta;
  const matchesEstadoRelacion =
    filterEstadoRelacion === 'Todos' || contact.estadoRelacion === filterEstadoRelacion;
  const matchesClasificacion =
    filterClasificacion === 'Todas' ||
    companyClasificacion === filterClasificacion ||
    contact.segmento === filterClasificacion ||
    contact.industria === filterClasificacion;
  const matchesResponsable = filterResponsable === 'Todos' || contact.responsable === filterResponsable;
  const matchesAction = matchesActionFilter(contact, filterAccion, todayIso, weekAheadIso);
  const matchesCoverage =
    coverageFilter === 'Con oportunidad'
      ? opportunityCount > 0
      : coverageFilter === 'Sin oportunidad'
        ? opportunityCount === 0
        : true;
  const matchesList = listFilter === 'con-alertas' ? warnings.length > 0 : true;

  return (
    matchesSearch &&
    matchesPrioridad &&
    matchesPotencial &&
    matchesTipoCuenta &&
    matchesEstadoRelacion &&
    matchesClasificacion &&
    matchesResponsable &&
    matchesAction &&
    matchesCoverage &&
    matchesList
  );
}

function formatCompanyLocation(company: Empresa) {
  return formatLocationParts(company.provincia, company.ciudad) || 'Sin ubicación';
}

export function ContactsView() {
  const { canMutate, isAdmin } = useAuth();
  const {
    contacts,
    companies,
    opportunities,
    upsertContact,
    deleteContact,
    deleteCompany,
    upsertOpportunity,
    isLoading,
    isMutating,
    error,
    reload,
  } = useCrm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'contact' | 'company'>('contact');
  const [editingContact, setEditingContact] = useState<Contacto | null>(null);
  const [initialCompanyName, setInitialCompanyName] = useState<string | null>(null);
  const [opportunityDialogOpen, setOpportunityDialogOpen] = useState(false);
  const [opportunitySeedContact, setOpportunitySeedContact] = useState<Contacto | null>(null);
  const [todayIso] = useState(() => formatDateInputValue());
  const [expandedCompanies, setExpandedCompanies] = useState<Set<string>>(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const pageTopRef = useRef<HTMLDivElement | null>(null);

  const searchTerm = searchParams.get('q') ?? '';
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const filterPrioridad = readEnumParam(searchParams.get('prioridad'), prioridades, 'Todas');
  const filterPotencial = readEnumParam(searchParams.get('potencial'), potenciales, 'Todos');
  const filterTipoCuenta = readEnumParam(searchParams.get('tipoCuenta'), tiposCuenta, 'Todos');
  const filterAccion = readEnumParam(searchParams.get('accion'), acciones, 'Todas');
  const filterResponsable = searchParams.get('responsable')?.trim() || 'Todos';
  const filterClasificacion = searchParams.get('clasificacion')?.trim() || 'Todas';
  const coverageFilter = searchParams.get('cobertura');
  const listFilter = searchParams.get('lista');
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const filterEstadoRelacion = readEnumParam(
    searchParams.get('estadoRelacion'),
    estadosRelacion,
    'Todos'
  );
  const weekAheadIso = useMemo(() => addDaysIso(todayIso, 7), [todayIso]);
  const responsableOptions = useMemo(
    () => [
      'Todos',
      ...Array.from(
        new Set(
          contacts
            .map((contact) => contact.responsable.trim())
            .filter((responsable) => responsable.length > 0)
        )
      ).sort((left, right) => left.localeCompare(right, 'es')),
    ],
    [contacts]
  );
  const clasificacionOptions = useMemo(
    () => [
      'Todas',
      ...Array.from(
        new Set(
          companies
            .map((company) => company.segmento.trim())
            .concat(
              contacts.flatMap((contact) => [
                contact.segmento.trim(),
                contact.industria.trim(),
              ])
            )
            .filter((segmento) => segmento.length > 0)
        )
      ).sort((left, right) => left.localeCompare(right, 'es')),
    ],
    [companies, contacts]
  );

  const contactMap = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts]
  );
  const companyMap = useMemo(
    () => new Map(companies.map((company) => [company.empresa, company])),
    [companies]
  );
  const opportunityCountByContactId = useMemo(() => {
    const counts = new Map<string, number>();

    for (const opportunity of opportunities) {
      counts.set(opportunity.contactId, (counts.get(opportunity.contactId) ?? 0) + 1);
    }

    return counts;
  }, [opportunities]);
  const opportunityCountByCompany = useMemo(() => {
    const counts = new Map<string, number>();

    for (const opportunity of opportunities) {
      counts.set(opportunity.empresa, (counts.get(opportunity.empresa) ?? 0) + 1);
    }

    return counts;
  }, [opportunities]);

  const filteredContactsByCompany = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.trim().toLowerCase();
    const grouped = new Map<string, Contacto[]>();

    for (const contact of contacts) {
      const opportunityCount = opportunityCountByContactId.get(contact.id) ?? 0;
      const companyClasificacion = companyMap.get(contact.empresa)?.segmento ?? null;

      if (
        matchesContactFilters(
          contact,
          companyClasificacion,
          normalizedSearch,
          filterPrioridad,
          filterPotencial,
          filterTipoCuenta,
          filterEstadoRelacion,
          filterClasificacion,
          filterAccion,
          filterResponsable,
          todayIso,
          weekAheadIso,
          coverageFilter,
          listFilter,
          opportunityCount
        )
      ) {
        const current = grouped.get(contact.empresa) ?? [];
        current.push(contact);
        grouped.set(contact.empresa, current);
      }
    }

    for (const group of grouped.values()) {
      group.sort((left, right) => left.contacto.localeCompare(right.contacto, 'es'));
    }

    return grouped;
  }, [
    companyMap,
    contacts,
    coverageFilter,
    deferredSearchTerm,
    filterAccion,
    filterClasificacion,
    filterEstadoRelacion,
    filterPotencial,
    filterPrioridad,
    filterResponsable,
    filterTipoCuenta,
    listFilter,
    opportunityCountByContactId,
    todayIso,
    weekAheadIso,
  ]);
  const filteredCompanies = useMemo(
    () => companies.filter((company) => filteredContactsByCompany.has(company.empresa)),
    [companies, filteredContactsByCompany]
  );

  const visibleContactsCount = useMemo(
    () =>
      filteredCompanies.reduce(
        (sum, company) => sum + (filteredContactsByCompany.get(company.empresa)?.length ?? 0),
        0
      ),
    [filteredCompanies, filteredContactsByCompany]
  );
  const totalPages = Math.max(1, Math.ceil(filteredCompanies.length / COMPANIES_PER_PAGE));
  const currentPage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.min(parsedPage, totalPages) : 1;
  const paginatedCompanies = useMemo(() => {
    const startIndex = (currentPage - 1) * COMPANIES_PER_PAGE;
    return filteredCompanies.slice(startIndex, startIndex + COMPANIES_PER_PAGE);
  }, [currentPage, filteredCompanies]);
  const paginatedContactsCount = useMemo(
    () =>
      paginatedCompanies.reduce(
        (sum, company) => sum + (filteredContactsByCompany.get(company.empresa)?.length ?? 0),
        0
      ),
    [filteredContactsByCompany, paginatedCompanies]
  );

  const activeFilters =
    Number(searchTerm.trim().length > 0) +
    Number(filterPrioridad !== 'Todas') +
    Number(filterPotencial !== 'Todos') +
    Number(filterTipoCuenta !== 'Todos') +
    Number(filterEstadoRelacion !== 'Todos') +
    Number(filterClasificacion !== 'Todas') +
    Number(filterAccion !== 'Todas') +
    Number(filterResponsable !== 'Todos') +
    Number(Boolean(coverageFilter)) +
    Number(Boolean(listFilter));

  const isSmartViewActive = (view: (typeof smartViews)[number]) =>
    searchTerm === view.filters.q &&
    (filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion) === view.filters.estadoRelacion &&
    (filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta) === view.filters.tipoCuenta &&
    (filterPrioridad === 'Todas' ? '' : filterPrioridad) === view.filters.prioridad &&
    (filterPotencial === 'Todos' ? '' : filterPotencial) === view.filters.potencial &&
    filterAccion === 'Todas' &&
    filterResponsable === 'Todos' &&
    filterClasificacion === 'Todas' &&
    !coverageFilter &&
    !listFilter;

  const setFilters = (updates: Record<string, string>) => {
    startTransition(() => {
      setSearchParams(updateSearchParams(searchParams, { ...updates, page: '' }), { replace: true });
    });
  };
  const scrollToPageTop = () => {
    window.requestAnimationFrame(() => {
      const scrollContainer = pageTopRef.current?.closest('main');

      if (scrollContainer instanceof HTMLElement) {
        scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      pageTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const setPage = (page: number, options?: { scrollToTop?: boolean }) => {
    startTransition(() => {
      setSearchParams(
        updateSearchParams(searchParams, { page: page <= 1 ? '' : String(page) }),
        { replace: true }
      );
    });

    if (options?.scrollToTop) {
      scrollToPageTop();
    }
  };
  const toggleCompanyExpansion = (companyName: string) => {
    setExpandedCompanies((current) => {
      const next = new Set(current);

      if (next.has(companyName)) {
        next.delete(companyName);
      } else {
        next.add(companyName);
      }

      return next;
    });
  };
  const requestContactDelete = (contact: Contacto) => {
    setDeleteTarget({
      kind: 'contact',
      id: contact.id,
      name: contact.contacto,
      companyName: contact.empresa,
    });
  };
  const requestCompanyDelete = (company: Empresa) => {
    setDeleteTarget({
      kind: 'company',
      name: company.empresa,
      contactCount: company.contactCount,
      opportunityCount: opportunityCountByCompany.get(company.empresa) ?? 0,
      activityCount: company.activityCount,
    });
  };
  const confirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }

    if (deleteTarget.kind === 'contact') {
      await deleteContact(deleteTarget.id);
    } else {
      await deleteCompany(deleteTarget.name);
    }

    setDeleteTarget(null);
  };

  const openCreateDialog = () => {
    setDialogMode('contact');
    setEditingContact(null);
    setInitialCompanyName(null);
    setDialogOpen(true);
  };

  const openCreateContactForCompany = (company: Empresa) => {
    setDialogMode('contact');
    setEditingContact(null);
    setInitialCompanyName(company.empresa);
    setDialogOpen(true);
  };

  const openEditCompanyDialog = (company: Empresa) => {
    setDialogMode('company');
    setEditingContact(contactMap.get(company.primaryContactId) ?? null);
    setInitialCompanyName(company.empresa);
    setDialogOpen(true);
  };

  const openCreateOpportunityDialog = (company: Empresa) => {
    const seedContact = contactMap.get(company.primaryContactId) ?? null;
    setOpportunitySeedContact(seedContact);
    setOpportunityDialogOpen(true);
  };

  const renderPaginationControls = (position: 'top' | 'bottom') => (
    <div className="flex flex-col gap-2 rounded-xl border bg-background/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm text-muted-foreground">
        Página {currentPage} de {totalPages} · 30 empresas por hoja
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setPage(currentPage - 1, { scrollToTop: position === 'bottom' })}
          disabled={currentPage <= 1}
        >
          Anterior
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setPage(currentPage + 1, { scrollToTop: position === 'bottom' })}
          disabled={currentPage >= totalPages}
        >
          Siguiente
        </Button>
      </div>
    </div>
  );

  return (
    <div ref={pageTopRef} className="space-y-4">
      <RemoteStateAlert
        isLoading={isLoading}
        isMutating={isMutating}
        error={error}
        onRetry={reload}
      />

      <ViewToolbar
        icon={<Building2 className="h-5 w-5" />}
        title="Contactos"
        description="Empresas y contactos."
        searchValue={searchTerm}
        searchPlaceholder="Buscar empresa, contacto, industria, responsable..."
        onSearchChange={(value) =>
          setFilters({
            q: value,
            prioridad: filterPrioridad === 'Todas' ? '' : filterPrioridad,
            potencial: filterPotencial === 'Todos' ? '' : filterPotencial,
            tipoCuenta: filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta,
            estadoRelacion: filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion,
          })
        }
        activeFilters={activeFilters}
        onClearFilters={() =>
          startTransition(() => {
            setSearchParams(new URLSearchParams(), { replace: true });
          })
        }
        summary={`${filteredCompanies.length} empresas · ${visibleContactsCount} contactos · ${paginatedContactsCount} en esta página`}
        actions={
          canMutate ? (
            <Button className="gap-2" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" />
              Nuevo contacto
            </Button>
          ) : null
        }
      >
        <div className="flex w-full flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {smartViews.map((view) => {
              const isActive = isSmartViewActive(view);

              return (
                <Button
                  key={view.key}
                  type="button"
                  variant={isActive ? 'default' : 'outline'}
                  size="sm"
                  onClick={() =>
                    startTransition(() => {
                      setSearchParams(
                        isActive
                          ? new URLSearchParams()
                          : updateSearchParams(new URLSearchParams(), { ...view.filters, page: '' }),
                        { replace: true }
                      );
                    })
                  }
                >
                  {view.label}
                </Button>
              );
            })}
            <Button
              type="button"
              variant={listFilter === 'con-alertas' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilters({ lista: listFilter === 'con-alertas' ? '' : 'con-alertas' })}
            >
              Con alertas
            </Button>
            <Button
              type="button"
              variant={filterAccion === 'Vencidas' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilters({ accion: filterAccion === 'Vencidas' ? '' : 'Vencidas' })}
            >
              Acciones vencidas
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <FilterButton
              label="Clasificación"
              value={filterClasificacion}
              defaultValue="Todas"
              options={clasificacionOptions}
              icon={<Tag className="h-4 w-4" />}
              triggerClassName="max-w-full sm:max-w-[260px]"
              contentClassName="max-h-[13rem] overflow-y-auto"
              onSelect={(clasificacion) =>
                setFilters({ clasificacion: clasificacion === 'Todas' ? '' : clasificacion })
              }
            />
            <FilterButton
              label="Tipo"
              value={filterTipoCuenta}
              defaultValue="Todos"
              options={tiposCuenta}
              icon={<Building2 className="h-4 w-4" />}
              getOptionLabel={(option) => formatTipoCuenta(option as TipoCuenta | 'Todos')}
              onSelect={(tipoCuenta) =>
                setFilters({
                  q: searchTerm,
                  prioridad: filterPrioridad === 'Todas' ? '' : filterPrioridad,
                  potencial: filterPotencial === 'Todos' ? '' : filterPotencial,
                  tipoCuenta: tipoCuenta === 'Todos' ? '' : tipoCuenta,
                  estadoRelacion: filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion,
                })
              }
            />
            <FilterButton
              label="Relación"
              value={filterEstadoRelacion}
              defaultValue="Todos"
              options={estadosRelacion}
              icon={<AlertCircle className="h-4 w-4" />}
              onSelect={(estadoRelacion) =>
                setFilters({
                  q: searchTerm,
                  prioridad: filterPrioridad === 'Todas' ? '' : filterPrioridad,
                  potencial: filterPotencial === 'Todos' ? '' : filterPotencial,
                  tipoCuenta: filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta,
                  estadoRelacion: estadoRelacion === 'Todos' ? '' : estadoRelacion,
                })
              }
            />
            <FilterButton
              label="Potencial cuenta"
              value={filterPotencial}
              defaultValue="Todos"
              options={potenciales}
              icon={<Tag className="h-4 w-4" />}
              onSelect={(potencial) =>
                setFilters({
                  q: searchTerm,
                  prioridad: filterPrioridad === 'Todas' ? '' : filterPrioridad,
                  potencial: potencial === 'Todos' ? '' : potencial,
                  tipoCuenta: filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta,
                  estadoRelacion: filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion,
                })
              }
            />
            <FilterButton
              label="Acción"
              value={filterAccion}
              defaultValue="Todas"
              options={acciones}
              icon={<Calendar className="h-4 w-4" />}
              getOptionLabel={(option) => accionLabels[option as AccionFilter] ?? option}
              onSelect={(accion) =>
                setFilters({
                  q: searchTerm,
                  prioridad: filterPrioridad === 'Todas' ? '' : filterPrioridad,
                  potencial: filterPotencial === 'Todos' ? '' : filterPotencial,
                  tipoCuenta: filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta,
                  estadoRelacion: filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion,
                  accion: accion === 'Todas' ? '' : accion,
                })
              }
            />
            <FilterButton
              label="Responsable"
              value={filterResponsable}
              defaultValue="Todos"
              options={responsableOptions}
              icon={<User className="h-4 w-4" />}
              onSelect={(responsable) => setFilters({ responsable: responsable === 'Todos' ? '' : responsable })}
            />
            <FilterButton
              label="Prioridad"
              value={filterPrioridad}
              defaultValue="Todas"
              options={prioridades}
              icon={<AlertCircle className="h-4 w-4" />}
              onSelect={(prioridad) =>
                setFilters({
                  q: searchTerm,
                  prioridad: prioridad === 'Todas' ? '' : prioridad,
                  potencial: filterPotencial === 'Todos' ? '' : filterPotencial,
                  tipoCuenta: filterTipoCuenta === 'Todos' ? '' : filterTipoCuenta,
                  estadoRelacion: filterEstadoRelacion === 'Todos' ? '' : filterEstadoRelacion,
                })
              }
            />
          </div>
        </div>
      </ViewToolbar>

      {filteredCompanies.length > 0 ? renderPaginationControls('top') : null}

      <Card className="gap-0">
        <CardContent className="p-0">
          <div className="hidden rounded-md border md:block">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Contactos</TableHead>
                    <TableHead>Clasificación</TableHead>
                    <TableHead>Pipeline</TableHead>
                    <TableHead>Gestión comercial</TableHead>
                    <TableHead className="w-[50px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCompanies.map((company) => {
                    const companyContacts = filteredContactsByCompany.get(company.empresa) ?? [];
                    const primaryContact = contactMap.get(company.primaryContactId) ?? null;
                    const mainContact = primaryContact && companyContacts.some((contact) => contact.id === primaryContact.id)
                      ? primaryContact
                      : companyContacts[0] ?? null;
                    const extraContactsCount = Math.max(
                      companyContacts.length - (mainContact ? 1 : 0),
                      0
                    );
                    const warnings = buildCompanyWarnings(companyContacts);
                    const canExpandCompany = companyContacts.length > 1;
                    const isExpanded = expandedCompanies.has(company.empresa);

                    return (
                      <Fragment key={company.empresa}>
                        <TableRow
                          className={cn(canExpandCompany && 'cursor-pointer')}
                          aria-expanded={canExpandCompany ? isExpanded : undefined}
                          tabIndex={canExpandCompany ? 0 : undefined}
                          onClick={(event) => {
                            if (!canExpandCompany || isInteractiveRowTarget(event.target)) {
                              return;
                            }

                            toggleCompanyExpansion(company.empresa);
                          }}
                          onKeyDown={(event) => {
                            if (!canExpandCompany || isInteractiveRowTarget(event.target)) {
                              return;
                            }

                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              toggleCompanyExpansion(company.empresa);
                            }
                          }}
                        >
                          <TableCell>
                            <Link
                              to={`/empresas/${encodeURIComponent(company.empresa)}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {company.empresa}
                            </Link>
                            <div className="mt-1 text-xs text-muted-foreground">
                              {formatCompanyLocation(company)} · {contactCountLabel(companyContacts.length, company.contactCount)} ·{' '}
                              {opportunityCountByCompany.get(company.empresa) ?? 0} oportunidades
                            </div>
                            {canExpandCompany ? (
                              <div className="mt-1 text-xs text-muted-foreground">
                                Clic para {isExpanded ? 'ocultar' : 'mostrar'} contactos
                              </div>
                            ) : null}
                          </TableCell>

                          <TableCell>
                            {mainContact ? (
                              <div className="space-y-1">
                                <Link
                                  to={`/contactos/${mainContact.id}`}
                                  className="font-medium text-primary hover:underline"
                                >
                                  {mainContact.contacto}
                                </Link>
                                <div className="text-xs text-muted-foreground">{mainContact.cargo || 'Sin cargo'}</div>
                                <div className="flex flex-wrap gap-1">
                                  <Badge variant="outline" className={prioridadColors[company.prioridad]}>
                                    {company.prioridad}
                                  </Badge>
                                  <Badge variant="outline" className={estadoColors[company.etapaComercial]}>
                                    {company.etapaComercial}
                                  </Badge>
                                </div>
                                {extraContactsCount > 0 ? (
                                  <div className="text-xs text-muted-foreground">
                                    +{extraContactsCount} más
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-sm text-muted-foreground">Sin contacto</span>
                            )}
                          </TableCell>

                          <TableCell>
                            <div className="text-sm font-medium">{company.segmento}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatCompanyLocation(company)}
                            </div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              {formatTipoCuenta(company.tipoCuenta)} · {company.estadoRelacion} · Potencial {company.potencial}
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="text-sm font-medium">${company.totalPipeline.toLocaleString()}</div>
                            <div className="mt-1 text-xs text-muted-foreground">
                              Score oportunidades {company.averageScore}
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="text-xs">{company.nextAction || 'Sin próxima acción'}</div>
                            <div className="text-xs text-muted-foreground">{formatDate(company.nextActionDate)} · {company.responsable}</div>
                            {warnings[0] ? (
                              <div className="mt-2 text-xs text-amber-700">{warnings[0]}</div>
                            ) : null}
                          </TableCell>

                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link to={`/empresas/${encodeURIComponent(company.empresa)}`}>
                                    Ver empresa
                                  </Link>
                                </DropdownMenuItem>
                                {canMutate ? (
                                  <DropdownMenuItem onClick={() => openEditCompanyDialog(company)}>
                                    <Pencil className="h-4 w-4" />
                                    Editar empresa
                                  </DropdownMenuItem>
                                ) : null}
                                {canMutate ? (
                                  <DropdownMenuItem onClick={() => openCreateContactForCompany(company)}>
                                    <User className="h-4 w-4" />
                                    Nuevo contacto
                                  </DropdownMenuItem>
                                ) : null}
                                {canMutate ? (
                                  <DropdownMenuItem onClick={() => openCreateOpportunityDialog(company)}>
                                    <Plus className="h-4 w-4" />
                                    Nueva oportunidad
                                  </DropdownMenuItem>
                                ) : null}
                                {canMutate && mainContact ? (
                                  <DropdownMenuItem onClick={() => requestContactDelete(mainContact)}>
                                    <Trash2 className="h-4 w-4" />
                                    Eliminar contacto principal
                                  </DropdownMenuItem>
                                ) : null}
                                {isAdmin ? (
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => requestCompanyDelete(company)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                    Eliminar empresa
                                  </DropdownMenuItem>
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                        {canExpandCompany && isExpanded ? (
                          <TableRow className="bg-muted/20">
                            <TableCell colSpan={6} className="p-4">
                              <div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
                                {companyContacts.map((contact) => (
                                  <div key={contact.id} className="rounded-xl border bg-background/80 p-3">
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="min-w-0">
                                        <Link
                                          to={`/contactos/${contact.id}`}
                                          className="block truncate text-sm font-medium text-primary hover:underline"
                                        >
                                          {contact.contacto}
                                        </Link>
                                        <p className="mt-0.5 text-xs text-muted-foreground">{contact.cargo || 'Sin cargo'}</p>
                                      </div>
                                      <div className="flex shrink-0 items-center gap-1">
                                        <Badge variant="outline" className={prioridadColors[company.prioridad]}>
                                          {company.prioridad}
                                        </Badge>
                                        {canMutate ? (
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                            aria-label={`Eliminar contacto ${contact.contacto}`}
                                            onClick={() => requestContactDelete(contact)}
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </Button>
                                        ) : null}
                                      </div>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      <Badge variant="outline" className={estadoColors[contact.etapaComercial]}>
                                        {contact.etapaComercial}
                                      </Badge>
                                      <Badge variant="secondary">{company.potencial}</Badge>
                                    </div>
                                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                                      <p>{contact.email || 'Sin email'} · {contact.telefono || 'Sin teléfono'}</p>
                                      <p>{contact.proximaAccion || 'Sin próxima acción'} · {formatDate(contact.fechaProximaAccion)}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })}

                  {paginatedCompanies.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                        No se encontraron empresas con los filtros actuales
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="space-y-2.5 p-3 md:hidden">
            {paginatedCompanies.map((company) => {
              const companyContacts = filteredContactsByCompany.get(company.empresa) ?? [];
              const primaryContact = contactMap.get(company.primaryContactId) ?? null;
              const mainContact = primaryContact && companyContacts.some((contact) => contact.id === primaryContact.id)
                ? primaryContact
                : companyContacts[0] ?? null;
              const extraContactsCount = Math.max(companyContacts.length - (mainContact ? 1 : 0), 0);
              const warnings = buildCompanyWarnings(companyContacts);
              const canExpandCompany = companyContacts.length > 1;
              const isExpanded = expandedCompanies.has(company.empresa);

              return (
                <div
                  key={company.empresa}
                  className={cn(
                    'rounded-2xl border p-3.5',
                    canExpandCompany && 'cursor-pointer transition-colors hover:bg-muted/30'
                  )}
                  aria-expanded={canExpandCompany ? isExpanded : undefined}
                  tabIndex={canExpandCompany ? 0 : undefined}
                  onClick={(event) => {
                    if (!canExpandCompany || isInteractiveRowTarget(event.target)) {
                      return;
                    }

                    toggleCompanyExpansion(company.empresa);
                  }}
                  onKeyDown={(event) => {
                    if (!canExpandCompany || isInteractiveRowTarget(event.target)) {
                      return;
                    }

                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleCompanyExpansion(company.empresa);
                    }
                  }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <Link
                        to={`/empresas/${encodeURIComponent(company.empresa)}`}
                        className="block truncate text-sm font-medium text-primary hover:underline"
                      >
                        {company.empresa}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {company.segmento} · {formatCompanyLocation(company)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatTipoCuenta(company.tipoCuenta)} · {company.estadoRelacion} · Potencial {company.potencial}
                      </p>
                      {canExpandCompany ? (
                        <p className="text-xs text-muted-foreground">
                          Clic para {isExpanded ? 'ocultar' : 'mostrar'} contactos
                        </p>
                      ) : null}
                    </div>
                    <Badge variant="secondary">
                      {contactCountLabel(companyContacts.length, company.contactCount)}
                    </Badge>
                  </div>
                  {isAdmin ? (
                    <div className="mt-2 flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 text-destructive hover:text-destructive"
                        onClick={() => requestCompanyDelete(company)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar empresa
                      </Button>
                    </div>
                  ) : null}

                  {mainContact ? (
                    <div className="mt-3 rounded-xl border border-dashed px-3 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/contactos/${mainContact.id}`}
                          className="block text-sm font-medium text-foreground hover:text-primary"
                        >
                          {mainContact.contacto}
                        </Link>
                        {canMutate ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label={`Eliminar contacto ${mainContact.contacto}`}
                            onClick={() => requestContactDelete(mainContact)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-xs text-muted-foreground">{mainContact.cargo || 'Sin cargo'}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className={prioridadColors[company.prioridad]}>
                          {company.prioridad}
                        </Badge>
                        <Badge variant="outline" className={estadoColors[company.etapaComercial]}>
                          {company.etapaComercial}
                        </Badge>
                      </div>
                      {extraContactsCount > 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">+{extraContactsCount} más</p>
                      ) : null}
                    </div>
                  ) : null}

                  {canExpandCompany && isExpanded ? (
                    <div className="mt-3 space-y-2">
                      {companyContacts.map((contact) => (
                        <div key={contact.id} className="rounded-xl border bg-muted/20 px-3 py-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              to={`/contactos/${contact.id}`}
                              className="block text-sm font-medium text-primary hover:underline"
                            >
                              {contact.contacto}
                            </Link>
                            {canMutate ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                                aria-label={`Eliminar contacto ${contact.contacto}`}
                                onClick={() => requestContactDelete(contact)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">{contact.cargo || 'Sin cargo'}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <Badge variant="outline" className={prioridadColors[company.prioridad]}>
                              {company.prioridad}
                            </Badge>
                            <Badge variant="outline" className={estadoColors[contact.etapaComercial]}>
                              {contact.etapaComercial}
                            </Badge>
                            <Badge variant="secondary">{company.potencial}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {contact.email || 'Sin email'} · {contact.telefono || 'Sin teléfono'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 text-sm">
                    <p>Pipeline: ${company.totalPipeline.toLocaleString()}</p>
                    <p>{company.nextAction || 'Sin próxima acción'}</p>
                    <p className="text-muted-foreground">{company.responsable}</p>
                  </div>

                  {warnings[0] ? <div className="mt-3 text-xs text-amber-700">{warnings[0]}</div> : null}
                </div>
              );
            })}

            {paginatedCompanies.length === 0 ? (
              <div className="rounded-2xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                No se encontraron empresas con los filtros actuales
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {filteredCompanies.length > 0 ? renderPaginationControls('bottom') : null}

      <ContactFormDialog
        key={`${dialogMode}-${editingContact?.id ?? initialCompanyName ?? 'new'}-${dialogOpen ? 'open' : 'closed'}`}
        open={canMutate && dialogOpen}
        contact={editingContact}
        companies={companies}
        initialCompanyName={initialCompanyName}
        mode={dialogMode}
        onOpenChange={setDialogOpen}
        onSave={upsertContact}
      />

      <OpportunityFormDialog
        open={canMutate && opportunityDialogOpen}
        contacts={contacts}
        initialCompanyName={opportunitySeedContact?.empresa ?? null}
        initialContactId={opportunitySeedContact?.id ?? null}
        onOpenChange={setOpportunityDialogOpen}
        onSave={upsertOpportunity}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleteTarget?.kind === 'company' ? 'Eliminar empresa' : 'Eliminar contacto'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === 'company'
                ? `Vas a eliminar ${deleteTarget.name} junto con ${deleteTarget.contactCount} contacto(s), ${deleteTarget.opportunityCount} oportunidad(es) y ${deleteTarget.activityCount} actividad(es). Esta acción no se puede deshacer.`
                : `Vas a eliminar el contacto ${deleteTarget?.name ?? ''} de ${deleteTarget?.kind === 'contact' ? deleteTarget.companyName : ''}. Las oportunidades y actividades vinculadas conservarán el historial sin este contacto. Esta acción no se puede deshacer.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isMutating}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={isMutating}
              onClick={() => void confirmDelete()}
            >
              {isMutating ? 'Eliminando...' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
