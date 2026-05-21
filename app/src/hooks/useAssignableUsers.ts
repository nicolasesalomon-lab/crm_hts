import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

export interface AssignableUser {
  id: string;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'USER' | 'BRANCH_MANAGER';
  departmentId?: string | null;
  department?: { id: string; key: string; name: string } | null;
  branchId?: string | null;
  branch?: { id: string; key: string; name: string } | null;
}

function normalizeUsers(users: AssignableUser[]) {
  return [...users].sort((left, right) => left.fullName.localeCompare(right.fullName, 'es'));
}

export function useAssignableUsers() {
  const { token, user } = useAuth();
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setUsers([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fallbackUsers: AssignableUser[] =
      user?.role === 'USER' || user?.role === 'ADMIN' || user?.role === 'BRANCH_MANAGER'
        ? [
            {
              id: user.id,
              email: user.email,
              fullName: user.fullName,
              role: user.role === 'ADMIN'
                ? 'ADMIN'
                : user.role === 'BRANCH_MANAGER'
                  ? 'BRANCH_MANAGER'
                  : 'USER',
              departmentId: null,
              department: null,
              branchId: user.branchId ?? null,
              branch: user.branch ?? null,
            },
          ]
        : [];

    const load = async () => {
      setLoading(true);

      try {
        const response = await apiRequest<{ users: AssignableUser[] }>('/api/users/assignable', token);

        if (!cancelled) {
          setUsers(normalizeUsers(response.users));
        }
      } catch {
        if (!cancelled) {
          setUsers(normalizeUsers(fallbackUsers));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [token, user]);

  const defaultResponsible = useMemo(
    () => users.find((assignableUser) => assignableUser.id === user?.id)?.fullName ?? users[0]?.fullName ?? '',
    [user?.id, users]
  );

  return {
    users,
    loading,
    defaultResponsible,
  };
}
