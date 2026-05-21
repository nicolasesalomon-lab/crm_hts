const cabaLocationAliases = new Set([
  'caba',
  'c a b a',
  'capital federal',
  'ciudad de buenos aires',
  'ciudad autonoma buenos aires',
  'ciudad autonoma de buenos aires',
  'ciudad autonoma de bs as',
]);

export const OTHER_COUNTRY_PROVINCE_OPTION = 'Otro país';

export const ARGENTINA_PROVINCE_OPTIONS = [
  'Buenos Aires',
  'C.A.B.A',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
  OTHER_COUNTRY_PROVINCE_OPTION,
] as const;

function normalizeLocationLookup(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function formatLocationLabel(value?: string | null) {
  const normalized = value?.trim().replace(/\s+/g, ' ') ?? '';

  if (!normalized) {
    return '';
  }

  return cabaLocationAliases.has(normalizeLocationLookup(normalized)) ? 'C.A.B.A' : normalized;
}

export function formatLocationParts(...parts: Array<string | null | undefined>) {
  return parts.map(formatLocationLabel).filter(Boolean).join(' · ');
}

function normalizeProvinceOption(value: string) {
  const normalized = formatLocationLabel(value);
  const option = ARGENTINA_PROVINCE_OPTIONS.find(
    (item) => normalizeLocationLookup(item) === normalizeLocationLookup(normalized)
  );

  return option ?? normalized;
}

export function parseProvinceSelection(value?: string | null) {
  return Array.from(
    new Set(
      (value ?? '')
        .split(',')
        .map((item) => normalizeProvinceOption(item.trim()))
        .filter(Boolean)
    )
  );
}

export function formatProvinceSelection(values: string[]) {
  return Array.from(new Set(values.map(normalizeProvinceOption).filter(Boolean))).join(', ');
}
