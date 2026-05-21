import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import { getRoleLabel, useAuth, type UserRole } from '@/lib/auth';
import { readEnumParam, readStringParam, updateSearchParams } from '@/lib/search-params';
import { UserFormDialog, type AdminUserRecord } from '@/components/admin/UserFormDialog';
import {
  AlertCircle,
  Filter,
  MoreHorizontal,
  Pencil,
  Plus,
  Shield,
  UserCog,
} from 'lucide-react';

const roleBadge: Record<UserRole, string> = {
  ADMIN: 'bg-primary/12 text-primary border-primary/20',
  USER: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/20',
  BRANCH_MANAGER: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20',
  READ_ONLY: 'bg-muted text-muted-foreground border-border',
};

const roleOptions: Array<UserRole | 'Todos'> = ['Todos', 'ADMIN', 'USER', 'BRANCH_MANAGER', 'READ_ONLY'];
const statusOptions = ['Todos', 'Activos', 'Inactivos'] as const;

interface DepartmentOption {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
}

interface BranchOption {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
}

function FilterButton({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onSelect: (value: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Filter className="h-4 w-4" />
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

export function UsersAdminView() {
  const { token, user: authUser } = useAuth();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchTerm = readStringParam(searchParams.get('q'));
  const roleFilter = readEnumParam(searchParams.get('rol'), roleOptions, 'Todos');
  const statusFilter = readEnumParam(searchParams.get('estado'), statusOptions, 'Todos');

  const loadUsers = useCallback(async () => {
    if (!token) {
      return;
    }

    setLoading(true);

    try {
      const [response, departmentResponse, branchResponse] = await Promise.all([
        apiRequest<{ users: AdminUserRecord[] }>('/api/users', token),
        apiRequest<{ departments: DepartmentOption[] }>('/api/settings/departments', token),
        apiRequest<{ branches: BranchOption[] }>('/api/users/branches', token),
      ]);
      setUsers(response.users);
      setDepartments(departmentResponse.departments);
      setBranches(branchResponse.branches);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar usuarios');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const normalizedSearch = searchTerm.toLowerCase();

    return users.filter((user) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        user.fullName.toLowerCase().includes(normalizedSearch) ||
        user.email.toLowerCase().includes(normalizedSearch);
      const matchesRole = roleFilter === 'Todos' || user.role === roleFilter;
      const matchesStatus =
        statusFilter === 'Todos' ||
        (statusFilter === 'Activos' && user.isActive) ||
        (statusFilter === 'Inactivos' && !user.isActive);

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [roleFilter, searchTerm, statusFilter, users]);

  const activeUsers = useMemo(() => users.filter((item) => item.isActive).length, [users]);
  const readOnlyUsers = useMemo(
    () => users.filter((item) => item.role === 'READ_ONLY').length,
    [users]
  );
  const branchManagers = useMemo(
    () => users.filter((item) => item.role === 'BRANCH_MANAGER').length,
    [users]
  );
  const activeFilters =
    Number(searchTerm.length > 0) + Number(roleFilter !== 'Todos') + Number(statusFilter !== 'Todos');

  const setFilters = (updates: Record<string, string>) => {
    setSearchParams(updateSearchParams(searchParams, updates), { replace: true });
  };

  const openCreateDialog = () => {
    setEditingUser(null);
    setDialogOpen(true);
  };

  const openEditDialog = (user: AdminUserRecord) => {
    setEditingUser(user);
    setDialogOpen(true);
  };

  const handleSubmit = async (values: {
    email: string;
    fullName: string;
    role: UserRole;
    password?: string;
    departmentId: string | null;
    branchId: string | null;
    isActive: boolean;
  }) => {
    if (!token) {
      return;
    }

    setSubmitting(true);

    try {
      if (editingUser) {
        await apiRequest(`/api/users/${editingUser.id}`, token, {
          method: 'PATCH',
          body: JSON.stringify({
            email: values.email,
            fullName: values.fullName,
            role: values.role,
            departmentId: values.departmentId,
            branchId: values.branchId,
            isActive: values.isActive,
            ...(values.password ? { password: values.password } : {}),
          }),
        });
        toast.success('Usuario actualizado');
      } else {
        await apiRequest('/api/users', token, {
          method: 'POST',
          body: JSON.stringify({
            email: values.email,
            fullName: values.fullName,
            role: values.role,
            departmentId: values.departmentId,
            branchId: values.branchId,
            password: values.password,
          }),
        });
        toast.success('Usuario creado');
      }

      setDialogOpen(false);
      setEditingUser(null);
      await loadUsers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el usuario');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleStatus = async (user: AdminUserRecord) => {
    if (!token) {
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest(`/api/users/${user.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      toast.success(user.isActive ? 'Usuario desactivado' : 'Usuario activado');
      await loadUsers();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el estado');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <ViewToolbar
        icon={<UserCog className="h-5 w-5" />}
        title="Usuarios"
        description="Acceso, roles y estado."
        searchValue={searchTerm}
        searchPlaceholder="Buscar por nombre o email..."
        onSearchChange={(value) => setFilters({ q: value })}
        summary={`${filteredUsers.length} visibles · ${users.length} usuarios totales · ${activeUsers} activos · ${branchManagers} gerentes de sucursal · ${readOnlyUsers} en solo lectura`}
        actions={
          <Button className="gap-2" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" />
            Nuevo usuario
          </Button>
        }
      >
        <FilterButton
          label="Rol"
          value={roleFilter === 'Todos' ? 'Todos' : getRoleLabel(roleFilter)}
          options={roleOptions.map((option) => (option === 'Todos' ? option : getRoleLabel(option)))}
          onSelect={(label) => {
            const selectedRole =
              roleOptions.find((option) => option !== 'Todos' && getRoleLabel(option) === label) ?? label;
            setFilters({ rol: selectedRole === 'Todos' ? '' : selectedRole, page: '' });
          }}
        />
        <FilterButton
          label="Estado"
          value={statusFilter}
          options={statusOptions}
          onSelect={(value) => setFilters({ estado: value === 'Todos' ? '' : value })}
        />
        {activeFilters > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => setSearchParams({}, { replace: true })}>
            Limpiar filtros
          </Button>
        ) : null}
      </ViewToolbar>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Usuarios
            </p>
            <p className="mt-2 text-2xl font-semibold">{users.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Activos
            </p>
            <p className="mt-2 text-2xl font-semibold">{activeUsers}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Admins
            </p>
            <p className="mt-2 text-2xl font-semibold">
              {users.filter((item) => item.role === 'ADMIN').length}
            </p>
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
                    <TableHead>Usuario</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Área</TableHead>
                    <TableHead>Sucursal</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Alta</TableHead>
                    <TableHead className="w-[80px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{user.fullName}</p>
                          <p className="text-sm text-muted-foreground">{user.email}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={roleBadge[user.role]}>
                          {getRoleLabel(user.role)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {user.department?.name ?? 'Sin área'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {user.branch?.name ?? 'Sin sucursal'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={user.isActive ? 'secondary' : 'outline'}>
                          {user.isActive ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(user.createdAt).toLocaleDateString('es-AR')}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEditDialog(user)}>
                              <Pencil className="h-4 w-4" />
                              Editar
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void toggleStatus(user)}
                              disabled={submitting || user.id === authUser?.id}
                            >
                              <AlertCircle className="h-4 w-4" />
                              {user.isActive ? 'Desactivar' : 'Activar'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-3 md:hidden">
            {filteredUsers.map((user) => (
              <Card key={user.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{user.fullName}</p>
                      <p className="text-sm text-muted-foreground">{user.email}</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEditDialog(user)}>
                          <Pencil className="h-4 w-4" />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => void toggleStatus(user)}
                          disabled={submitting || user.id === authUser?.id}
                        >
                          <AlertCircle className="h-4 w-4" />
                          {user.isActive ? 'Desactivar' : 'Activar'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline" className={roleBadge[user.role]}>
                      <Shield className="mr-1 h-3.5 w-3.5" />
                      {getRoleLabel(user.role)}
                    </Badge>
                    <Badge variant={user.isActive ? 'secondary' : 'outline'}>
                      {user.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                    <Badge variant="outline">{user.department?.name ?? 'Sin área'}</Badge>
                    <Badge variant="outline">{user.branch?.name ?? 'Sin sucursal'}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Alta {new Date(user.createdAt).toLocaleDateString('es-AR')}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      <UserFormDialog
        open={dialogOpen}
        user={editingUser}
        departments={departments}
        branches={branches}
        isSubmitting={submitting}
        onOpenChange={setDialogOpen}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
