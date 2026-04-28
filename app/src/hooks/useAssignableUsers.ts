import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

export interface AssignableUser {
  id: string;
  email: string;
  fullName: string;
  role: 'USER';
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

    const fallbackUsers =
      user?.role === 'USER'
        ? [
            {
              id: user.id,
              email: user.email,
              fullName: user.fullName,
              role: 'USER' as const,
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

  const defaultResponsible = useMemo(() => users[0]?.fullName ?? '', [users]);

  return {
    users,
    loading,
    defaultResponsible,
  };
}
