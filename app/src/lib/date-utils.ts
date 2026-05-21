const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;

function parseDateOnlyParts(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  return { year, month, day };
}

export function formatDateOnly(
  value: string | null | undefined,
  fallback = 'Sin fecha',
  options?: Intl.DateTimeFormatOptions
) {
  const parts = parseDateOnlyParts(value);

  if (parts) {
    if (options) {
      return new Intl.DateTimeFormat('es-AR', options).format(
        new Date(parts.year, parts.month - 1, parts.day)
      );
    }

    return `${parts.day}/${parts.month}/${parts.year}`;
  }

  return value ? new Date(value).toLocaleDateString('es-AR', options) : fallback;
}

export function parseDateOnlyLocal(value: string | null | undefined) {
  const parts = parseDateOnlyParts(value);

  if (parts) {
    return new Date(parts.year, parts.month - 1, parts.day);
  }

  return value ? new Date(value) : null;
}

export function dateOnlyTimestamp(value: string | null | undefined) {
  const date = parseDateOnlyLocal(value);
  const timestamp = date?.getTime() ?? Number.NaN;

  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function formatDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function addDaysToDateInput(value: string, days: number) {
  const date = parseDateOnlyLocal(value) ?? new Date();
  date.setDate(date.getDate() + days);

  return formatDateInputValue(date);
}

export function formatTimeInputValue(date = new Date()) {
  const hours = `${date.getHours()}`.padStart(2, '0');
  const minutes = `${date.getMinutes()}`.padStart(2, '0');

  return `${hours}:${minutes}`;
}
