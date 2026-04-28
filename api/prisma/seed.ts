import 'dotenv/config'
import bcrypt from 'bcrypt'
import { ActivityType, OpportunityStage, PrismaClient, Priority, Role } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const adminEmail = 'admin@hts.local'
  const userEmail = 'user@hts.local'
  const readOnlyEmail = 'readonly@hts.local'
  const passwordHash = await bcrypt.hash('ChangeMe123!', 10)

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      fullName: 'Administrador HTS',
      passwordHash,
      role: Role.ADMIN,
    },
  })

  await prisma.user.upsert({
    where: { email: userEmail },
    update: {},
    create: {
      email: userEmail,
      fullName: 'Usuario HTS',
      passwordHash,
      role: Role.USER,
    },
  })

  await prisma.user.upsert({
    where: { email: readOnlyEmail },
    update: {},
    create: {
      email: readOnlyEmail,
      fullName: 'Solo Lectura HTS',
      passwordHash,
      role: Role.READ_ONLY,
    },
  })

  const htsUser = 'Usuario HTS'
  const demoCompanies = [
    {
      name: 'Orbital Foods',
      segment: 'Línea blanca / Electrodomésticos',
      city: 'Buenos Aires',
      solutionLine: 'Cobots',
      contacts: [
        {
          fullName: 'Marina Costa',
          title: 'Gerente de ingeniería',
          channel: 'Email',
          email: 'marina@orbitalfoods.demo',
          phone: '+54 11 5555 0101',
          leadStage: OpportunityStage.CALIFICADO,
          priority: Priority.ALTA,
          nextAction: 'Enviar layout de célula',
          nextActionDate: new Date('2026-03-20'),
          lastActivityDate: new Date('2026-03-17'),
          ownerName: htsUser,
          potentialValue: 180000,
          probability: 55,
          notes: 'Interés en automatización de empaque.',
          score: 81,
          opportunities: [
            {
              title: 'Célula cobot empaque',
              stage: OpportunityStage.CALIFICADO,
              priority: Priority.ALTA,
              probability: 55,
              potentialValue: 180000,
              nextAction: 'Enviar layout de célula',
              nextActionDate: new Date('2026-03-20'),
              lastActivityDate: new Date('2026-03-17'),
              notes: 'Proyecto 2026 Q2',
              score: 81,
              activities: [
                {
                  type: ActivityType.REUNION,
                  subject: 'Reunión de descubrimiento',
                  notes: 'Validaron espacio disponible.',
                  happenedAt: new Date('2026-03-17'),
                  nextAction: 'Enviar layout de célula',
                  nextActionDate: new Date('2026-03-20'),
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'Nova Assembly',
      segment: 'EMS / CMs',
      city: 'Córdoba',
      solutionLine: 'SMT',
      contacts: [
        {
          fullName: 'Julián Paredes',
          title: 'Compras técnicas',
          channel: 'WhatsApp',
          email: 'julian@novaassembly.demo',
          phone: '+54 351 555 2244',
          leadStage: OpportunityStage.PROPUESTA_ENVIADA,
          priority: Priority.MEDIA,
          nextAction: 'Follow up de propuesta',
          nextActionDate: new Date('2026-03-22'),
          lastActivityDate: new Date('2026-03-14'),
          ownerName: htsUser,
          potentialValue: 320000,
          probability: 40,
          notes: 'Evaluando línea SMT compacta.',
          score: 73,
          opportunities: [
            {
              title: 'Línea SMT compacta',
              stage: OpportunityStage.PROPUESTA_ENVIADA,
              priority: Priority.MEDIA,
              probability: 40,
              potentialValue: 320000,
              nextAction: 'Follow up de propuesta',
              nextActionDate: new Date('2026-03-22'),
              lastActivityDate: new Date('2026-03-14'),
              notes: 'Esperan validación financiera.',
              score: 73,
              activities: [
                {
                  type: ActivityType.EMAIL,
                  subject: 'Envío de propuesta técnica',
                  notes: 'Se envió propuesta con alternativas.',
                  happenedAt: new Date('2026-03-14'),
                  nextAction: 'Follow up de propuesta',
                  nextActionDate: new Date('2026-03-22'),
                },
              ],
            },
          ],
        },
        {
          fullName: 'Lucía Gaitán',
          title: 'Producción',
          channel: 'Llamada',
          email: 'lucia@novaassembly.demo',
          phone: '+54 351 555 7788',
          leadStage: OpportunityStage.CONTACTADO,
          priority: Priority.BAJA,
          nextAction: 'Agendar visita',
          nextActionDate: new Date('2026-03-28'),
          lastActivityDate: new Date('2026-03-12'),
          ownerName: htsUser,
          potentialValue: 0,
          probability: 0,
          notes: 'Contacto operativo para planta.',
          score: 42,
          opportunities: [],
        },
      ],
    },
  ]

  for (const demoCompany of demoCompanies) {
    const company = await prisma.company.upsert({
      where: { name: demoCompany.name },
      update: {
        segment: demoCompany.segment,
        city: demoCompany.city,
        solutionLine: demoCompany.solutionLine,
      },
      create: {
        name: demoCompany.name,
        segment: demoCompany.segment,
        city: demoCompany.city,
        solutionLine: demoCompany.solutionLine,
      },
    })

    for (const demoContact of demoCompany.contacts) {
      const weightedAmount = (demoContact.potentialValue * demoContact.probability) / 100
      const existingContact = await prisma.contact.findFirst({
        where: {
          companyId: company.id,
          fullName: demoContact.fullName,
        },
      })

      const contact = existingContact
        ? await prisma.contact.update({
            where: { id: existingContact.id },
            data: {
              title: demoContact.title,
              channel: demoContact.channel,
              email: demoContact.email,
              phone: demoContact.phone,
              city: demoCompany.city,
              leadStage: demoContact.leadStage,
              priority: demoContact.priority,
              nextAction: demoContact.nextAction,
              nextActionDate: demoContact.nextActionDate,
              lastActivityDate: demoContact.lastActivityDate,
              ownerName: demoContact.ownerName,
              potentialValue: demoContact.potentialValue,
              probability: demoContact.probability,
              weightedAmount,
              notes: demoContact.notes,
              score: demoContact.score,
            },
          })
        : await prisma.contact.create({
            data: {
              companyId: company.id,
              fullName: demoContact.fullName,
              title: demoContact.title,
              channel: demoContact.channel,
              email: demoContact.email,
              phone: demoContact.phone,
              city: demoCompany.city,
              leadStage: demoContact.leadStage,
              priority: demoContact.priority,
              nextAction: demoContact.nextAction,
              nextActionDate: demoContact.nextActionDate,
              lastActivityDate: demoContact.lastActivityDate,
              ownerName: demoContact.ownerName,
              potentialValue: demoContact.potentialValue,
              probability: demoContact.probability,
              weightedAmount,
              notes: demoContact.notes,
              score: demoContact.score,
            },
          })

      for (const demoOpportunity of demoContact.opportunities) {
        const weightedOpportunityAmount =
          (demoOpportunity.potentialValue * demoOpportunity.probability) / 100
        const existingOpportunity = await prisma.opportunity.findFirst({
          where: {
            companyId: company.id,
            contactId: contact.id,
            title: demoOpportunity.title,
          },
        })

        const opportunity = existingOpportunity
          ? await prisma.opportunity.update({
              where: { id: existingOpportunity.id },
              data: {
                stage: demoOpportunity.stage,
                priority: demoOpportunity.priority,
                probability: demoOpportunity.probability,
                potentialValue: demoOpportunity.potentialValue,
                weightedAmount: weightedOpportunityAmount,
                nextAction: demoOpportunity.nextAction,
                nextActionDate: demoOpportunity.nextActionDate,
                lastActivityDate: demoOpportunity.lastActivityDate,
                notes: demoOpportunity.notes,
                score: demoOpportunity.score,
              },
            })
          : await prisma.opportunity.create({
              data: {
                companyId: company.id,
                contactId: contact.id,
                title: demoOpportunity.title,
                stage: demoOpportunity.stage,
                priority: demoOpportunity.priority,
                probability: demoOpportunity.probability,
                potentialValue: demoOpportunity.potentialValue,
                weightedAmount: weightedOpportunityAmount,
                nextAction: demoOpportunity.nextAction,
                nextActionDate: demoOpportunity.nextActionDate,
                lastActivityDate: demoOpportunity.lastActivityDate,
                notes: demoOpportunity.notes,
                score: demoOpportunity.score,
              },
            })

        for (const demoActivity of demoOpportunity.activities) {
          const existingActivity = await prisma.activity.findFirst({
            where: {
              companyId: company.id,
              contactId: contact.id,
              opportunityId: opportunity.id,
              subject: demoActivity.subject,
            },
          })

          if (existingActivity) {
            await prisma.activity.update({
              where: { id: existingActivity.id },
              data: {
                type: demoActivity.type,
                notes: demoActivity.notes,
                happenedAt: demoActivity.happenedAt,
                nextAction: demoActivity.nextAction,
                nextActionDate: demoActivity.nextActionDate,
              },
            })
          } else {
            await prisma.activity.create({
              data: {
                companyId: company.id,
                contactId: contact.id,
                opportunityId: opportunity.id,
                type: demoActivity.type,
                subject: demoActivity.subject,
                notes: demoActivity.notes,
                happenedAt: demoActivity.happenedAt,
                nextAction: demoActivity.nextAction,
                nextActionDate: demoActivity.nextActionDate,
              },
            })
          }
        }
      }
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (error) => {
    console.error(error)
    await prisma.$disconnect()
    process.exit(1)
  })
