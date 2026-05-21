import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { UserRole } from '@/lib/auth';

const roleOptions = ['ADMIN', 'USER', 'BRANCH_MANAGER', 'READ_ONLY'] as const satisfies readonly UserRole[];

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  department?: { id: string; key: string; name: string } | null;
  branchId: string | null;
  branch?: { id: string; key: string; name: string } | null;
  isActive: boolean;
  createdAt: string;
}

const userSchema = z.object({
  email: z.string().email('Ingresá un email válido'),
  fullName: z.string().min(2, 'Ingresá el nombre'),
  role: z.enum(roleOptions),
  departmentId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  password: z.string().optional(),
  isActive: z.boolean(),
});
type UserFormValues = z.infer<typeof userSchema>;

interface UserFormDialogProps {
  open: boolean;
  user?: AdminUserRecord | null;
  departments?: Array<{ id: string; key: string; name: string; isActive: boolean }>;
  branches?: Array<{ id: string; key: string; name: string; isActive: boolean }>;
  isSubmitting?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: {
    email: string;
    fullName: string;
    role: UserRole;
    departmentId: string | null;
    branchId: string | null;
    password?: string;
    isActive: boolean;
  }) => Promise<void>;
}

function FieldError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }

  return <p className="text-xs text-red-600">{message}</p>;
}

export function UserFormDialog({
  open,
  user,
  departments = [],
  branches = [],
  isSubmitting = false,
  onOpenChange,
  onSubmit,
}: UserFormDialogProps) {
  const isEditing = Boolean(user);
  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      email: user?.email ?? '',
      fullName: user?.fullName ?? '',
      role: user?.role ?? 'USER',
      departmentId: user?.departmentId ?? '',
      branchId: user?.branchId ?? '',
      password: '',
      isActive: user?.isActive ?? true,
    },
  });
  const isActive = useWatch({ control: form.control, name: 'isActive' }) ?? true;

  useEffect(() => {
    if (!open) {
      return;
    }

    form.reset({
      email: user?.email ?? '',
      fullName: user?.fullName ?? '',
      role: user?.role ?? 'USER',
      departmentId: user?.departmentId ?? '',
      branchId: user?.branchId ?? '',
      password: '',
      isActive: user?.isActive ?? true,
    });
  }, [form, open, user]);

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!isEditing && !values.password?.trim()) {
      form.setError('password', { message: 'Ingresá una contraseña inicial' });
      return;
    }

    if (values.password?.trim() && values.password.trim().length < 8) {
      form.setError('password', { message: 'Mínimo 8 caracteres' });
      return;
    }

    if (values.role === 'BRANCH_MANAGER' && !values.branchId) {
      form.setError('branchId', { message: 'Elegí una sucursal para este rol' });
      return;
    }

    await onSubmit({
      email: values.email,
      fullName: values.fullName,
      role: values.role,
      departmentId: values.departmentId || null,
      branchId: values.branchId || null,
      password: values.password?.trim() ? values.password : undefined,
      isActive: values.isActive,
    });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Editar usuario' : 'Nuevo usuario'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="user-email">Email</Label>
            <Input id="user-email" type="email" autoComplete="email" {...form.register('email')} />
            {isEditing ? (
              <p className="text-xs text-muted-foreground">
                Cambiar este email también cambia el usuario de ingreso al CRM.
              </p>
            ) : null}
            <FieldError message={form.formState.errors.email?.message} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="user-fullname">Nombre</Label>
            <Input id="user-fullname" {...form.register('fullName')} />
            <FieldError message={form.formState.errors.fullName?.message} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="user-role">Rol</Label>
              <select
                id="user-role"
                {...form.register('role')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                <option value="ADMIN">Admin</option>
                <option value="USER">Usuario</option>
                <option value="BRANCH_MANAGER">Gerente de sucursal</option>
                <option value="READ_ONLY">Solo lectura</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="user-department">Área</Label>
              <select
                id="user-department"
                {...form.register('departmentId')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                <option value="">Sin área</option>
                {departments
                  .filter((department) => department.isActive || department.id === user?.departmentId)
                  .map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="user-branch">Sucursal</Label>
              <select
                id="user-branch"
                {...form.register('branchId')}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm outline-none focus-visible:ring-[3px]"
              >
                <option value="">Sin sucursal</option>
                {branches
                  .filter((branch) => branch.isActive || branch.id === user?.branchId)
                  .map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
              </select>
              <FieldError message={form.formState.errors.branchId?.message} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="user-password">
                {isEditing ? 'Nueva contraseña' : 'Contraseña'}
              </Label>
              <Input
                id="user-password"
                type="password"
                placeholder={isEditing ? 'Opcional' : 'Mínimo 8 caracteres'}
                {...form.register('password')}
              />
              <FieldError message={form.formState.errors.password?.message} />
            </div>
          </div>

          <label className="flex items-center gap-3 rounded-lg border p-3 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => form.setValue('isActive', event.target.checked, { shouldDirty: true })}
            />
            Usuario activo
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isEditing ? 'Guardar cambios' : 'Crear usuario'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
