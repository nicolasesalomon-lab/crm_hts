import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import {
  AlertCircle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Filter,
  GripVertical,
  Mail,
  PanelsTopLeft,
  Phone,
  Plus,
  RefreshCw,
  UserCircle2,
} from 'lucide-react';
import { ViewToolbar } from '@/components/ViewToolbar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { useAssignableUsers } from '@/hooks/useAssignableUsers';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { formatDateOnly } from '@/lib/date-utils';
import { readStringParam, updateSearchParams } from '@/lib/search-params';

type ContactStage = 'PROSPECTO' | 'CONTACTADO' | 'NEGOCIACION' | 'CERRADO';

interface KanbanCompany {
  id: string;
  name: string;
}

interface KanbanContact {
  id: string;
  companyId: string;
  fullName: string;
  stage: ContactStage;
  position: number;
  title: string | null;
  email: string | null;
  phone: string | null;
  nextAction: string | null;
  nextActionDate: string | null;
  ownerName: string | null;
  company?: KanbanCompany;
}

interface ContactPayload {
  companyId: string;
  fullName: string;
  stage: ContactStage;
  position?: number;
  ownerName?: string;
  title?: string;
  email?: string;
  phone?: string;
}

const stages: Array<{
  id: ContactStage;
  label: string;
  tone: string;
  chipClassName: string;
}> = [
  {
    id: 'PROSPECTO',
    label: 'Potenciales',
    tone: 'from-slate-600 to-slate-500',
    chipClassName: 'bg-slate-500/12 text-slate-700 dark:text-slate-200 border-slate-500/20',
  },
  {
    id: 'CONTACTADO',
    label: 'Contactado',
    tone: 'from-sky-600 to-cyan-500',
    chipClassName: 'bg-sky-500/12 text-sky-700 dark:text-sky-200 border-sky-500/20',
  },
  {
    id: 'NEGOCIACION',
    label: 'Negociación en curso',
    tone: 'from-primary to-sky-500',
    chipClassName: 'bg-primary/12 text-primary dark:text-sky-200 border-primary/20',
  },
  {
    id: 'CERRADO',
    label: 'Cerrado',
    tone: 'from-emerald-600 to-[#61CE70]',
    chipClassName: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-200 border-emerald-500/20',
  },
];

function getDropId(stage: ContactStage) {
  return `stage:${stage}`;
}

function getStageFromDropId(id: string | null | undefined): ContactStage | null {
  if (!id?.startsWith('stage:')) {
    return null;
  }

  const value = id.slice('stage:'.length) as ContactStage;
  return stages.some((stage) => stage.id === value) ? value : null;
}

function sortContacts(items: KanbanContact[]) {
  return [...items].sort((left, right) => left.position - right.position || left.fullName.localeCompare(right.fullName, 'es'));
}

function formatDateLabel(value: string | null) {
  if (!value) {
    return null;
  }

  return formatDateOnly(value, value, {
    day: '2-digit',
    month: 'short',
  });
}

function ContactCardBody({
  contact,
  canMutate,
  isPending,
  onMoveBackward,
  onMoveForward,
}: {
  contact: KanbanContact;
  canMutate: boolean;
  isPending: boolean;
  onMoveBackward: () => void;
  onMoveForward: () => void;
}) {
  const currentIndex = stages.findIndex((item) => item.id === contact.stage);
  const nextActionDateLabel = formatDateLabel(contact.nextActionDate);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {contact.company?.name ? (
            <p className="truncate text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {contact.company.name}
            </p>
          ) : null}
          <p className="mt-1 text-[15px] font-semibold leading-snug text-foreground">{contact.fullName}</p>
          {contact.title ? <p className="mt-1 text-sm text-muted-foreground">{contact.title}</p> : null}
        </div>

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background/80 text-muted-foreground shadow-sm">
          <GripVertical className="h-4 w-4" />
        </div>
      </div>

      {(contact.email || contact.phone) ? (
        <div className="mt-3 space-y-1 text-sm text-muted-foreground">
          {contact.email ? (
            <p className="flex items-center gap-2 truncate">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{contact.email}</span>
            </p>
          ) : null}
          {contact.phone ? (
            <p className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>{contact.phone}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{contact.ownerName?.trim() || 'Sin asignar'}</span>
        </div>
        {contact.nextAction ? (
          <div className="flex items-start gap-2">
            <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-foreground">{contact.nextAction}</p>
              {nextActionDateLabel ? <p>{nextActionDateLabel}</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      {canMutate ? (
        <div className="mt-3 grid w-full min-w-0 max-w-full grid-cols-2 gap-1.5 overflow-hidden">
          <button
            type="button"
            className="inline-flex h-8 min-w-0 max-w-full items-center justify-center gap-1 overflow-hidden rounded-xl border border-input bg-background px-1.5 text-[11px] font-medium leading-none transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onMoveBackward();
            }}
            disabled={isPending || currentIndex === 0}
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">Atrás</span>
          </button>
          <button
            type="button"
            className="inline-flex h-8 min-w-0 max-w-full items-center justify-center gap-1 overflow-hidden rounded-xl border border-input bg-background px-1.5 text-[11px] font-medium leading-none transition-colors hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onMoveForward();
            }}
            disabled={isPending || currentIndex === stages.length - 1}
          >
            <span className="min-w-0 truncate">Adelante</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        </div>
      ) : null}
    </>
  );
}

function SortableContactCard({
  contact,
  canMutate,
  isPending,
  onOpen,
  onMoveBackward,
  onMoveForward,
}: {
  contact: KanbanContact;
  canMutate: boolean;
  isPending: boolean;
  onOpen: () => void;
  onMoveBackward: () => void;
  onMoveForward: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: contact.id,
    disabled: !canMutate || isPending,
    data: {
      type: 'contact',
      contactId: contact.id,
      stage: contact.stage,
      position: contact.position,
    },
  });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: transition ?? 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1)',
      }}
      className={`crm-kanban-card w-full min-w-0 max-w-full overflow-hidden rounded-[1.35rem] border border-border/70 p-3.5 text-left transition-all duration-200 ${
        canMutate ? 'cursor-grab active:cursor-grabbing' : ''
      } ${isDragging ? 'scale-[0.985] opacity-40 shadow-none' : 'hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_22px_44px_-34px_hsl(var(--foreground)/0.5)]'} ${isPending ? 'ring-2 ring-primary/20' : ''}`}
      onClick={onOpen}
      {...attributes}
      {...listeners}
    >
      <ContactCardBody
        contact={contact}
        canMutate={canMutate}
        isPending={isPending}
        onMoveBackward={onMoveBackward}
        onMoveForward={onMoveForward}
      />
    </div>
  );
}

function DroppableColumn({
  stage,
  contacts,
  highlighted,
  children,
}: {
  stage: { id: ContactStage; label: string; tone: string; chipClassName: string };
  contacts: KanbanContact[];
  highlighted: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: getDropId(stage.id),
    data: {
      type: 'stage',
      stageId: stage.id,
    },
  });

  return (
    <Card
      ref={setNodeRef}
      className={`crm-kanban-column w-full min-w-0 max-w-full overflow-hidden rounded-[1.6rem] border border-border/70 transition-all duration-200 ${
        highlighted || isOver ? 'border-primary/35 ring-2 ring-primary/15' : ''
      }`}
    >
      <div className="border-b border-border/60 px-3.5 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full bg-gradient-to-r ${stage.tone}`} />
              <p className="text-sm font-semibold text-foreground">{stage.label}</p>
            </div>
          </div>
          <Badge variant="secondary" className="rounded-full px-3 py-1 font-semibold">
            {contacts.length}
          </Badge>
        </div>
      </div>

      <CardContent className="grid min-h-[220px] min-w-0 gap-2.5 overflow-hidden p-2.5">
        <SortableContext items={contacts.map((contact) => contact.id)} strategy={verticalListSortingStrategy}>
          {children}
        </SortableContext>
      </CardContent>
    </Card>
  );
}

interface ContactDialogProps {
  open: boolean;
  companies: KanbanCompany[];
  contact: KanbanContact | null;
  submitting: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: ContactPayload) => Promise<void>;
}

function ContactDialog({
  open,
  companies,
  contact,
  submitting,
  onOpenChange,
  onSubmit,
}: ContactDialogProps) {
  const { users: assignableUsers, defaultResponsible } = useAssignableUsers();
  const [companyId, setCompanyId] = useState(contact?.companyId ?? companies[0]?.id ?? '');
  const [fullName, setFullName] = useState(contact?.fullName ?? '');
  const [stage, setStage] = useState<ContactStage>(contact?.stage ?? 'PROSPECTO');
  const [title, setTitle] = useState(contact?.title ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [ownerName, setOwnerName] = useState(contact?.ownerName ?? defaultResponsible);
  const [error, setError] = useState<string | null>(null);

  const resolvedOwnerName = useMemo(() => {
    if (!open || assignableUsers.length === 0) {
      return ownerName.trim();
    }

    return assignableUsers.some((user) => user.fullName === ownerName)
      ? ownerName
      : defaultResponsible;
  }, [assignableUsers, defaultResponsible, open, ownerName]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextOwnerName = resolvedOwnerName.trim();

    if (!companyId || fullName.trim().length < 2) {
      setError('Elegí empresa y completá un nombre válido.');
      return;
    }

    if (assignableUsers.length > 0 && !nextOwnerName) {
      setError('Seleccioná un responsable válido.');
      return;
    }

    setError(null);
    await onSubmit({
      companyId,
      fullName: fullName.trim(),
      stage,
      ownerName: nextOwnerName,
      title: title.trim(),
      email: email.trim(),
      phone: phone.trim(),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{contact ? 'Editar contacto' : 'Nuevo contacto'}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <Label htmlFor="companyId">Empresa</Label>
            <select
              id="companyId"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={companyId}
              onChange={(event) => setCompanyId(event.target.value)}
              disabled={submitting}
            >
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="fullName">Nombre</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={submitting}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="stage">Estado</Label>
              <select
                id="stage"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={stage}
                onChange={(event) => setStage(event.target.value as ContactStage)}
                disabled={submitting}
              >
                {stages.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="title">Cargo (opcional)</Label>
              <Input
                id="title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="email">Email (opcional)</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Teléfono (opcional)</Label>
              <Input
                id="phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ownerName">Responsable</Label>
            <select
              id="ownerName"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={assignableUsers.length > 0 ? resolvedOwnerName : ownerName}
              onChange={(event) => setOwnerName(event.target.value)}
              disabled={submitting || assignableUsers.length === 0}
            >
              <option value="">Seleccionar responsable</option>
              {assignableUsers.map((user) => (
                <option key={user.id} value={user.fullName}>
                  {user.fullName}
                </option>
              ))}
            </select>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner className="size-4" /> : null}
              Guardar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ContactKanbanView() {
  const { token, canMutate } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [contacts, setContacts] = useState<KanbanContact[]>([]);
  const [companies, setCompanies] = useState<KanbanCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [draggingContactId, setDraggingContactId] = useState<string | null>(null);
  const [dropStage, setDropStage] = useState<ContactStage | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<KanbanContact | null>(null);
  const searchTerm = readStringParam(searchParams.get('q'));
  const filterCompany = readStringParam(searchParams.get('empresa'), 'Todas');
  const filterOwner = readStringParam(searchParams.get('responsable'), 'Todos');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const loadData = useCallback(async () => {
    if (!token) {
      return;
    }

    setLoading(true);
    setMoveError(null);

    try {
      const [contactsResponse, companiesResponse] = await Promise.all([
        apiRequest<{ contacts: KanbanContact[] }>('/api/contacts', token),
        apiRequest<{ companies: KanbanCompany[] }>('/api/companies', token),
      ]);
      setContacts(contactsResponse.contacts);
      setCompanies(companiesResponse.companies);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar el tablero CRM');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const companyOptions = useMemo(
    () => ['Todas', ...companies.map((company) => company.name).sort((left, right) => left.localeCompare(right, 'es'))],
    [companies]
  );
  const ownerOptions = useMemo(
    () =>
      ['Todos', ...Array.from(new Set(contacts.map((contact) => contact.ownerName?.trim() || 'Sin asignar'))).sort((left, right) =>
        left.localeCompare(right, 'es')
      )],
    [contacts]
  );
  const activeFilters =
    Number(searchTerm.length > 0) + Number(filterCompany !== 'Todas') + Number(filterOwner !== 'Todos');

  const setFilters = (updates: Record<string, string>) => {
    setSearchParams(updateSearchParams(searchParams, updates), { replace: true });
  };

  const filteredContacts = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();

    return contacts.filter((contact) => {
      const ownerLabel = contact.ownerName?.trim() || 'Sin asignar';
      const matchesSearch =
        normalizedSearch.length === 0 ||
        contact.fullName.toLowerCase().includes(normalizedSearch) ||
        (contact.company?.name ?? '').toLowerCase().includes(normalizedSearch) ||
        (contact.title ?? '').toLowerCase().includes(normalizedSearch);
      const matchesCompany = filterCompany === 'Todas' || contact.company?.name === filterCompany;
      const matchesOwner = filterOwner === 'Todos' || ownerLabel === filterOwner;

      return matchesSearch && matchesCompany && matchesOwner;
    });
  }, [contacts, filterCompany, filterOwner, searchTerm]);

  const contactsByStage = useMemo(
    () =>
      stages.map((stage) => ({
        ...stage,
        items: sortContacts(filteredContacts.filter((contact) => contact.stage === stage.id)),
      })),
    [filteredContacts]
  );

  const activeDragContact = useMemo(
    () => contacts.find((contact) => contact.id === draggingContactId) ?? null,
    [contacts, draggingContactId]
  );

  const persistContact = async (payload: ContactPayload) => {
    if (!token) {
      return;
    }

    setSubmitting(true);

    try {
      const response = editingContact
        ? await apiRequest<{ contact: KanbanContact }>(`/api/contacts/${editingContact.id}`, token, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiRequest<{ contact: KanbanContact }>('/api/contacts', token, {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      setContacts((current) => {
        if (editingContact) {
          return current.map((item) => (item.id === response.contact.id ? response.contact : item));
        }

        return [response.contact, ...current];
      });
      setDialogOpen(false);
      setEditingContact(null);
      toast.success(editingContact ? 'Contacto actualizado' : 'Contacto creado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el contacto');
    } finally {
      setSubmitting(false);
    }
  };

  const moveContactToPosition = useCallback(
    async (contactId: string, nextStage: ContactStage, nextPosition: number) => {
      if (!token || !canMutate) {
        return;
      }

      const contact = contacts.find((item) => item.id === contactId);

      if (!contact) {
        setDraggingContactId(null);
        setDropStage(null);
        return;
      }

      const currentStageContacts = sortContacts(contacts.filter((item) => item.stage === nextStage && item.id !== contactId));
      const clampedPosition = Math.max(0, Math.min(nextPosition, currentStageContacts.length));

      if (contact.stage === nextStage && contact.position === clampedPosition) {
        setDraggingContactId(null);
        setDropStage(null);
        return;
      }

      setSubmitting(true);
      setMoveError(null);
      setDraggingContactId(contact.id);
      setDropStage(nextStage);

      try {
        const response = await apiRequest<{ contact: KanbanContact }>(`/api/contacts/${contact.id}`, token, {
          method: 'PATCH',
          body: JSON.stringify({ stage: nextStage, position: clampedPosition }),
        });
        setContacts((current) =>
          current.map((item) => (item.id === response.contact.id ? response.contact : item))
        );
        await loadData();
      } catch (error) {
        const nextError = error instanceof Error ? error.message : 'No se pudo mover el contacto';
        setMoveError(nextError);
        toast.error(nextError);
      } finally {
        setSubmitting(false);
        setDraggingContactId(null);
        setDropStage(null);
      }
    },
    [canMutate, contacts, loadData, token]
  );

  const moveContact = async (contact: KanbanContact, direction: -1 | 1) => {
    const currentIndex = stages.findIndex((item) => item.id === contact.stage);
    const nextStage = stages[currentIndex + direction];

    if (!nextStage) {
      return;
    }

    const nextStageContacts = sortContacts(contacts.filter((item) => item.stage === nextStage.id));
    await moveContactToPosition(contact.id, nextStage.id, nextStageContacts.length);
  };

  const handleDragStart = (event: DragStartEvent) => {
    setDraggingContactId(String(event.active.id));
    setMoveError(null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const overId = event.over?.id ? String(event.over.id) : null;
    const overStage = getStageFromDropId(overId);

    if (overStage) {
      setDropStage(overStage);
      return;
    }

    if (overId) {
      const overContact = contacts.find((contact) => contact.id === overId);
      setDropStage(overContact?.stage ?? null);
      return;
    }

    setDropStage(null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const activeId = String(event.active.id);
    const overId = event.over?.id ? String(event.over.id) : null;

    if (!overId) {
      setDraggingContactId(null);
      setDropStage(null);
      return;
    }

    const directStage = getStageFromDropId(overId);
    if (directStage) {
      const targetItems = sortContacts(contacts.filter((contact) => contact.stage === directStage && contact.id !== activeId));
      await moveContactToPosition(activeId, directStage, targetItems.length);
      return;
    }

    const overContact = contacts.find((contact) => contact.id === overId);
    if (!overContact) {
      setDraggingContactId(null);
      setDropStage(null);
      return;
    }

    const targetStage = overContact.stage;
    const stageItems = sortContacts(
      contacts.filter((contact) => contact.stage === targetStage && contact.id !== activeId)
    );
    const targetPosition = stageItems.findIndex((item) => item.id === overContact.id);

    await moveContactToPosition(activeId, targetStage, targetPosition === -1 ? stageItems.length : targetPosition);
  };

  return (
    <div className="space-y-4">
      <ViewToolbar
        icon={<PanelsTopLeft className="h-5 w-5" />}
        title="CRM Kanban"
        description="Contactos por etapa."
        searchValue={searchTerm}
        searchPlaceholder="Buscar por contacto, empresa o cargo..."
        onSearchChange={(value) => setFilters({ q: value })}
        activeFilters={activeFilters}
        onClearFilters={() => setSearchParams({}, { replace: true })}
        summary={`${filteredContacts.length} visibles · ${contacts.length} contactos · ${companies.length} empresas`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" className="gap-2 rounded-xl" onClick={() => void loadData()} disabled={loading}>
              {loading ? <Spinner className="size-4" /> : <RefreshCw className="h-4 w-4" />}
              Recargar
            </Button>
            {canMutate ? (
              <Button
                className="gap-2 rounded-xl"
                onClick={() => {
                  setEditingContact(null);
                  setDialogOpen(true);
                }}
                disabled={companies.length === 0}
              >
                <Plus className="h-4 w-4" />
                Nuevo contacto
              </Button>
            ) : null}
          </div>
        }
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2 rounded-xl">
              <Filter className="h-4 w-4" />
              Empresa: {filterCompany}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {companyOptions.map((option) => (
              <DropdownMenuItem
                key={option}
                onClick={() => setFilters({ empresa: option === 'Todas' ? '' : option })}
              >
                {option}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2 rounded-xl">
              <Filter className="h-4 w-4" />
              Responsable: {filterOwner}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {ownerOptions.map((option) => (
              <DropdownMenuItem
                key={option}
                onClick={() => setFilters({ responsable: option === 'Todos' ? '' : option })}
              >
                {option}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ViewToolbar>

      {moveError ? (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {moveError}
          </CardContent>
        </Card>
      ) : null}

      {draggingContactId || submitting ? (
        <Card className="border-primary/25 bg-primary/5 shadow-[0_20px_40px_-32px_hsl(var(--primary)/0.8)]">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-primary">
            <Spinner className="size-4" />
            {submitting
              ? `Moviendo contacto${dropStage ? ` hacia ${stages.find((item) => item.id === dropStage)?.label}` : ''}...`
              : 'Arrastrando contacto...'}
          </CardContent>
        </Card>
      ) : null}

      {loading ? (
        <div className="flex min-h-[28vh] items-center justify-center">
          <Spinner className="size-5" />
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={(event) => void handleDragEnd(event)}
          onDragCancel={() => {
            setDraggingContactId(null);
            setDropStage(null);
          }}
        >
          <div className="grid min-w-0 gap-3 xl:grid-cols-4">
            {contactsByStage.map((stage) => (
              <DroppableColumn
                key={stage.id}
                stage={stage}
                contacts={stage.items}
                highlighted={dropStage === stage.id}
              >
                {stage.items.length === 0 ? (
                  <div className="rounded-[1.15rem] border border-dashed border-border/80 bg-background/50 p-4 text-sm text-muted-foreground transition-colors duration-200">
                    Sin contactos
                  </div>
                ) : (
                  stage.items.map((contact) => (
                    <SortableContactCard
                      key={contact.id}
                      contact={contact}
                      canMutate={canMutate}
                      isPending={submitting && draggingContactId === contact.id}
                      onOpen={() => {
                        if (!canMutate || draggingContactId) {
                          return;
                        }

                        setEditingContact(contact);
                        setDialogOpen(true);
                      }}
                      onMoveBackward={() => void moveContact(contact, -1)}
                      onMoveForward={() => void moveContact(contact, 1)}
                    />
                  ))
                )}
              </DroppableColumn>
            ))}
          </div>

          <DragOverlay>
            {activeDragContact ? (
              <div className="crm-kanban-card w-[300px] rounded-[1.35rem] border border-border/70 p-3.5 shadow-[0_26px_54px_-34px_hsl(var(--foreground)/0.55)]">
                <ContactCardBody
                  contact={activeDragContact}
                  canMutate={false}
                  isPending={false}
                  onMoveBackward={() => undefined}
                  onMoveForward={() => undefined}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      <ContactDialog
        key={`${editingContact?.id ?? 'new'}-${dialogOpen ? 'open' : 'closed'}-${companies[0]?.id ?? 'no-company'}`}
        open={dialogOpen}
        companies={companies}
        contact={editingContact}
        submitting={submitting}
        onOpenChange={setDialogOpen}
        onSubmit={persistContact}
      />
    </div>
  );
}
