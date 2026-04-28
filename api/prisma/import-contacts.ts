import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { ContactStage, PrismaClient, Priority, Role } from '@prisma/client'
import XLSX from 'xlsx'

const prisma = new PrismaClient()

type RawRow = Record<string, unknown>

function normalizeText(value: unknown) {
  if (value === null || value === undefined) {
    return ''
  }

  return String(value).trim().replace(/\s+/g, ' ')
}

function normalizeName(value: string) {
  return normalizeText(value)
    .toLocaleLowerCase('es')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase('es') + part.slice(1))
    .join(' ')
}

function normalizeEmail(value: unknown) {
  const email = normalizeText(value).toLowerCase()

  if (!email || !email.includes('@')) {
    return null
  }

  return email
}

function normalizePhone(ddi: unknown, ddn: unknown, tel: unknown) {
  const joined = [normalizeText(ddi), normalizeText(ddn), normalizeText(tel)]
    .filter(Boolean)
    .join(' ')
    .replace(/[^\d+ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!joined || joined.includes('ERROR')) {
    return null
  }

  return joined
}

function normalizeBoolean(value: unknown) {
  const text = normalizeText(value).toLowerCase()
  return text === 'true' || text === '1' || text === 'si' || text === 'sí'
}

function getCell(row: RawRow, key: string) {
  return row[key] ?? row[key.trim()] ?? ''
}

function buildContactNotes(row: RawRow) {
  const parts = [
    `Fuente importada`,
    `LinkedIn: ${normalizeBoolean(getCell(row, 'Linkedin')) ? 'Sí' : 'No'}`,
    `Mailing: ${normalizeBoolean(getCell(row, 'Mailing')) ? 'Sí' : 'No'}`,
    `Dirección: ${normalizeText(getCell(row, 'Calle')) || '-'}`,
    `Localidad: ${normalizeText(getCell(row, 'Localidad')) || '-'}`,
    `Provincia: ${normalizeText(getCell(row, 'Provincia')) || '-'}`,
    `País: ${normalizeText(getCell(row, 'Pais')) || '-'}`,
    `Web: ${normalizeText(getCell(row, 'Web')) || '-'}`,
  ]

  return parts.join(' | ')
}

async function getNextProspectPosition() {
  const last = await prisma.contact.findFirst({
    where: { stage: ContactStage.PROSPECTO },
    orderBy: { position: 'desc' },
    select: { position: true },
  })

  return (last?.position ?? -1) + 1
}

function parseArguments(argv: string[]) {
  const [filePath, ...rest] = argv
  let ownerName: string | null = null

  for (let index = 0; index < rest.length; index += 1) {
    const current = rest[index]

    if (current === '--owner') {
      const nextValue = rest[index + 1]

      if (!nextValue) {
        throw new Error('Falta el valor para --owner')
      }

      ownerName = normalizeText(nextValue) || null
      index += 1
      continue
    }

    throw new Error(`Argumento no soportado: ${current}`)
  }

  return {
    filePath,
    ownerName,
  }
}

function loadWorkbook(absolutePath: string) {
  const extension = path.extname(absolutePath).toLowerCase()

  if (extension === '.csv' || extension === '.tsv') {
    const fileContents = fs.readFileSync(absolutePath, 'utf8')
    return XLSX.read(fileContents, {
      type: 'string',
      raw: false,
      cellDates: true,
      FS: extension === '.tsv' ? '\t' : ',',
    })
  }

  return XLSX.readFile(absolutePath, { raw: false, cellDates: true })
}

async function main() {
  const { filePath, ownerName } = parseArguments(process.argv.slice(2))

  if (!filePath) {
    throw new Error('Uso: npm run import:contacts -- <archivo.xlsx|csv|tsv> [--owner "Nombre Apellido"]')
  }

  if (ownerName) {
    const owner = await prisma.user.findFirst({
      where: {
        fullName: {
          equals: ownerName,
          mode: 'insensitive',
        },
        role: Role.USER,
        isActive: true,
      },
      select: {
        id: true,
        fullName: true,
      },
    })

    if (!owner) {
      throw new Error(`No existe un usuario activo asignable con nombre "${ownerName}"`)
    }
  }

  const absolutePath = path.resolve(process.cwd(), filePath)
  const workbook = loadWorkbook(absolutePath)
  const sheetName = workbook.SheetNames[0]

  if (!sheetName) {
    throw new Error('No se encontró ninguna hoja en el archivo')
  }

  const sheet = workbook.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json<RawRow>(sheet, {
    defval: '',
  })

  let createdCompanies = 0
  let updatedCompanies = 0
  let createdContacts = 0
  let updatedContacts = 0
  let skippedRows = 0
  let nextPosition = await getNextProspectPosition()

  for (const row of rows) {
    const companyName = normalizeText(getCell(row, 'Empresa'))
    const firstName = normalizeName(String(getCell(row, 'Nombre')))
    const lastName = normalizeName(String(getCell(row, 'Apellido')))
    const fullName = normalizeText(`${firstName} ${lastName}`)
    const email = normalizeEmail(getCell(row, 'Email'))

    if (!companyName || !fullName) {
      skippedRows += 1
      continue
    }

    const segment = normalizeText(getCell(row, 'Rubro')) || null
    const city = normalizeText(getCell(row, 'Localidad')) || null
    const website = normalizeText(getCell(row, 'Web')) || null
    const province = normalizeText(getCell(row, 'Provincia')) || null
    const country = normalizeText(getCell(row, 'Pais')) || null
    const phone = normalizePhone(getCell(row, 'DDI'), getCell(row, 'DDN'), getCell(row, 'Tel.'))
    const companyNotes = [website ? `Web: ${website}` : null, province ? `Provincia: ${province}` : null, country ? `País: ${country}` : null]
      .filter(Boolean)
      .join(' | ') || null

    const existingCompany = await prisma.company.findFirst({
      where: {
        name: {
          equals: companyName,
          mode: 'insensitive',
        },
      },
      select: { id: true, name: true, segment: true, city: true, notes: true },
    })

    const company = existingCompany
      ? await prisma.company.update({
          where: { id: existingCompany.id },
          data: {
            segment: existingCompany.segment || segment,
            city: existingCompany.city || city,
            notes: existingCompany.notes || companyNotes,
          },
        })
      : await prisma.company.create({
          data: {
            name: companyName,
            segment,
            city,
            notes: companyNotes,
          },
        })

    if (existingCompany) {
      updatedCompanies += 1
    } else {
      createdCompanies += 1
    }

    const existingContact = await prisma.contact.findFirst({
      where: {
        companyId: company.id,
        ...(email
          ? { email }
          : {
              fullName: {
                equals: fullName,
                mode: 'insensitive',
              },
            }),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
      },
    })

    const contactData = {
      companyId: company.id,
      fullName,
      stage: ContactStage.PROSPECTO,
      position: nextPosition,
      email,
      phone,
      city,
      priority: Priority.MEDIA,
      ownerName,
      notes: buildContactNotes(row),
    }

    if (existingContact) {
      await prisma.contact.update({
        where: { id: existingContact.id },
        data: {
          email: existingContact.email || email,
          phone,
          city,
          ownerName,
          notes: buildContactNotes(row),
        },
      })
      updatedContacts += 1
    } else {
      await prisma.contact.create({
        data: contactData,
      })
      createdContacts += 1
      nextPosition += 1
    }
  }

  console.log(
    JSON.stringify(
      {
        file: absolutePath,
        sheet: sheetName,
        rows: rows.length,
        createdCompanies,
        updatedCompanies,
        createdContacts,
        updatedContacts,
        skippedRows,
      },
      null,
      2
    )
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
