import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth';
import { apiRequest } from '@/lib/crm-api';

export interface BranchOption {
  id: string;
  key: string;
  name: string;
  isActive: boolean;
}

function sortBranches(branches: BranchOption[]) {
  return [...branches].sort((left, right) => left.name.localeCompare(right.name, 'es'));
}

export function useBranches() {
  const { token, user } = useAuth();
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) {
      setBranches([]);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const fallbackBranches: BranchOption[] = user?.branch
      ? [{ ...user.branch, isActive: true }]
      : [];

    const load = async () => {
      setLoading(true);

      try {
        const response = await apiRequest<{ branches: BranchOption[] }>('/api/users/branches', token);

        if (!cancelled) {
          setBranches(sortBranches(response.branches));
        }
      } catch {
        if (!cancelled) {
          setBranches(sortBranches(fallbackBranches));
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
  }, [token, user?.branch]);

  const defaultBranchId = useMemo(
    () => user?.branchId ?? branches[0]?.id ?? '',
    [branches, user?.branchId]
  );

  return {
    branches,
    loading,
    defaultBranchId,
  };
}
