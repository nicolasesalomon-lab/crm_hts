CREATE OR REPLACE FUNCTION normalize_location_label_for_caba(value TEXT)
RETURNS TEXT AS $$
  SELECT regexp_replace(
    lower(translate(value, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
    '[^a-z0-9]+',
    ' ',
    'g'
  );
$$ LANGUAGE SQL IMMUTABLE;

UPDATE "Company"
SET "province" = 'C.A.B.A'
WHERE "province" IS NOT NULL
  AND btrim(normalize_location_label_for_caba("province")) IN (
    'caba',
    'c a b a',
    'capital federal',
    'ciudad de buenos aires',
    'ciudad autonoma buenos aires',
    'ciudad autonoma de buenos aires',
    'ciudad autonoma de bs as'
  );

UPDATE "Company"
SET "city" = 'C.A.B.A'
WHERE "city" IS NOT NULL
  AND btrim(normalize_location_label_for_caba("city")) IN (
    'caba',
    'c a b a',
    'capital federal',
    'ciudad de buenos aires',
    'ciudad autonoma buenos aires',
    'ciudad autonoma de buenos aires',
    'ciudad autonoma de bs as'
  );

UPDATE "Contact"
SET "city" = 'C.A.B.A'
WHERE "city" IS NOT NULL
  AND btrim(normalize_location_label_for_caba("city")) IN (
    'caba',
    'c a b a',
    'capital federal',
    'ciudad de buenos aires',
    'ciudad autonoma buenos aires',
    'ciudad autonoma de buenos aires',
    'ciudad autonoma de bs as'
  );

DROP FUNCTION normalize_location_label_for_caba(TEXT);
