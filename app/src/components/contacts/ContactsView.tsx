import { startTransition, useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Building2, MoreHorizontal, Pencil, Plus, Tag, User } from 'lucide-react';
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
import { readEnumParam, readStringParam, updateSearchParams } from '@/lib/search-params';
import type {
  Contacto,
  Empresa,
  EstadoRelacion,
  PotencialCuenta,
  Prioridad,
  TipoCuenta,
} from '@/types/crm';

const prioridades: Array<Prioridad | 'Todas'> = ['Todas', 'A', 'B', 'C'];
const potenciales: Array<PotencialCuenta | 'Todos'> = ['Todos', 'Alto', 'Medio', 'Bajo'];
const tiposCuenta: Array<TipoCuenta | 'Todos'> = ['Todos', 'Cliente', 'Excliente', 'Prospecto'];
const estadosRelacion: Array<EstadoRelacion | 'Todos'> = [
  'Todos',
  'Activo',
  'Dormido',
  'En prospección',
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
    key: 'prospectos-calientes',
    label: 'Prospectos calientes',
    filters: {
      estadoRelacion: 'En prospección',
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

function FilterButton({
  label,
  value,
  options,
  onSelect,
  icon,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onSelect: (nextValue: string) => void;
  icon: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 gap-1.5 px-3 text-xs sm:gap-2 sm:text-sm">
          <span className="hidden sm:inline-flex">{icon}</span>
          {label}: {value}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {options.map((option) => (
          <DropdownMenuItem key={option} onClick={() => onSelect(option)}>
            {option}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString('es-AR') : 'Sin fecha';
}

function buildCompanyWarnings(contacts: Contacto[]) {
  return Array.from(new Set(contacts.flatMap((contact) => getContactWarnings(contact)))).slice(0, 2);
}

function matchesContactFilters(
  contact: Contacto,
  normalizedSearch: string,
  filterPrioridad: Prioridad | 'Todas',
  filterPotencial: PotencialCuenta | 'Todos',
  filterTipoCuenta: TipoCuenta | 'Todos',
  filterEstadoRelacion: EstadoRelacion | 'Todos',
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
    contact.zona,
    contact.solucionPrioritaria,
  ]
    .join(' ')
    .toLowerCase()
    .includes(normalizedSearch);
  const matchesPrioridad = filterPrioridad === 'Todas' || contact.prioridad === filterPrioridad;
  const matchesPotencial = filterPotencial === 'Todos' || contact.potencial === filterPotencial;
  const matchesTipoCuenta = filterTipoCuenta === 'Todos' || contact.tipoCuenta === filterTipoCuenta;
  const matchesEstadoRelacion =
    filterEstadoRelacion === 'Todos' || contact.estadoRelacion === filterEstadoRelacion;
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
    matchesCoverage &&
    matchesList
  );
}

export function ContactsView() {
  const { canMutate } = useAuth();
  const {
    contacts,
    companies,
    opportunities,
    upsertContact,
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

  const searchTerm = readStringParam(searchParams.get('q'));
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const filterPrioridad = readEnumParam(searchParams.get('prioridad'), prioridades, 'Todas');
  const filterPotencial = readEnumParam(searchParams.get('potencial'), potenciales, 'Todos');
  const filterTipoCuenta = readEnumParam(searchParams.get('tipoCuenta'), tiposCuenta, 'Todos');
  const parsedPage = Number.parseInt(searchParams.get('page') ?? '1', 10);
  const filterEstadoRelacion = readEnumParam(
    searchParams.get('estadoRelacion'),
    estadosRelacion,
    'Todos'
  );

  const contactMap = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts]
  );
  const contactsByCompany = useMemo(() => {
    const grouped = new Map<string, Contacto[]>();

    for (const contact of contacts) {
      const current = grouped.get(contact.empresa) ?? [];
      current.push(contact);
      grouped.set(contact.empresa, current);
    }

    for (const group of grouped.values()) {
      group.sort((left, right) => left.contacto.localeCompare(right.contacto, 'es'));
    }

    return grouped;
  }, [contacts]);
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

  const filteredCompanies = useMemo(() => {
    const normalizedSearch = deferredSearchTerm.toLowerCase();
    const coverageFilter = searchParams.get('cobertura');
    const listFilter = searchParams.get('lista');
    const matchingCompanyNames = new Set<string>();

    for (const contact of contacts) {
      const opportunityCount = opportunityCountByContactId.get(contact.id) ?? 0;

      if (
        matchesContactFilters(
          contact,
          normalizedSearch,
          filterPrioridad,
          filterPotencial,
          filterTipoCuenta,
          filterEstadoRelacion,
          coverageFilter,
          listFilter,
          opportunityCount
        )
      ) {
        matchingCompanyNames.add(contact.empresa);
      }
    }

    return companies.filter((company) => matchingCompanyNames.has(company.empresa));
  }, [
    companies,
    contacts,
    deferredSearchTerm,
    filterEstadoRelacion,
    filterPotencial,
    filterPrioridad,
    filterTipoCuenta,
    opportunityCountByContactId,
    searchParams,
  ]);

  const visibleContactsCount = useMemo(
    () =>
      filteredCompanies.reduce(
        (sum, company) => sum + (contactsByCompany.get(company.empresa)?.length ?? 0),
        0
      ),
    [contactsByCompany, filteredCompanies]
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
        (sum, company) => sum + (contactsByCompany.get(company.empresa)?.length ?? 0),
        0
      ),
    [contactsByCompany, paginatedCompanies]
  );

  const activeFilters =
    Number(searchTerm.length > 0) +
    Number(filterPrioridad !== 'Todas') +
    Number(filterPotencial !== 'Todos') +
    Number(filterTipoCuenta !== 'Todos') +
    Number(filterEstadoRelacion !== 'Todos');

  const setFilters = (updates: Record<string, string>) => {
    startTransition(() => {
      setSearchParams(updateSearchParams(searchParams, { ...updates, page: '' }), { replace: true });
    });
  };
  const setPage = (page: number) => {
    startTransition(() => {
      setSearchParams(
        updateSearchParams(searchParams, { page: page <= 1 ? '' : String(page) }),
        { replace: true }
      );
    });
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

  return (
    <div className="space-y-4">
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
        searchPlaceholder="Buscar empresa, contacto, industria, solución..."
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
        <div className="flex flex-wrap gap-1.5">
          {smartViews.map((view) => (
            <Button
              key={view.key}
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                startTransition(() => {
                  setSearchParams(
                    updateSearchParams(new URLSearchParams(), { ...view.filters, page: '' }),
                    {
                      replace: true,
                    }
                  );
                })
              }
            >
              {view.label}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              startTransition(() => {
                setSearchParams(
                  updateSearchParams(new URLSearchParams(), { lista: 'con-alertas', page: '' }),
                  {
                    replace: true,
                  }
                );
              })
            }
          >
            Con alertas
          </Button>
        </div>

        <FilterButton
          label="Tipo"
          value={filterTipoCuenta}
          options={tiposCuenta}
          icon={<Building2 className="h-4 w-4" />}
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
          label="Potencial"
          value={filterPotencial}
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
          label="Prioridad"
          value={filterPrioridad}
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
      </ViewToolbar>

      {filteredCompanies.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border bg-background/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            Página {currentPage} de {totalPages} · 30 empresas por hoja
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage(currentPage - 1)}
              disabled={currentPage <= 1}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage(currentPage + 1)}
              disabled={currentPage >= totalPages}
            >
              Siguiente
            </Button>
          </div>
        </div>
      ) : null}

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
                    <TableHead>Potencial</TableHead>
                    <TableHead>Gestión comercial</TableHead>
                    <TableHead className="w-[50px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCompanies.map((company) => {
                    const companyContacts = contactsByCompany.get(company.empresa) ?? [];
                    const mainContact =
                      contactMap.get(company.primaryContactId) ?? companyContacts[0] ?? null;
                    const extraContactsCount = Math.max(
                      company.contactCount - (mainContact ? 1 : 0),
                      0
                    );
                    const warnings = buildCompanyWarnings(companyContacts);

                    return (
                      <TableRow key={company.empresa}>
                        <TableCell>
                          <Link
                            to={`/empresas/${encodeURIComponent(company.empresa)}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {company.empresa}
                          </Link>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {company.ciudad} · {company.contactCount} contacto
                            {company.contactCount === 1 ? '' : 's'} ·{' '}
                            {opportunityCountByCompany.get(company.empresa) ?? 0} oportunidades
                          </div>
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
                              <div className="text-xs text-muted-foreground">{mainContact.cargo}</div>
                              <div className="flex flex-wrap gap-1">
                                <Badge variant="outline" className={prioridadColors[mainContact.prioridad]}>
                                  {mainContact.prioridad}
                                </Badge>
                                <Badge variant="outline" className={estadoColors[mainContact.etapaComercial]}>
                                  {mainContact.etapaComercial}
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
                            {company.ciudad} · {company.lineaSolucion}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="text-sm font-medium">${company.totalPipeline.toLocaleString()}</div>
                          <div className="mt-1 text-xs text-muted-foreground">Score {company.averageScore}</div>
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
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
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
              const companyContacts = contactsByCompany.get(company.empresa) ?? [];
              const mainContact = contactMap.get(company.primaryContactId) ?? companyContacts[0] ?? null;
              const extraContactsCount = Math.max(company.contactCount - (mainContact ? 1 : 0), 0);
              const warnings = buildCompanyWarnings(companyContacts);

              return (
                <div key={company.empresa} className="rounded-2xl border p-3.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <Link
                        to={`/empresas/${encodeURIComponent(company.empresa)}`}
                        className="block truncate text-sm font-medium text-primary hover:underline"
                      >
                        {company.empresa}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {company.segmento} · {company.ciudad}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {company.contactCount} contacto{company.contactCount === 1 ? '' : 's'}
                    </Badge>
                  </div>

                  {mainContact ? (
                    <div className="mt-3 rounded-xl border border-dashed px-3 py-2.5">
                      <Link
                        to={`/contactos/${mainContact.id}`}
                        className="block text-sm font-medium text-foreground hover:text-primary"
                      >
                        {mainContact.contacto}
                      </Link>
                      <p className="text-xs text-muted-foreground">{mainContact.cargo}</p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className={prioridadColors[mainContact.prioridad]}>
                          {mainContact.prioridad}
                        </Badge>
                        <Badge variant="outline" className={estadoColors[mainContact.etapaComercial]}>
                          {mainContact.etapaComercial}
                        </Badge>
                      </div>
                      {extraContactsCount > 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">+{extraContactsCount} más</p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-3 text-sm">
                    <p>{company.lineaSolucion}</p>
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
    </div>
  );
}
