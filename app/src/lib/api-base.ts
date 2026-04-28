const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim() ?? '';

export function getApiUrl(path: string) {
  if (!configuredApiBase) {
    return path;
  }

  const normalizedBase = configuredApiBase.endsWith('/')
    ? configuredApiBase.slice(0, -1)
    : configuredApiBase;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  return `${normalizedBase}${normalizedPath}`;
}
