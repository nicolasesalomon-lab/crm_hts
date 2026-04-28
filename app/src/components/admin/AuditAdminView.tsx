import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ViewToolbar } from '@/components/ViewToolbar';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';
import { ClipboardList, Download, Filter, RefreshCw } from 'lucide-react';

interface AuditActor {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

interface AuditLogRecord {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  payload: Record<string, unknown> | null;
  createdAt: string;
  actor: AuditActor | null;
}

interface ActorOption {
  value: string;
  label: string;
}

const actionTone: Record<string, string> = {
  CREATE: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
  UPDATE: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/20',
  DELETE: 'bg-destructive/12 text-destructive border-destructive/20',
};

export function AuditAdminView() {
  const { token } = useAuth();
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('Todas');
  const [actionFilter, setActionFilter] = useState('Todas');
  const [actorFilter, setActorFilter] = useState('Todos');
  const actorOptions = useMemo<ActorOption[]>(
    () => [
      { value: 'Todos', label: 'Todos' },
      { value: 'Sistema', label: 'Sistema' },
      ...Array.from(
        new Map(
          logs
            .filter((log) => log.actor)
            .map((log) => [
              log.actor!.id,
              {
                value: log.actor!.id,
                label: log.actor!.fullName || log.actor!.email,
              },
            ])
        ).values()
      ).sort((left, right) => left.label.localeCompare(right.label, 'es')),
    ],
    [logs]
  );
  const selectedActor = actorOptions.find((option) => option.value === actorFilter);

  const loadLogs = useCallback(async () => {
    if (!token) {
      return;
    }

    setLoading(true);

    try {
      const params = new URLSearchParams({ limit: '80' });

      if (entityTypeFilter !== 'Todas') {
        params.set('entityType', entityTypeFilter);
      }

      if (actionFilter !== 'Todas') {
        params.set('action', actionFilter);
      }

      if (actorFilter !== 'Todos' && actorFilter !== 'Sistema') {
        params.set('actorUserId', actorFilter);
      }

      const response = await apiRequest<{ logs: AuditLogRecord[] }>(
        `/api/audit-logs?${params.toString()}`,
        token
      );
      setLogs(response.logs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar la auditoría');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, actorFilter, entityTypeFilter, token]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const entityTypeOptions = useMemo(
    () => ['Todas', ...Array.from(new Set(logs.map((log) => log.entityType))).sort()],
    [logs]
  );
  const actionOptions = useMemo(
    () => ['Todas', ...Array.from(new Set(logs.map((log) => log.action))).sort()],
    [logs]
  );
  const filteredLogs = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return logs.filter((log) => {
      const payloadString = log.payload ? JSON.stringify(log.payload).toLowerCase() : '';
      const matchesActor = actorFilter === 'Todos' || (actorFilter === 'Sistema' && !log.actor);

      if (!matchesActor) {
        return false;
      }

      if (!normalizedSearch) {
        return true;
      }

      return (
        log.entityType.toLowerCase().includes(normalizedSearch) ||
        log.action.toLowerCase().includes(normalizedSearch) ||
        log.entityId.toLowerCase().includes(normalizedSearch) ||
        log.actor?.fullName.toLowerCase().includes(normalizedSearch) ||
        log.actor?.email.toLowerCase().includes(normalizedSearch) ||
        payloadString.includes(normalizedSearch)
      );
    });
  }, [actorFilter, logs, search]);

  const exportCsv = () => {
    const escapeCsv = (value: unknown) => {
      const text =
        value === null || value === undefined
          ? ''
          : typeof value === 'string'
            ? value
            : JSON.stringify(value);

      return `"${text.replace(/"/g, '""')}"`;
    };

    const rows = [
      ['fecha', 'actor', 'email', 'entidad', 'entityId', 'accion', 'payload'],
      ...filteredLogs.map((log) => [
        new Date(log.createdAt).toISOString(),
        log.actor?.fullName ?? 'Sistema',
        log.actor?.email ?? '',
        log.entityType,
        log.entityId,
        log.action,
        log.payload ? JSON.stringify(log.payload) : '',
      ]),
    ];

    const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const createCount = logs.filter((log) => log.action === 'CREATE').length;
  const updateCount = logs.filter((log) => log.action === 'UPDATE').length;
  const deleteCount = logs.filter((log) => log.action === 'DELETE').length;

  return (
    <div className="space-y-6">
      <ViewToolbar
        icon={<ClipboardList className="h-5 w-5" />}
        title="Auditoría"
        description="Cambios críticos del sistema."
        searchValue={search}
        searchPlaceholder="Buscar por actor, entidad, acción o payload..."
        onSearchChange={setSearch}
        summary={`${filteredLogs.length} eventos visibles · ${createCount} altas · ${updateCount} cambios · ${deleteCount} bajas`}
        actions={
          <>
            <Button variant="outline" className="gap-2" onClick={exportCsv} disabled={filteredLogs.length === 0}>
              <Download className="h-4 w-4" />
              Exportar CSV
            </Button>
            <Button variant="outline" className="gap-2" onClick={() => void loadLogs()}>
              <RefreshCw className="h-4 w-4" />
              Recargar
            </Button>
          </>
        }
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Filter className="h-4 w-4" />
              Entidad: {entityTypeFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {entityTypeOptions.map((option) => (
              <DropdownMenuItem key={option} onClick={() => setEntityTypeFilter(option)}>
                {option}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Filter className="h-4 w-4" />
              Acción: {actionFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {actionOptions.map((option) => (
              <DropdownMenuItem key={option} onClick={() => setActionFilter(option)}>
                {option}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="gap-2">
              <Filter className="h-4 w-4" />
              Actor: {selectedActor?.label ?? 'Todos'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {actorOptions.map((option) => (
              <DropdownMenuItem key={option.value} onClick={() => setActorFilter(option.value)}>
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ViewToolbar>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Altas
            </p>
            <p className="mt-2 text-2xl font-semibold">{createCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Cambios
            </p>
            <p className="mt-2 text-2xl font-semibold">{updateCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Bajas
            </p>
            <p className="mt-2 text-2xl font-semibold">{deleteCount}</p>
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div className="flex min-h-[20vh] items-center justify-center">
          <Spinner className="size-5" />
        </div>
      ) : (
        <>
          <Card className="hidden md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Entidad</TableHead>
                    <TableHead>Acción</TableHead>
                    <TableHead>Detalle</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString('es-AR')}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{log.actor?.fullName ?? 'Sistema'}</p>
                          <p className="text-sm text-muted-foreground">{log.actor?.email ?? '-'}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium uppercase">{log.entityType}</p>
                          <p className="text-xs text-muted-foreground">{log.entityId}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={actionTone[log.action] ?? 'border-border bg-muted text-muted-foreground'}
                        >
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[28rem]">
                        <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
                          {JSON.stringify(log.payload, null, 2)}
                        </pre>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-3 md:hidden">
            {filteredLogs.map((log) => (
              <Card key={log.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className={actionTone[log.action] ?? 'border-border bg-muted text-muted-foreground'}
                    >
                      {log.action}
                    </Badge>
                    <Badge variant="secondary">{log.entityType}</Badge>
                  </div>
                  <div>
                    <p className="font-medium">{log.actor?.fullName ?? 'Sistema'}</p>
                    <p className="text-sm text-muted-foreground">{log.actor?.email ?? '-'}</p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString('es-AR')}
                  </p>
                  <pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
                    {JSON.stringify(log.payload, null, 2)}
                  </pre>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
