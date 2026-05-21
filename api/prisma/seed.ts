import 'dotenv/config'
import bcrypt from 'bcrypt'
import {
  ActivityType,
  CommitmentStatus,
  Currency,
  OpportunityStage,
  PrismaClient,
  Priority,
  ProjectDocumentType,
  ProjectStatus,
  Role,
} from '@prisma/client'
import { getDefaultAttachmentStorage } from '../src/lib/attachment-storage.js'

const prisma = new PrismaClient()

async function main() {
  const departments = [
    {
      key: 'ADMINISTRACION_GERENCIA',
      name: 'Administración/Gerencia',
      description: 'Dueños, gerencia y validaciones críticas.',
      position: 10,
    },
    {
      key: 'VENTAS',
      name: 'Ventas',
      description: 'Equipo comercial y seguimiento de oportunidades.',
      position: 20,
    },
    {
      key: 'COMEX',
      name: 'Comex',
      description: 'Importación, logística y tiempos de entrega.',
      position: 30,
    },
    {
      key: 'INGENIERIA',
      name: 'Ingeniería',
      description: 'Factibilidad, solución técnica y documentación.',
      position: 40,
    },
  ]

  const departmentCatalog = new Map<string, { id: string }>()

  for (const department of departments) {
    const savedDepartment = await prisma.department.upsert({
      where: { key: department.key },
      update: department,
      create: department,
      select: { id: true, key: true },
    })
    departmentCatalog.set(savedDepartment.key, { id: savedDepartment.id })
  }

  const branches = [
    { key: 'BUENOS_AIRES', name: 'Buenos Aires' },
    { key: 'TIERRA_DEL_FUEGO', name: 'Tierra del Fuego' },
  ]
  const branchCatalog = new Map<string, { id: string }>()

  for (const branch of branches) {
    const savedBranch = await prisma.branch.upsert({
      where: { key: branch.key },
      update: { name: branch.name, isActive: true },
      create: { ...branch, isActive: true },
      select: { id: true, key: true },
    })
    branchCatalog.set(savedBranch.key, { id: savedBranch.id })
  }

  const contactRoles = [
    {
      key: 'PRINCIPAL',
      label: 'Principal',
      description: 'Contacto principal de la oportunidad.',
      position: 10,
    },
    {
      key: 'DECISOR',
      label: 'Decisor',
      description: 'Persona con poder de decisión.',
      position: 20,
    },
    {
      key: 'TECNICO',
      label: 'Técnico',
      description: 'Referente técnico del cliente.',
      position: 30,
    },
    {
      key: 'COMPRAS',
      label: 'Compras',
      description: 'Referente de compras o abastecimiento.',
      position: 40,
    },
    {
      key: 'USUARIO',
      label: 'Usuario',
      description: 'Usuario operativo o beneficiario de la solución.',
      position: 50,
    },
    {
      key: 'OTRO',
      label: 'Otro',
      description: 'Rol no clasificado.',
      position: 60,
    },
  ]

  const contactRoleCatalog = new Map<string, { id: string }>()

  for (const role of contactRoles) {
    const savedRole = await prisma.contactRole.upsert({
      where: { key: role.key },
      update: role,
      create: role,
      select: { id: true, key: true },
    })
    contactRoleCatalog.set(savedRole.key, { id: savedRole.id })
  }

  await prisma.systemSetting.upsert({
    where: { key: 'activity_catalog' },
    update: {},
    create: {
      key: 'activity_catalog',
      description: 'Catálogo editable de medios y motivos para actividades del CRM',
      value: {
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
      },
    },
  })

  const adminEmail = 'admin@hts.local'
  const userEmail = 'user@hts.local'
  const readOnlyEmail = 'readonly@hts.local'
  const passwordHash = await bcrypt.hash('ChangeMe123!', 10)

  const adminUser = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      departmentId: departmentCatalog.get('ADMINISTRACION_GERENCIA')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
    create: {
      email: adminEmail,
      fullName: 'Administrador HTS',
      passwordHash,
      role: Role.ADMIN,
      departmentId: departmentCatalog.get('ADMINISTRACION_GERENCIA')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
  })

  const salesUser = await prisma.user.upsert({
    where: { email: userEmail },
    update: {
      departmentId: departmentCatalog.get('VENTAS')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
    create: {
      email: userEmail,
      fullName: 'Usuario HTS',
      passwordHash,
      role: Role.USER,
      departmentId: departmentCatalog.get('VENTAS')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
  })

  const engineeringUser = await prisma.user.upsert({
    where: { email: 'ingenieria@hts.local' },
    update: {
      departmentId: departmentCatalog.get('INGENIERIA')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
    create: {
      email: 'ingenieria@hts.local',
      fullName: 'Ingeniería HTS',
      passwordHash,
      role: Role.USER,
      departmentId: departmentCatalog.get('INGENIERIA')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
  })

  const comexUser = await prisma.user.upsert({
    where: { email: 'comex@hts.local' },
    update: {
      departmentId: departmentCatalog.get('COMEX')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
    },
    create: {
      email: 'comex@hts.local',
      fullName: 'Comex HTS',
      passwordHash,
      role: Role.USER,
      departmentId: departmentCatalog.get('COMEX')?.id,
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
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
      province: 'Buenos Aires',
      city: 'Buenos Aires',
      leadStage: OpportunityStage.CALIFICADO,
      accountType: 'Prospecto',
      relationshipStatus: 'En desarrollo',
      accountPotential: 'Medio',
      priority: Priority.ALTA,
      ownerName: htsUser,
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
              currency: Currency.USD,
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
                  medium: 'Reunión virtual',
                  reason: 'Validación técnica',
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
      province: 'Córdoba',
      city: 'Córdoba',
      leadStage: OpportunityStage.PROPUESTA_ENVIADA,
      accountType: 'Prospecto',
      relationshipStatus: 'En desarrollo',
      accountPotential: 'Alto',
      priority: Priority.MEDIA,
      ownerName: htsUser,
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
              currency: Currency.USD,
              probability: 40,
              potentialValue: 320000,
              nextAction: 'Follow up de propuesta',
              nextActionDate: new Date('2026-03-22'),
              lastActivityDate: new Date('2026-03-14'),
              notes: 'Esperan validación financiera.',
              score: 73,
              activities: [
                {
                  type: ActivityType.PROPUESTA,
                  medium: 'Email',
                  reason: 'Seguimiento comercial',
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
          channel: 'Teléfono',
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
    {
      name: 'Andes Medical',
      segment: 'Farmacéutica / Droguería',
      province: 'Santa Fe',
      city: 'Rosario',
      leadStage: OpportunityStage.NEGOCIACION,
      accountType: 'Cliente',
      relationshipStatus: 'Activo',
      accountPotential: 'Bajo',
      priority: Priority.ALTA,
      ownerName: htsUser,
      contacts: [
        {
          fullName: 'Paula Méndez',
          title: 'Jefa de compras',
          channel: 'Email',
          email: 'paula@andesmedical.demo',
          phone: '+54 341 555 0909',
          leadStage: OpportunityStage.NEGOCIACION,
          priority: Priority.ALTA,
          nextAction: 'Confirmar factura y entrega',
          nextActionDate: new Date('2026-03-25'),
          lastActivityDate: new Date('2026-03-18'),
          ownerName: htsUser,
          potentialValue: 42000,
          probability: 100,
          notes: 'Venta simple de repuestos con OC confirmada.',
          score: 88,
          opportunities: [
            {
              title: 'Repuestos críticos línea empaque',
              stage: OpportunityStage.NEGOCIACION,
              priority: Priority.ALTA,
              currency: Currency.ARS,
              probability: 100,
              potentialValue: 42000,
              nextAction: 'Confirmar factura y entrega',
              nextActionDate: new Date('2026-03-25'),
              lastActivityDate: new Date('2026-03-18'),
              notes: 'Venta simple tratada como proyecto hasta entrega y cobro.',
              score: 88,
              activities: [
                {
                  type: ActivityType.PROPUESTA,
                  medium: 'WhatsApp',
                  reason: 'Coordinación de entrega',
                  subject: 'Recepción de OC',
                  notes: 'Cliente confirmó compra y solicitó entrega prioritaria.',
                  happenedAt: new Date('2026-03-18'),
                  nextAction: 'Coordinar facturación',
                  nextActionDate: new Date('2026-03-20'),
                },
              ],
            },
          ],
        },
      ],
    },
  ]

	  for (const demoCompany of demoCompanies) {
    const company = await prisma.company.upsert({
      where: { name: demoCompany.name },
      update: {
        segment: demoCompany.segment,
        province: demoCompany.province,
        city: demoCompany.city,
        leadStage: demoCompany.leadStage,
        accountType: demoCompany.accountType,
        relationshipStatus: demoCompany.relationshipStatus,
        accountPotential: demoCompany.accountPotential,
        priority: demoCompany.priority,
        ownerName: demoCompany.ownerName,
      },
      create: {
        name: demoCompany.name,
        segment: demoCompany.segment,
        province: demoCompany.province,
        city: demoCompany.city,
        leadStage: demoCompany.leadStage,
        accountType: demoCompany.accountType,
        relationshipStatus: demoCompany.relationshipStatus,
        accountPotential: demoCompany.accountPotential,
        priority: demoCompany.priority,
        ownerName: demoCompany.ownerName,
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
		                ownerUserId: salesUser.id,
		                branchId: branchCatalog.get('BUENOS_AIRES')?.id,
		                currency: demoOpportunity.currency ?? Currency.USD,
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
		                ownerUserId: salesUser.id,
		                branchId: branchCatalog.get('BUENOS_AIRES')?.id,
		                currency: demoOpportunity.currency ?? Currency.USD,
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

        await prisma.opportunityContact.upsert({
          where: {
            opportunityId_contactId: {
              opportunityId: opportunity.id,
              contactId: contact.id,
            },
          },
          update: {
            roleId: contactRoleCatalog.get('PRINCIPAL')?.id,
            isPrimary: true,
          },
          create: {
            opportunityId: opportunity.id,
            contactId: contact.id,
            roleId: contactRoleCatalog.get('PRINCIPAL')?.id,
            isPrimary: true,
          },
        })

        for (const collaborator of [engineeringUser, comexUser]) {
          await prisma.opportunityCollaborator.upsert({
            where: {
              opportunityId_userId: {
                opportunityId: opportunity.id,
                userId: collaborator.id,
              },
            },
            update: {
              departmentId: collaborator.departmentId,
            },
            create: {
              opportunityId: opportunity.id,
              userId: collaborator.id,
              departmentId: collaborator.departmentId,
              roleLabel:
                collaborator.id === engineeringUser.id ? 'Validación técnica' : 'Plazos Comex',
            },
          })
        }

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
	                medium: demoActivity.medium,
	                reason: demoActivity.reason,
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
	                medium: demoActivity.medium,
	                reason: demoActivity.reason,
	                subject: demoActivity.subject,
                notes: demoActivity.notes,
                happenedAt: demoActivity.happenedAt,
                nextAction: demoActivity.nextAction,
                nextActionDate: demoActivity.nextActionDate,
              },
            })
	    }
	  }

  const orbital = await prisma.company.findUnique({ where: { name: 'Orbital Foods' } })
  const orbitalOpportunity = orbital
    ? await prisma.opportunity.findFirst({
        where: { companyId: orbital.id, title: 'Célula cobot empaque' },
      })
    : null

  if (orbital && orbitalOpportunity) {
    const existingTask = await prisma.internalTask.findFirst({
      where: {
        companyId: orbital.id,
        opportunityId: orbitalOpportunity.id,
        title: 'Validar layout y factibilidad técnica',
      },
    })

    const taskData = {
      companyId: orbital.id,
      opportunityId: orbitalOpportunity.id,
      requesterUserId: salesUser.id,
      assigneeUserId: engineeringUser.id,
      title: 'Validar layout y factibilidad técnica',
      description:
        'Confirmar si la célula propuesta entra en el espacio disponible informado por cliente.',
      priority: Priority.ALTA,
      neededBy: new Date('2026-03-19T12:00:00.000Z'),
      response: 'Ingeniería valida factibilidad con resguardo de seguridad perimetral.',
      respondedAt: new Date('2026-03-19T10:00:00.000Z'),
      resolvedAt: new Date('2026-03-19T10:00:00.000Z'),
      status: 'RESUELTA' as const,
    }

    const task = existingTask
      ? await prisma.internalTask.update({ where: { id: existingTask.id }, data: taskData })
      : await prisma.internalTask.create({ data: taskData })

    const existingCommitment = await prisma.commitment.findFirst({
      where: {
        taskId: task.id,
        title: 'Solución técnica validada',
      },
    })

    const commitmentData = {
      companyId: orbital.id,
      opportunityId: orbitalOpportunity.id,
      taskId: task.id,
      createdByUserId: engineeringUser.id,
      ownerUserId: salesUser.id,
      type: 'SOLUCION_VALIDADA',
      title: 'Solución técnica validada',
      value: 'Layout viable con vallado y mesa de transferencia.',
      dueDate: new Date('2026-03-20T00:00:00.000Z'),
      status: CommitmentStatus.CONFIRMADO,
      notes: 'Compromiso generado por seed para mostrar trazabilidad técnica.',
    }

    if (existingCommitment) {
      await prisma.commitment.update({
        where: { id: existingCommitment.id },
        data: commitmentData,
      })
    } else {
      await prisma.commitment.create({ data: commitmentData })
    }
  }

  const andes = await prisma.company.findUnique({ where: { name: 'Andes Medical' } })
  const andesOpportunity = andes
    ? await prisma.opportunity.findFirst({
        where: { companyId: andes.id, title: 'Repuestos críticos línea empaque' },
      })
    : null

  if (andes && andesOpportunity) {
    const projectAmounts = {
      amountNet: 42000,
      taxPercent: 21,
      taxAmount: 8820,
      amountGross: 50820,
    }

    const projectData = {
      ownerUserId: salesUser.id,
      title: andesOpportunity.title,
      status: ProjectStatus.CERRADO_COBRADO,
      currency: Currency.ARS,
      ...projectAmounts,
      purchaseOrderNumber: 'OC-DEMO-ANDES-001',
      purchaseOrderDate: new Date('2026-03-18T00:00:00.000Z'),
      purchaseOrderPaymentTerm: '30 días fecha factura',
      invoiceNumber: 'FC-DEMO-ANDES-001',
      invoiceDate: new Date('2026-03-21T00:00:00.000Z'),
      invoiceDueDate: new Date('2026-04-20T00:00:00.000Z'),
      billingNotes: 'Venta simple cerrada y cobrada para demostrar proyección anual.',
      collectedAmount: 50820,
      collectionExchangeRate: 1075.5,
      expectedDeliveryDate: new Date('2026-03-27T00:00:00.000Z'),
      committedDeliveryDate: new Date('2026-03-27T00:00:00.000Z'),
      startedAt: new Date('2026-03-18T00:00:00.000Z'),
      deliveredAt: new Date('2026-03-26T00:00:00.000Z'),
      finalizedAt: new Date('2026-03-26T00:00:00.000Z'),
      collectedAt: new Date('2026-03-29T00:00:00.000Z'),
      closedAt: new Date('2026-03-29T00:00:00.000Z'),
      branchId: branchCatalog.get('BUENOS_AIRES')?.id,
      notes: 'Demo de venta simple gestionada como proyecto hasta entrega y cobro.',
    }

    const project = await prisma.project.upsert({
      where: { opportunityId: andesOpportunity.id },
      update: projectData,
      create: {
        opportunityId: andesOpportunity.id,
        companyId: andes.id,
        ...projectData,
      },
    })

    await prisma.projectCollaborator.upsert({
      where: {
        projectId_userId: {
          projectId: project.id,
          userId: comexUser.id,
        },
      },
      update: {
        departmentId: comexUser.departmentId,
        roleLabel: 'Coordinación entrega',
      },
      create: {
        projectId: project.id,
        userId: comexUser.id,
        departmentId: comexUser.departmentId,
        roleLabel: 'Coordinación entrega',
      },
    })

    const existingPurchaseOrderDocument = await prisma.projectDocument.findFirst({
      where: {
        projectId: project.id,
        documentType: ProjectDocumentType.PURCHASE_ORDER,
      },
      select: { id: true },
    })

    if (!existingPurchaseOrderDocument) {
      const savedFile = await getDefaultAttachmentStorage().save({
        projectId: project.id,
        fileName: 'oc-demo-andes.txt',
        buffer: Buffer.from('Orden de compra demo Andes Medical'),
      })

      await prisma.projectDocument.create({
        data: {
          projectId: project.id,
          uploadedByUserId: salesUser.id,
          documentType: ProjectDocumentType.PURCHASE_ORDER,
          storageProvider: savedFile.storageProvider,
          storageKey: savedFile.storageKey,
          fileName: 'oc-demo-andes.txt',
          mimeType: 'text/plain',
          sizeBytes: savedFile.sizeBytes,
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
