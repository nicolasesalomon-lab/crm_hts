export function readStringParam(value: string | null, fallback = '') {
  return value?.trim() ?? fallback;
}

export function readEnumParam<T extends string>(
  value: string | null,
  options: readonly T[],
  fallback: T,
) {
  return value && options.includes(value as T) ? (value as T) : fallback;
}

export function updateSearchParams(
  current: URLSearchParams,
  updates: Record<string, string>,
) {
  const next = new URLSearchParams(current);

  Object.entries(updates).forEach(([key, value]) => {
    if (value) {
      next.set(key, value);
      return;
    }

    next.delete(key);
  });

  return next;
}
