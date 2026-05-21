import { lazy, type ComponentType } from 'react';

const LAZY_RELOAD_STORAGE_KEY = 'crm-hts-lazy-route-reload';

function isDynamicImportError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  return /ChunkLoadError|Loading chunk|dynamically imported module|Failed to fetch|Importing a module script failed/i.test(
    message
  );
}

export function lazyWithReload<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const module = await factory();

      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(LAZY_RELOAD_STORAGE_KEY);
      }

      return module;
    } catch (error) {
      if (typeof window !== 'undefined' && isDynamicImportError(error)) {
        const currentUrl = window.location.href;
        const lastReloadUrl = window.sessionStorage.getItem(LAZY_RELOAD_STORAGE_KEY);

        if (lastReloadUrl !== currentUrl) {
          window.sessionStorage.setItem(LAZY_RELOAD_STORAGE_KEY, currentUrl);
          window.location.reload();

          return new Promise<{ default: T }>(() => undefined);
        }
      }

      throw error;
    }
  });
}
