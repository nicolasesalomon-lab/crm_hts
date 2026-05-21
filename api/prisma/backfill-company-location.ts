import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

type LocationCorrection = {
  city: string
  province: string
}

function normalizeKey(value: string) {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

const cabaAliases = [
  'caba',
  'capital',
  'capital federal',
  'ciudad autonoma de buenos aires',
  'ciudad autónoma de buenos aires',
  'ciudad de buenos aires',
  'cuidad autonoma de buenos aires',
]

const locationCorrections: Record<string, LocationCorrection> = Object.fromEntries(
  [
    ...cabaAliases.map((alias) => [
      alias,
      {
        city: 'C.A.B.A',
        province: 'C.A.B.A',
      },
    ]),
    ['buenos aires', { city: 'Buenos Aires', province: 'Buenos Aires' }],
    ['bs as', { city: 'Buenos Aires', province: 'Buenos Aires' }],
    ['buenos', { city: 'Buenos Aires', province: 'Buenos Aires' }],
    ['buenosaires', { city: 'Buenos Aires', province: 'Buenos Aires' }],
    ['buenos aires zona sur', { city: 'Gran Buenos Aires', province: 'Buenos Aires' }],
    ['gran buenos aires', { city: 'Gran Buenos Aires', province: 'Buenos Aires' }],
    ['burzaco, gran bs. as.', { city: 'Burzaco', province: 'Buenos Aires' }],
    ['avellaneda', { city: 'Avellaneda', province: 'Buenos Aires' }],
    ['aldo bonzi', { city: 'Aldo Bonzi', province: 'Buenos Aires' }],
    ['arrecifes', { city: 'Arrecifes', province: 'Buenos Aires' }],
    ['barracas', { city: 'Barracas', province: 'C.A.B.A' }],
    ['berazategui - ranelagh', { city: 'Ranelagh', province: 'Buenos Aires' }],
    ['bernal - buenos aires', { city: 'Bernal', province: 'Buenos Aires' }],
    ['berzategui', { city: 'Berazategui', province: 'Buenos Aires' }],
    ['bosques', { city: 'Bosques', province: 'Buenos Aires' }],
    ['beccar', { city: 'Béccar', province: 'Buenos Aires' }],
    ['c.a.b.a', { city: 'C.A.B.A', province: 'C.A.B.A' }],
    ['caballito', { city: 'C.A.B.A', province: 'C.A.B.A' }],
    ['canning', { city: 'Canning', province: 'Buenos Aires' }],
    ['cañuelas', { city: 'Cañuelas', province: 'Buenos Aires' }],
    ['canuelas', { city: 'Cañuelas', province: 'Buenos Aires' }],
    ['city bell', { city: 'City Bell', province: 'Buenos Aires' }],
    ['ciudad autonoma de bs. as.', { city: 'C.A.B.A', province: 'C.A.B.A' }],
    ['ciudad de buenos aires - villa crespo', { city: 'C.A.B.A', province: 'C.A.B.A' }],
    ['ciudad evita', { city: 'Ciudad Evita', province: 'Buenos Aires' }],
    ['ciudadela', { city: 'Ciudadela', province: 'Buenos Aires' }],
    ['claypole', { city: 'Claypole', province: 'Buenos Aires' }],
    ['coronel brandsen', { city: 'Coronel Brandsen', province: 'Buenos Aires' }],
    ['del viso', { city: 'Del Viso', province: 'Buenos Aires' }],
    ['el palomar', { city: 'El Palomar', province: 'Buenos Aires' }],
    ['el pato', { city: 'El Pato', province: 'Buenos Aires' }],
    ['escobar', { city: 'Escobar', province: 'Buenos Aires' }],
    ['floresta', { city: 'C.A.B.A', province: 'C.A.B.A' }],
    ['florida', { city: 'Florida', province: 'Buenos Aires' }],
    ['florida oeste', { city: 'Florida Oeste', province: 'Buenos Aires' }],
    ['florida, vicente lopez', { city: 'Florida', province: 'Buenos Aires' }],
    ['garin', { city: 'Garín', province: 'Buenos Aires' }],
    ['gdor.udaondo', { city: 'Gobernador Udaondo', province: 'Buenos Aires' }],
    ['general san martin - villa ballester', { city: 'Villa Ballester', province: 'Buenos Aires' }],
    ['lanus', { city: 'Lanús', province: 'Buenos Aires' }],
    ['moreno', { city: 'Moreno', province: 'Buenos Aires' }],
    ['quilmes', { city: 'Quilmes', province: 'Buenos Aires' }],
    ['pergamino', { city: 'Pergamino', province: 'Buenos Aires' }],
    ['munro', { city: 'Munro', province: 'Buenos Aires' }],
    ['san martin', { city: 'San Martín', province: 'Buenos Aires' }],
    ['merlo', { city: 'Merlo', province: 'Buenos Aires' }],
    ['lomas de zamora', { city: 'Lomas de Zamora', province: 'Buenos Aires' }],
    ['la plata', { city: 'La Plata', province: 'Buenos Aires' }],
    ['san miguel', { city: 'San Miguel', province: 'Buenos Aires' }],
    ['tigre', { city: 'Tigre', province: 'Buenos Aires' }],
    ['florencio varela', { city: 'Florencio Varela', province: 'Buenos Aires' }],
    ['temperley', { city: 'Temperley', province: 'Buenos Aires' }],
    ['mar del plata', { city: 'Mar del Plata', province: 'Buenos Aires' }],
    ['san isidro', { city: 'San Isidro', province: 'Buenos Aires' }],
    ['ezeiza', { city: 'Ezeiza', province: 'Buenos Aires' }],
    ['mercedes', { city: 'Mercedes', province: 'Buenos Aires' }],
    ['lujan', { city: 'Luján', province: 'Buenos Aires' }],
    ['caseros', { city: 'Caseros', province: 'Buenos Aires' }],
    ['vicente lopez', { city: 'Vicente López', province: 'Buenos Aires' }],
    ['general rodriguez', { city: 'General Rodríguez', province: 'Buenos Aires' }],
    ['tortuguitas', { city: 'Tortuguitas', province: 'Buenos Aires' }],
    ['virreyes', { city: 'Virreyes', province: 'Buenos Aires' }],
    ['muñiz', { city: 'Muñiz', province: 'Buenos Aires' }],
    ['muniz', { city: 'Muñiz', province: 'Buenos Aires' }],
    ['belen de escobar', { city: 'Belén de Escobar', province: 'Buenos Aires' }],
    ['campana', { city: 'Campana', province: 'Buenos Aires' }],
    ['moron', { city: 'Morón', province: 'Buenos Aires' }],
    ['castelar', { city: 'Castelar', province: 'Buenos Aires' }],
    ['martinez', { city: 'Martínez', province: 'Buenos Aires' }],
    ['tapiales', { city: 'Tapiales', province: 'Buenos Aires' }],
    ['bahia blanca', { city: 'Bahía Blanca', province: 'Buenos Aires' }],
    ['don torcuato', { city: 'Don Torcuato', province: 'Buenos Aires' }],
    ['monte grande', { city: 'Monte Grande', province: 'Buenos Aires' }],
    ['general arenales', { city: 'General Arenales', province: 'Buenos Aires' }],
    ['gonzalez catan', { city: 'González Catán', province: 'Buenos Aires' }],
    ['pacheco', { city: 'General Pacheco', province: 'Buenos Aires' }],
    ['benavidez', { city: 'Benavídez', province: 'Buenos Aires' }],
    ['berazategui', { city: 'Berazategui', province: 'Buenos Aires' }],
    ['villa raffo', { city: 'Villa Raffo', province: 'Buenos Aires' }],
    ['carlos spegazzini', { city: 'Carlos Spegazzini', province: 'Buenos Aires' }],
    ['chacabuco', { city: 'Chacabuco', province: 'Buenos Aires' }],
    ['arroyo seco', { city: 'Arroyo Seco', province: 'Santa Fe' }],
    ['carcaraña', { city: 'Carcarañá', province: 'Santa Fe' }],
    ['carcarana', { city: 'Carcarañá', province: 'Santa Fe' }],
    ['coronda', { city: 'Coronda', province: 'Santa Fe' }],
    ['diego de alvear', { city: 'Diego de Alvear', province: 'Santa Fe' }],
    ['estacion matilde', { city: 'Estación Matilde', province: 'Santa Fe' }],
    ['rosario', { city: 'Rosario', province: 'Santa Fe' }],
    ['rafaela', { city: 'Rafaela', province: 'Santa Fe' }],
    ['venado tuerto', { city: 'Venado Tuerto', province: 'Santa Fe' }],
    ['san lorenzo', { city: 'San Lorenzo', province: 'Santa Fe' }],
    ['esperanza', { city: 'Esperanza', province: 'Santa Fe' }],
    ['sauce viejo', { city: 'Sauce Viejo', province: 'Santa Fe' }],
    ['san gregorio', { city: 'San Gregorio', province: 'Santa Fe' }],
    ['cordoba', { city: 'Córdoba', province: 'Córdoba' }],
    ['cordoba capital', { city: 'Córdoba', province: 'Córdoba' }],
    ['córdoba capital', { city: 'Córdoba', province: 'Córdoba' }],
    ['colonia caroya', { city: 'Colonia Caroya', province: 'Córdoba' }],
    ['rio cuarto', { city: 'Río Cuarto', province: 'Córdoba' }],
    ['villa nueva', { city: 'Villa Nueva', province: 'Córdoba' }],
    ['monte maiz', { city: 'Monte Maíz', province: 'Córdoba' }],
    ['parana', { city: 'Paraná', province: 'Entre Ríos' }],
    ['chajari', { city: 'Chajarí', province: 'Entre Ríos' }],
    ['concordia', { city: 'Concordia', province: 'Entre Ríos' }],
    ['crespo', { city: 'Crespo', province: 'Entre Ríos' }],
    ['gualeguaychu', { city: 'Gualeguaychú', province: 'Entre Ríos' }],
    ['general galarza', { city: 'General Galarza', province: 'Entre Ríos' }],
    ['concepcion del uruguay', { city: 'Concepción del Uruguay', province: 'Entre Ríos' }],
    ['san salvador', { city: 'San Salvador', province: 'Entre Ríos' }],
    ['general pico', { city: 'General Pico', province: 'La Pampa' }],
    ['posadas', { city: 'Posadas', province: 'Misiones' }],
    ['corrientes', { city: 'Corrientes', province: 'Corrientes' }],
    ['corrientes capital', { city: 'Corrientes', province: 'Corrientes' }],
    ['mendoza', { city: 'Mendoza', province: 'Mendoza' }],
    ['san rafael', { city: 'San Rafael', province: 'Mendoza' }],
    ['san miguel de tucuman', { city: 'San Miguel de Tucumán', province: 'Tucumán' }],
    ['el manantial', { city: 'El Manantial', province: 'Tucumán' }],
    ['puerto madryn', { city: 'Puerto Madryn', province: 'Chubut' }],
    ['comodoro rivadavia', { city: 'Comodoro Rivadavia', province: 'Chubut' }],
    ['bariloche', { city: 'Bariloche', province: 'Río Negro' }],
    ['san luis', { city: 'San Luis', province: 'San Luis' }],
    ['montevideo', { city: 'Montevideo', province: 'Uruguay' }],
    ['florencio sanchez', { city: 'Florencio Sánchez', province: 'Uruguay' }],
    ['nueva palmira', { city: 'Nueva Palmira', province: 'Uruguay' }],
    ['rivera', { city: 'Rivera', province: 'Uruguay' }],
    ['santa cruz de la sierra', { city: 'Santa Cruz de la Sierra', province: 'Bolivia' }],
    ['anapolis', { city: 'Anápolis', province: 'Brasil' }],
    ['asuncion', { city: 'Asunción', province: 'Paraguay' }],
  ].map(([key, correction]) => [normalizeKey(String(key)), correction as LocationCorrection])
)

function correctLocation(city: string | null): LocationCorrection | null {
  if (!city?.trim()) {
    return null
  }

  const normalizedKey = normalizeKey(city)
  const correction = locationCorrections[normalizedKey]

  if (correction) {
    return correction
  }

  return {
    city: city
      .trim()
      .toLowerCase()
      .replace(/\b\p{L}/gu, (letter) => letter.toUpperCase()),
    province: '',
  }
}

async function main() {
  const companies = await prisma.company.findMany({
    select: { id: true, city: true, province: true },
  })
  let correctedCity = 0
  let populatedProvince = 0

  for (const company of companies) {
    const correction = correctLocation(company.city)

    if (!correction) {
      continue
    }

    const data: { city?: string; province?: string | null } = {}

    if (correction.city && correction.city !== company.city) {
      data.city = correction.city
      correctedCity += 1
    }

    if (!company.province && correction.province) {
      data.province = correction.province
      populatedProvince += 1
    }

    if (Object.keys(data).length > 0) {
      await prisma.company.update({
        where: { id: company.id },
        data,
      })
    }
  }

  console.log(
    JSON.stringify(
      {
        companies: companies.length,
        correctedCity,
        populatedProvince,
      },
      null,
      2
    )
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
