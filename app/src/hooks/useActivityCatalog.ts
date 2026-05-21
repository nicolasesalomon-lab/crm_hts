import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/crm-api';
import { useAuth } from '@/lib/auth';

export interface ActivityCatalog {
  media: string[];
  reasons: string[];
}

export const defaultActivityCatalog: ActivityCatalog = {
  media: [
    'Email',
    'Teléfono',
    'WhatsApp',
    'Reunión presencial',
    'Reunión virtual',
    'LinkedIn',
    'Otro',
  ],
  reasons: [
    'Primer contacto',
    'Seguimiento comercial',
    'Seguimiento de propuesta',
    'Agendar visita',
    'Validación técnica',
    'Validación de precio',
    'Validación de plazo',
    'Negociación en curso',
    'Coordinación de entrega',
    'Cobro/facturación',
    'Postventa',
    'Reclamo/incidencia',
    'Otro',
  ],
};

function normalizeItems(items?: string[]) {
  const values = items?.map((item) => item.trim()).filter(Boolean) ?? [];
  return values.length > 0 ? Array.from(new Set(values)) : [];
}

export function normalizeActivityCatalog(catalog?: Partial<ActivityCatalog>): ActivityCatalog {
  return {
    media: normalizeItems(catalog?.media).length
      ? normalizeItems(catalog?.media)
      : defaultActivityCatalog.media,
    reasons: normalizeItems(catalog?.reasons).length
      ? normalizeItems(catalog?.reasons)
      : defaultActivityCatalog.reasons,
  };
}

export function useActivityCatalog(enabled = true) {
  const { token } = useAuth();
  const [catalog, setCatalog] = useState<ActivityCatalog>(defaultActivityCatalog);

  useEffect(() => {
    if (!token || !enabled) {
      return;
    }

    let cancelled = false;
    const authToken = token;

    async function loadCatalog() {
      const payload = await apiRequest<{ catalog: ActivityCatalog }>(
        '/api/settings/activity-catalog',
        authToken
      );

      if (!cancelled) {
        setCatalog(normalizeActivityCatalog(payload.catalog));
      }
    }

    void loadCatalog().catch(() => {
      if (!cancelled) {
        setCatalog(defaultActivityCatalog);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, token]);

  return { catalog };
}
