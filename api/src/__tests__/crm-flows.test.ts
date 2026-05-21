import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import {
  ActivityType,
  ChangeProposalStatus,
  Currency,
  NotificationStatus,
  NotificationSeverity,
  OpportunityStage,
  Prisma,
  Priority,
  ProjectStatus,
  Role,
} from '@prisma/client'
import type { FastifyInstance, InjectOptions } from 'fastify'
import { buildApp } from '../app.js'
import { getAttachmentStorage } from '../lib/attachment-storage.js'
import { ACTIVITY_CATALOG_KEY } from '../modules/settings/activity-catalog.js'

type TestIds = {
  users: string[]
  companies: string[]
  contacts: string[]
  opportunities: string[]
  activities: string[]
  attachments: string[]
  projectDocuments: string[]
  contactRoles: string[]
  projects: string[]
  tasks: string[]
  commitments: string[]
  projectionPlans: string[]
}

let app: FastifyInstance
let token: string
let actorUserId: string

const ids: TestIds = {
  users: [],
  companies: [],
  contacts: [],
  opportunities: [],
  activities: [],
  attachments: [],
  projectDocuments: [],
  contactRoles: [],
  projects: [],
  tasks: [],
  commitments: [],
  projectionPlans: [],
}

function uniqueLabel(label: string) {
  return `Smoke ${label} ${Date.now()} ${Math.random().toString(16).slice(2)}`
}

function authHeaders() {
  return {
    authorization: `Bearer ${token}`,
  }
}

async function apiRequest(method: InjectOptions['method'], url: string, body?: unknown) {
  const options: InjectOptions = {
    method,
    url,
    headers: {
      ...authHeaders(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    payload: body === undefined ? undefined : JSON.stringify(body),
  }

  return app.inject(options)
}

function jsonBody<T>(response: { json: () => unknown }): T {
  return response.json() as T
}

async function createOpportunityFixture(label: string) {
  const company = await app.prisma.company.create({
    data: {
      name: uniqueLabel(`${label} Company`),
      segment: 'Smoke test',
      city: 'Buenos Aires',
      solutionLine: 'CRM',
    },
  })
  ids.companies.push(company.id)

  const contact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel(`${label} Contact`),
      stage: 'PROSPECTO',
      priority: Priority.MEDIA,
    },
  })
  ids.contacts.push(contact.id)

  const opportunity = await app.prisma.opportunity.create({
    data: {
      companyId: company.id,
      contactId: contact.id,
      ownerUserId: actorUserId,
      title: uniqueLabel(`${label} Opportunity`),
      stage: OpportunityStage.CALIFICADO,
      priority: Priority.ALTA,
      probability: 60,
      potentialValue: '1000.00',
      weightedAmount: '600.00',
      currency: Currency.USD,
    },
  })
  ids.opportunities.push(opportunity.id)

  await app.prisma.opportunityContact.create({
    data: {
      opportunityId: opportunity.id,
      contactId: contact.id,
      isPrimary: true,
    },
  })

  return { company, contact, opportunity }
}

async function nextAvailableProjectionYear() {
  const existingPlans = await app.prisma.salesProjectionPlan.findMany({
    where: { year: { gte: 2070, lte: 2100 } },
    select: { year: true },
  })
  const usedYears = new Set(existingPlans.map((plan) => plan.year))

  for (let year = 2070; year <= 2100; year += 1) {
    if (!usedYears.has(year)) {
      return year
    }
  }

  throw new Error('No hay años libres para ejecutar el smoke test de proyección')
}

async function createApprovalCommitment(
  type: 'APROBACION_GERENCIA_CONVERSION' | 'DESCUENTO_APROBADO' | 'FECHA_ENTREGA_APROBADA',
  input: {
    companyId: string
    opportunityId: string
    projectId?: string | null
    title?: string
    value?: string
  }
) {
  const commitment = await app.prisma.commitment.create({
    data: {
      companyId: input.companyId,
      opportunityId: input.opportunityId,
      projectId: input.projectId ?? null,
      createdByUserId: actorUserId,
      ownerUserId: actorUserId,
      type,
      title: input.title ?? `Aprobación ${type}`,
      value: input.value ?? 'Aprobado por smoke test',
      status: 'CONFIRMADO',
    },
  })
  ids.commitments.push(commitment.id)

  return commitment
}

async function uploadPurchaseOrder(projectId: string) {
  const boundary = `crm-smoke-po-${Date.now()}`
  const fileContent = 'orden de compra smoke'
  const multipartPayload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="file"; filename="oc smoke.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n'
    ),
    Buffer.from(fileContent),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])

  const uploadResponse = await app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/purchase-order`,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: multipartPayload,
  })

  assert.equal(uploadResponse.statusCode, 201, uploadResponse.body)

  const uploadBody = jsonBody<{ document: { id: string } }>(uploadResponse)
  ids.projectDocuments.push(uploadBody.document.id)

  return uploadBody.document
}

async function uploadInvoice(
  projectId: string,
  input: {
    invoiceNumber: string
    invoiceDate?: string
    invoiceDueDate?: string
    billingNotes?: string
  }
) {
  const boundary = `crm-smoke-invoice-${Date.now()}`
  const fields = [
    ['invoiceNumber', input.invoiceNumber],
    ['invoiceDate', input.invoiceDate ?? '2026-04-30T00:00:00.000Z'],
    ['invoiceDueDate', input.invoiceDueDate ?? '2026-05-30T00:00:00.000Z'],
    ['billingNotes', input.billingNotes ?? 'Factura validada por smoke test.'],
  ]
  const fieldParts = fields.map(([name, value]) =>
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
        `${value}\r\n`
    )
  )
  const multipartPayload = Buffer.concat([
    ...fieldParts,
    Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="invoiceFile"; filename="factura smoke.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n'
    ),
    Buffer.from('factura smoke'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])

  const uploadResponse = await app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/invoice`,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: multipartPayload,
  })

  assert.equal(uploadResponse.statusCode, 201, uploadResponse.body)

  const uploadBody = jsonBody<{ document: { id: string } }>(uploadResponse)
  ids.projectDocuments.push(uploadBody.document.id)

  return uploadBody.document
}

async function markProjectDelivered(projectId: string, deliveredAt = '2026-05-01T00:00:00.000Z') {
  const boundary = `crm-smoke-delivery-${Date.now()}`
  const multipartPayload = Buffer.from(
    `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="deliveredAt"\r\n\r\n' +
      `${deliveredAt}\r\n` +
      `--${boundary}--\r\n`
  )

  const deliveryResponse = await app.inject({
    method: 'POST',
    url: `/api/projects/${projectId}/delivery-notes`,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: multipartPayload,
  })

  assert.equal(deliveryResponse.statusCode, 201, deliveryResponse.body)

  return jsonBody<{ project: { id: string; status: string; deliveredAt: string | null } }>(
    deliveryResponse
  )
}

async function closeProjectThroughChecklist(
  projectId: string,
  input: {
    invoiceNumber: string
    billingNotes?: string
    collectedAmount: number
    collectionExchangeRate?: number
  }
) {
  await uploadInvoice(projectId, {
    invoiceNumber: input.invoiceNumber,
    billingNotes: input.billingNotes,
  })
  await markProjectDelivered(projectId)

  const closureRequestResponse = await apiRequest('POST', `/api/projects/${projectId}/closure-requests`)
  assert.equal(closureRequestResponse.statusCode, 202, closureRequestResponse.body)

  const closureRequestBody = jsonBody<{ proposal: { id: string; status: string } }>(
    closureRequestResponse
  )
  assert.equal(closureRequestBody.proposal.status, ChangeProposalStatus.PENDIENTE)

  const reviewResponse = await apiRequest(
    'PATCH',
    `/api/projects/${projectId}/closure-requests/${closureRequestBody.proposal.id}/review`,
    {
      decision: 'APPROVE',
      response: 'Cierre validado por smoke test.',
      collectedAmount: input.collectedAmount,
      ...(input.collectionExchangeRate
        ? { collectionExchangeRate: input.collectionExchangeRate }
        : {}),
    }
  )
  assert.equal(reviewResponse.statusCode, 200, reviewResponse.body)

  return jsonBody<{
    project: {
      status: string
      invoiceNumber: string | null
      invoiceDate: string | null
      invoiceDueDate: string | null
      billingNotes: string | null
      collectedAmount: string | null
      collectionExchangeRate: string | null
      collectedAt: string | null
      closedAt: string | null
    }
    proposal: { id: string; status: string }
  }>(reviewResponse)
}

async function requestProjectConversion(
  opportunityId: string,
  requesterToken: string,
  input: { branchId?: string | null } = {}
) {
  const boundary = `crm-smoke-conversion-${Date.now()}`
  const fields: Array<[string, string]> = [
    ['title', uniqueLabel('Conversion Request Project')],
    ['amountNet', '1250'],
    ['currency', Currency.USD],
    ['taxPercent', '21'],
    ['discountPercent', '5'],
    ['purchaseOrderNumber', 'OC-SMOKE-REQUEST'],
    ['purchaseOrderDate', '2026-04-28T00:00:00.000Z'],
    ['purchaseOrderPaymentTerm', '30 días fecha factura'],
    ['notes', 'Solicitud de conversión cargada por smoke test.'],
  ]
  if (input.branchId) {
    fields.push(['branchId', input.branchId])
  }
  const fieldParts = fields.map(([name, value]) =>
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${name}"\r\n\r\n` +
        `${value}\r\n`
    )
  )
  const multipartPayload = Buffer.concat([
    ...fieldParts,
    Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="purchaseOrderFile"; filename="oc solicitud.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n'
    ),
    Buffer.from('orden de compra para solicitud de conversión'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])

  return app.inject({
    method: 'POST',
    url: `/api/opportunities/${opportunityId}/project-conversion-requests`,
    headers: {
      authorization: `Bearer ${requesterToken}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: multipartPayload,
  })
}

async function cleanup() {
  const storedProjectDocuments = await app.prisma.projectDocument.findMany({
    where: {
      OR: [{ id: { in: ids.projectDocuments } }, { projectId: { in: ids.projects } }],
    },
    select: { id: true, storageProvider: true, storageKey: true },
  })

  for (const document of storedProjectDocuments) {
    await getAttachmentStorage(document.storageProvider)
      .delete(document.storageKey)
      .catch(() => undefined)
  }

  const storedAttachments = await app.prisma.activityAttachment.findMany({
    where: {
      OR: [{ id: { in: ids.attachments } }, { activityId: { in: ids.activities } }],
    },
    select: { id: true, storageProvider: true, storageKey: true },
  })

  for (const attachment of storedAttachments) {
    await getAttachmentStorage(attachment.storageProvider)
      .delete(attachment.storageKey)
      .catch(() => undefined)
  }

  await app.prisma.activityAttachment.deleteMany({
    where: {
      OR: [{ id: { in: ids.attachments } }, { activityId: { in: ids.activities } }],
    },
  })
  await app.prisma.projectDocument.deleteMany({
    where: {
      OR: [{ id: { in: ids.projectDocuments } }, { projectId: { in: ids.projects } }],
    },
  })
  await app.prisma.notification.deleteMany({
    where: {
      OR: [
        { userId: { in: ids.users } },
        { taskId: { in: ids.tasks } },
        { activityId: { in: ids.activities } },
        { commitmentId: { in: ids.commitments } },
        { projectId: { in: ids.projects } },
        { opportunityId: { in: ids.opportunities } },
      ],
    },
  })
  await app.prisma.auditLog.deleteMany({
    where: {
      OR: [
        { actorUserId: { in: ids.users } },
        { entityId: { in: ids.projects } },
        { entityId: { in: ids.tasks } },
        { entityId: { in: ids.commitments } },
        { entityId: { in: ids.opportunities } },
        { entityId: { in: ids.activities } },
        { entityId: { in: ids.attachments } },
      ],
    },
  })
  await app.prisma.salesProjectionLine.deleteMany({
    where: {
      OR: [
        { planId: { in: ids.projectionPlans } },
        { companyId: { in: ids.companies } },
      ],
    },
  })
  await app.prisma.salesProjectionPlan.deleteMany({ where: { id: { in: ids.projectionPlans } } })
  await app.prisma.commitment.deleteMany({
    where: {
      OR: [
        { id: { in: ids.commitments } },
        { taskId: { in: ids.tasks } },
        { projectId: { in: ids.projects } },
        { opportunityId: { in: ids.opportunities } },
      ],
    },
  })
  await app.prisma.internalTask.deleteMany({
    where: {
      OR: [
        { id: { in: ids.tasks } },
        { projectId: { in: ids.projects } },
        { opportunityId: { in: ids.opportunities } },
      ],
    },
  })
  await app.prisma.project.deleteMany({
    where: {
      OR: [{ id: { in: ids.projects } }, { opportunityId: { in: ids.opportunities } }],
    },
  })
  await app.prisma.activity.deleteMany({
    where: {
      OR: [{ id: { in: ids.activities } }, { opportunityId: { in: ids.opportunities } }],
    },
  })
  await app.prisma.opportunityContact.deleteMany({
    where: { opportunityId: { in: ids.opportunities } },
  })
  await app.prisma.opportunityCollaborator.deleteMany({
    where: { opportunityId: { in: ids.opportunities } },
  })
  await app.prisma.opportunity.deleteMany({ where: { id: { in: ids.opportunities } } })
  await app.prisma.contact.deleteMany({ where: { id: { in: ids.contacts } } })
  await app.prisma.company.deleteMany({ where: { id: { in: ids.companies } } })
  await app.prisma.contactRole.deleteMany({ where: { id: { in: ids.contactRoles } } })
  await app.prisma.user.deleteMany({ where: { id: { in: ids.users } } })
}

before(async () => {
  app = await buildApp()

  const actor = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('admin').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Admin',
      role: Role.ADMIN,
    },
  })
  actorUserId = actor.id
  ids.users.push(actor.id)
  token = app.jwt.sign({
    sub: actor.id,
    email: actor.email,
    role: actor.role,
    departmentId: actor.departmentId,
  })
})

after(async () => {
  await cleanup()
  await app.close()
})

test('crea actividad inicial al cargar una oportunidad', async () => {
  const company = await app.prisma.company.create({
    data: {
      name: uniqueLabel('Opportunity Activity Company'),
      segment: 'Smoke test',
      city: 'Buenos Aires',
      solutionLine: 'CRM',
    },
  })
  ids.companies.push(company.id)

  const contact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel('Opportunity Activity Contact'),
      stage: 'PROSPECTO',
      priority: Priority.MEDIA,
    },
  })
  ids.contacts.push(contact.id)

  const nextActionDate = new Date('2026-06-01T00:00:00.000Z')
  const response = await apiRequest('POST', '/api/opportunities', {
    companyId: company.id,
    contactId: contact.id,
    contactIds: [contact.id],
    ownerUserId: actorUserId,
    title: 'Oportunidad con actividad inicial',
    stage: OpportunityStage.CALIFICADO,
    priority: Priority.ALTA,
    probability: 50,
    potentialValue: 5000,
    currency: Currency.USD,
    nextAction: 'Enviar propuesta inicial',
    nextActionDate: nextActionDate.toISOString(),
    notes: 'Alta de oportunidad creada por smoke test.',
    score: 70,
  })

  assert.equal(response.statusCode, 201, response.body)

  const body = jsonBody<{ opportunity: { id: string } }>(response)
  ids.opportunities.push(body.opportunity.id)

  const activity = await app.prisma.activity.findFirstOrThrow({
    where: { opportunityId: body.opportunity.id },
    select: {
      id: true,
      companyId: true,
      contactId: true,
      type: true,
      reason: true,
      subject: true,
      nextAction: true,
      nextActionDate: true,
    },
  })
  ids.activities.push(activity.id)

  assert.equal(activity.companyId, company.id)
  assert.equal(activity.contactId, contact.id)
  assert.equal(activity.type, ActivityType.OTRO)
  assert.equal(activity.reason, 'Alta de oportunidad')
  assert.equal(activity.subject, 'Alta de oportunidad: Oportunidad con actividad inicial')
  assert.equal(activity.nextAction, 'Enviar propuesta inicial')
  assert.equal(activity.nextActionDate?.toISOString(), nextActionDate.toISOString())

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: body.opportunity.id },
    select: { nextAction: true, nextActionDate: true, lastActivityDate: true },
  })
  const updatedContact = await app.prisma.contact.findUniqueOrThrow({
    where: { id: contact.id },
    select: { nextAction: true, nextActionDate: true, lastActivityDate: true },
  })

  assert.equal(updatedOpportunity.nextAction, 'Enviar propuesta inicial')
  assert.equal(updatedOpportunity.nextActionDate?.toISOString(), nextActionDate.toISOString())
  assert.ok(updatedOpportunity.lastActivityDate)
  assert.equal(updatedContact.nextAction, 'Enviar propuesta inicial')
  assert.equal(updatedContact.nextActionDate?.toISOString(), nextActionDate.toISOString())
  assert.ok(updatedContact.lastActivityDate)
})

test('bloquea edición directa de actividad desde una oportunidad', async () => {
  const { opportunity } = await createOpportunityFixture('Opportunity Activity Edit Block')
  const activityCountBefore = await app.prisma.activity.count({
    where: { opportunityId: opportunity.id },
  })

  const response = await apiRequest('PATCH', `/api/opportunities/${opportunity.id}`, {
    nextAction: 'Cambiar seguimiento desde edición',
    nextActionDate: '2026-06-15T00:00:00.000Z',
  })

  assert.equal(response.statusCode, 400, response.body)

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { nextAction: true, nextActionDate: true },
  })
  const activityCountAfter = await app.prisma.activity.count({
    where: { opportunityId: opportunity.id },
  })

  assert.equal(updatedOpportunity.nextAction, null)
  assert.equal(updatedOpportunity.nextActionDate, null)
  assert.equal(activityCountAfter, activityCountBefore)
})

test('rechaza etapas comerciales fuera del pipeline activo', async () => {
  const { company, contact } = await createOpportunityFixture('Invalid Stage Guard')

  const createResponse = await apiRequest('POST', '/api/opportunities', {
    companyId: company.id,
    contactId: contact.id,
    contactIds: [contact.id],
    title: 'Oportunidad con etapa removida',
    stage: OpportunityStage.REUNION_AGENDADA,
    priority: Priority.MEDIA,
    probability: 30,
    potentialValue: 900,
    currency: Currency.USD,
  })
  assert.equal(createResponse.statusCode, 400, createResponse.body)
  assert.match(createResponse.body, /Etapa comercial no válida/i)

  const queryResponse = await apiRequest('GET', `/api/opportunities?stage=${OpportunityStage.ON_HOLD}`)
  assert.equal(queryResponse.statusCode, 400, queryResponse.body)
  assert.match(queryResponse.body, /Etapa comercial no válida/i)

  const companyResponse = await apiRequest('POST', '/api/companies', {
    name: uniqueLabel('Invalid Lead Stage Company'),
    leadStage: OpportunityStage.GANADO,
  })
  assert.equal(companyResponse.statusCode, 400, companyResponse.body)
  assert.match(companyResponse.body, /Etapa comercial no válida/i)
})

test('expone sucursales, asigna branch explícito y filtra solo oportunidades perdidas', async () => {
  const branchesResponse = await apiRequest('GET', '/api/users/branches')
  assert.equal(branchesResponse.statusCode, 200, branchesResponse.body)

  const branchesBody = jsonBody<{
    branches: Array<{ id: string; key: string; name: string; isActive: boolean }>
  }>(branchesResponse)
  const branch = branchesBody.branches.find((item) => item.key === 'TIERRA_DEL_FUEGO')
  assert.ok(branch)

  const company = await app.prisma.company.create({
    data: {
      name: uniqueLabel('Branch Opportunity Company'),
      segment: 'Smoke test',
      city: 'Ushuaia',
    },
  })
  ids.companies.push(company.id)

  const contact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel('Branch Opportunity Contact'),
      priority: Priority.MEDIA,
    },
  })
  ids.contacts.push(contact.id)

  const branchOpportunityResponse = await apiRequest('POST', '/api/opportunities', {
    companyId: company.id,
    contactId: contact.id,
    contactIds: [contact.id],
    branchId: branch.id,
    title: uniqueLabel('Explicit Branch Opportunity'),
    stage: OpportunityStage.CALIFICADO,
    priority: Priority.MEDIA,
    probability: 50,
    potentialValue: 1000,
    currency: Currency.USD,
    nextAction: 'Seguimiento de sucursal',
    nextActionDate: '2026-06-10T00:00:00.000Z',
  })
  assert.equal(branchOpportunityResponse.statusCode, 201, branchOpportunityResponse.body)

  const branchOpportunityBody = jsonBody<{
    opportunity: { id: string; branchId: string | null; branch: { id: string; key: string } | null }
  }>(branchOpportunityResponse)
  ids.opportunities.push(branchOpportunityBody.opportunity.id)
  assert.equal(branchOpportunityBody.opportunity.branchId, branch.id)
  assert.equal(branchOpportunityBody.opportunity.branch?.key, 'TIERRA_DEL_FUEGO')

  const { opportunity: activeOpportunity } = await createOpportunityFixture('Lost Filter Active')
  const { opportunity: lostOpportunity } = await createOpportunityFixture('Lost Filter Lost')

  const lostResponse = await apiRequest('POST', `/api/opportunities/${lostOpportunity.id}/lost`, {
    reason: 'Precio',
    notes: 'Marcada como perdida por smoke test.',
  })
  assert.equal(lostResponse.statusCode, 200, lostResponse.body)

  const activeResponse = await apiRequest('GET', '/api/opportunities')
  assert.equal(activeResponse.statusCode, 200, activeResponse.body)
  const activeBody = jsonBody<{ opportunities: Array<{ id: string; lostAt: string | null }> }>(
    activeResponse
  )
  assert.ok(activeBody.opportunities.some((item) => item.id === activeOpportunity.id))
  assert.equal(activeBody.opportunities.some((item) => item.id === lostOpportunity.id), false)

  const onlyLostResponse = await apiRequest('GET', '/api/opportunities?outcome=lost')
  assert.equal(onlyLostResponse.statusCode, 200, onlyLostResponse.body)
  const onlyLostBody = jsonBody<{ opportunities: Array<{ id: string; lostAt: string | null }> }>(
    onlyLostResponse
  )
  assert.ok(onlyLostBody.opportunities.some((item) => item.id === lostOpportunity.id))
  assert.equal(onlyLostBody.opportunities.some((item) => item.id === activeOpportunity.id), false)
  assert.equal(
    onlyLostBody.opportunities.some((item) => item.id === branchOpportunityBody.opportunity.id),
    false
  )
  assert.ok(onlyLostBody.opportunities.every((item) => item.lostAt))
})

test('expone métricas de dashboard desde proyectos cerrados y respeta lectura global', async () => {
  const readOnly = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('metrics readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Metrics Readonly',
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(readOnly.id)
  const readOnlyToken = app.jwt.sign({
    sub: readOnly.id,
    email: readOnly.email,
    role: readOnly.role,
    departmentId: readOnly.departmentId,
  })

  const { company, contact, opportunity: closedOpportunity } =
    await createOpportunityFixture('Dashboard Closed Project')
  const project = await app.prisma.project.create({
    data: {
      opportunityId: closedOpportunity.id,
      companyId: company.id,
      ownerUserId: actorUserId,
      title: uniqueLabel('Dashboard Closed Project'),
      status: ProjectStatus.CERRADO_COBRADO,
      currency: Currency.USD,
      amountNet: '5000.00',
      taxPercent: '0',
      taxAmount: '0',
      amountGross: '5000.00',
      collectedAmount: '5000.00',
      collectedAt: new Date('2026-05-01T00:00:00.000Z'),
      closedAt: new Date('2026-05-01T00:00:00.000Z'),
    },
  })
  ids.projects.push(project.id)

  const lostOpportunity = await app.prisma.opportunity.create({
    data: {
      companyId: company.id,
      contactId: contact.id,
      ownerUserId: actorUserId,
      title: uniqueLabel('Dashboard Lost Opportunity'),
      stage: OpportunityStage.NEGOCIACION,
      priority: Priority.MEDIA,
      probability: 20,
      potentialValue: '2000.00',
      weightedAmount: '400.00',
      currency: Currency.USD,
      lostAt: new Date('2026-05-02T00:00:00.000Z'),
      lostReason: 'Precio',
    },
  })
  ids.opportunities.push(lostOpportunity.id)

  const adminResponse = await apiRequest('GET', '/api/dashboard/metrics')
  assert.equal(adminResponse.statusCode, 200, adminResponse.body)
  const adminBody = jsonBody<{
    metrics: {
      oportunidadesGanadas: number
      oportunidadesPerdidas: number
      tasaCierre: number
    }
  }>(adminResponse)
  assert.ok(adminBody.metrics.oportunidadesGanadas >= 1)
  assert.ok(adminBody.metrics.oportunidadesPerdidas >= 1)
  assert.ok(adminBody.metrics.tasaCierre > 0)

  const readOnlyResponse = await app.inject({
    method: 'GET',
    url: '/api/dashboard/metrics',
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyResponse.statusCode, 200, readOnlyResponse.body)
  const readOnlyBody = jsonBody<{ metrics: { oportunidadesGanadas: number } }>(readOnlyResponse)
  assert.ok(readOnlyBody.metrics.oportunidadesGanadas >= 1)
})

test('valida contacto con email o teléfono y etapa comercial en empresa', async () => {
  const companyResponse = await apiRequest('POST', '/api/companies', {
    name: uniqueLabel('Contact Validation Company'),
    segment: 'Smoke test',
    province: 'Buenos Aires',
    city: 'La Plata',
    leadStage: OpportunityStage.CONTACTADO,
    accountType: 'Prospecto',
    relationshipStatus: 'En desarrollo',
    accountPotential: 'Alto',
    priority: Priority.ALTA,
    ownerName: 'Smoke Test Admin',
    solutionLine: 'CRM',
  })
  assert.equal(companyResponse.statusCode, 201, companyResponse.body)
  const companyBody = jsonBody<{
    company: {
      id: string
      province: string | null
      city: string | null
      leadStage: OpportunityStage | null
      accountType: string | null
      relationshipStatus: string | null
      accountPotential: string | null
      priority: Priority | null
      ownerName: string | null
      solutionLine: string | null
    }
  }>(companyResponse)
  ids.companies.push(companyBody.company.id)
  assert.equal(companyBody.company.province, 'Buenos Aires')
  assert.equal(companyBody.company.city, 'La Plata')
  assert.equal(companyBody.company.leadStage, OpportunityStage.CONTACTADO)
  assert.equal(companyBody.company.accountType, 'Prospecto')
  assert.equal(companyBody.company.relationshipStatus, 'En desarrollo')
  assert.equal(companyBody.company.accountPotential, 'Alto')
  assert.equal(companyBody.company.priority, Priority.ALTA)
  assert.equal(companyBody.company.ownerName, 'Smoke Test Admin')
  assert.equal(companyBody.company.solutionLine, null)

  const invalidContactResponse = await apiRequest('POST', '/api/contacts', {
    companyId: companyBody.company.id,
    fullName: uniqueLabel('Contact Without Channel'),
    priority: Priority.MEDIA,
  })
  assert.equal(invalidContactResponse.statusCode, 400, invalidContactResponse.body)
  assert.match(invalidContactResponse.body, /email o teléfono/i)

  const phoneOnlyResponse = await apiRequest('POST', '/api/contacts', {
    companyId: companyBody.company.id,
    fullName: uniqueLabel('Contact With Phone'),
    phone: '+54 11 5555 9999',
    priority: Priority.MEDIA,
  })
  assert.equal(phoneOnlyResponse.statusCode, 201, phoneOnlyResponse.body)
  const phoneOnlyBody = jsonBody<{
    contact: { id: string; email: string | null; phone: string | null; leadStage: OpportunityStage | null }
  }>(phoneOnlyResponse)
  ids.contacts.push(phoneOnlyBody.contact.id)
  assert.equal(phoneOnlyBody.contact.email, null)
  assert.equal(phoneOnlyBody.contact.phone, '+54 11 5555 9999')
  assert.equal(phoneOnlyBody.contact.leadStage, null)
})

test('filtra actividades por responsable y colaboración', async () => {
  const owner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('activity owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: uniqueLabel('Activity Owner'),
      role: Role.USER,
    },
  })
  const outsider = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('activity outsider').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: uniqueLabel('Activity Outsider'),
      role: Role.USER,
    },
  })
  const readOnly = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('activity readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: uniqueLabel('Activity Readonly'),
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(owner.id, outsider.id, readOnly.id)

  const ownerToken = app.jwt.sign({
    sub: owner.id,
    email: owner.email,
    role: owner.role,
    departmentId: owner.departmentId,
  })

  const ownerCompany = await app.prisma.company.create({
    data: { name: uniqueLabel('Activity Owner Company'), ownerName: owner.fullName },
  })
  const outsiderCompany = await app.prisma.company.create({
    data: { name: uniqueLabel('Activity Outsider Company'), ownerName: outsider.fullName },
  })
  ids.companies.push(ownerCompany.id, outsiderCompany.id)

  const ownerContact = await app.prisma.contact.create({
    data: {
      companyId: ownerCompany.id,
      fullName: uniqueLabel('Activity Owner Contact'),
      ownerName: owner.fullName,
    },
  })
  const outsiderContact = await app.prisma.contact.create({
    data: {
      companyId: outsiderCompany.id,
      fullName: uniqueLabel('Activity Outsider Contact'),
      ownerName: outsider.fullName,
    },
  })
  ids.contacts.push(ownerContact.id, outsiderContact.id)

  const createOpportunity = (input: {
    companyId: string
    contactId: string
    ownerUserId: string
    title: string
    stage?: OpportunityStage
    collaboratorUserId?: string
  }) =>
    app.prisma.opportunity.create({
      data: {
        companyId: input.companyId,
        contactId: input.contactId,
        ownerUserId: input.ownerUserId,
        title: input.title,
        stage: input.stage ?? OpportunityStage.CALIFICADO,
        priority: Priority.MEDIA,
        probability: 50,
        potentialValue: '1000.00',
        weightedAmount: '500.00',
        currency: Currency.USD,
        ...(input.collaboratorUserId
          ? { collaborators: { create: [{ userId: input.collaboratorUserId }] } }
          : {}),
      },
    })

  const ownedOpportunity = await createOpportunity({
    companyId: ownerCompany.id,
    contactId: ownerContact.id,
    ownerUserId: owner.id,
    title: uniqueLabel('Owned Activity Opportunity'),
  })
  const collaboratorOpportunity = await createOpportunity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    ownerUserId: outsider.id,
    title: uniqueLabel('Collaborator Activity Opportunity'),
    collaboratorUserId: owner.id,
  })
  const hiddenOpportunity = await createOpportunity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    ownerUserId: outsider.id,
    title: uniqueLabel('Hidden Activity Opportunity'),
  })
  const collaboratorProjectOpportunity = await createOpportunity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    ownerUserId: outsider.id,
    title: uniqueLabel('Collaborator Activity Project Opportunity'),
    stage: OpportunityStage.NEGOCIACION,
  })
  const hiddenProjectOpportunity = await createOpportunity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    ownerUserId: outsider.id,
    title: uniqueLabel('Hidden Activity Project Opportunity'),
    stage: OpportunityStage.NEGOCIACION,
  })
  ids.opportunities.push(
    ownedOpportunity.id,
    collaboratorOpportunity.id,
    hiddenOpportunity.id,
    collaboratorProjectOpportunity.id,
    hiddenProjectOpportunity.id
  )

  const collaboratorProject = await app.prisma.project.create({
    data: {
      opportunityId: collaboratorProjectOpportunity.id,
      companyId: outsiderCompany.id,
      ownerUserId: outsider.id,
      title: uniqueLabel('Collaborator Activity Project'),
      amountNet: '1000.00',
      taxAmount: '0.00',
      amountGross: '1000.00',
      collaborators: { create: [{ userId: owner.id }] },
    },
  })
  const hiddenProject = await app.prisma.project.create({
    data: {
      opportunityId: hiddenProjectOpportunity.id,
      companyId: outsiderCompany.id,
      ownerUserId: outsider.id,
      title: uniqueLabel('Hidden Activity Project'),
      amountNet: '1000.00',
      taxAmount: '0.00',
      amountGross: '1000.00',
    },
  })
  ids.projects.push(collaboratorProject.id, hiddenProject.id)

  const createActivity = (data: {
    companyId: string
    contactId?: string | null
    opportunityId?: string | null
    projectId?: string | null
    subject: string
  }) =>
    app.prisma.activity.create({
      data: {
        companyId: data.companyId,
        contactId: data.contactId ?? null,
        opportunityId: data.opportunityId ?? null,
        projectId: data.projectId ?? null,
        type: ActivityType.LLAMADA,
        subject: data.subject,
        happenedAt: new Date('2026-05-01T09:00:00.000Z'),
      },
    })

  const ownStandalone = await createActivity({
    companyId: ownerCompany.id,
    contactId: ownerContact.id,
    subject: 'Actividad propia por contacto',
  })
  const hiddenStandalone = await createActivity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    subject: 'Actividad oculta por contacto',
  })
  const ownedOpportunityActivity = await createActivity({
    companyId: ownerCompany.id,
    contactId: ownerContact.id,
    opportunityId: ownedOpportunity.id,
    subject: 'Actividad de oportunidad propia',
  })
  const collaboratorOpportunityActivity = await createActivity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    opportunityId: collaboratorOpportunity.id,
    subject: 'Actividad de oportunidad colaborada',
  })
  const hiddenOpportunityActivity = await createActivity({
    companyId: outsiderCompany.id,
    contactId: outsiderContact.id,
    opportunityId: hiddenOpportunity.id,
    subject: 'Actividad de oportunidad oculta',
  })
  const collaboratorProjectActivity = await createActivity({
    companyId: outsiderCompany.id,
    projectId: collaboratorProject.id,
    subject: 'Actividad de proyecto colaborado',
  })
  const hiddenProjectActivity = await createActivity({
    companyId: outsiderCompany.id,
    projectId: hiddenProject.id,
    subject: 'Actividad de proyecto oculto',
  })
  ids.activities.push(
    ownStandalone.id,
    hiddenStandalone.id,
    ownedOpportunityActivity.id,
    collaboratorOpportunityActivity.id,
    hiddenOpportunityActivity.id,
    collaboratorProjectActivity.id,
    hiddenProjectActivity.id
  )

  const ownerListResponse = await app.inject({
    method: 'GET',
    url: '/api/activities',
    headers: { authorization: `Bearer ${ownerToken}` },
  })
  assert.equal(ownerListResponse.statusCode, 200, ownerListResponse.body)
  const ownerList = jsonBody<{ activities: Array<{ id: string }> }>(ownerListResponse)
  const ownerVisibleActivityIds = new Set(ownerList.activities.map((activity) => activity.id))

  assert.ok(ownerVisibleActivityIds.has(ownStandalone.id))
  assert.ok(ownerVisibleActivityIds.has(ownedOpportunityActivity.id))
  assert.ok(ownerVisibleActivityIds.has(collaboratorOpportunityActivity.id))
  assert.ok(ownerVisibleActivityIds.has(collaboratorProjectActivity.id))
  assert.equal(ownerVisibleActivityIds.has(hiddenStandalone.id), false)
  assert.equal(ownerVisibleActivityIds.has(hiddenOpportunityActivity.id), false)
  assert.equal(ownerVisibleActivityIds.has(hiddenProjectActivity.id), false)

  const hiddenDetailResponse = await app.inject({
    method: 'GET',
    url: `/api/activities/${hiddenOpportunityActivity.id}`,
    headers: { authorization: `Bearer ${ownerToken}` },
  })
  assert.equal(hiddenDetailResponse.statusCode, 404, hiddenDetailResponse.body)

  const adminListResponse = await apiRequest('GET', '/api/activities')
  assert.equal(adminListResponse.statusCode, 200, adminListResponse.body)
  const adminList = jsonBody<{ activities: Array<{ id: string }> }>(adminListResponse)
  const adminVisibleActivityIds = new Set(adminList.activities.map((activity) => activity.id))
  assert.ok(adminVisibleActivityIds.has(hiddenStandalone.id))
  assert.ok(adminVisibleActivityIds.has(hiddenOpportunityActivity.id))
  assert.ok(adminVisibleActivityIds.has(hiddenProjectActivity.id))

  const readOnlyToken = app.jwt.sign({
    sub: readOnly.id,
    email: readOnly.email,
    role: readOnly.role,
    departmentId: readOnly.departmentId,
  })
  const readOnlyListResponse = await app.inject({
    method: 'GET',
    url: '/api/activities',
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyListResponse.statusCode, 200, readOnlyListResponse.body)
  const readOnlyList = jsonBody<{ activities: Array<{ id: string }> }>(readOnlyListResponse)
  const readOnlyVisibleActivityIds = new Set(readOnlyList.activities.map((activity) => activity.id))
  assert.ok(readOnlyVisibleActivityIds.has(hiddenStandalone.id))
  assert.ok(readOnlyVisibleActivityIds.has(hiddenOpportunityActivity.id))
  assert.ok(readOnlyVisibleActivityIds.has(hiddenProjectActivity.id))
})

test('restringe oportunidades a responsable, colaboradores y administradores', async () => {
  const owner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Opportunity Owner',
      role: Role.USER,
    },
  })
  const collaborator = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('collaborator').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Opportunity Collaborator',
      role: Role.USER,
    },
  })
  const outsider = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('opportunity outsider').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Opportunity Outsider',
      role: Role.USER,
    },
  })
  const readOnly = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('opportunity readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Opportunity Readonly',
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(owner.id, collaborator.id, outsider.id, readOnly.id)

  const ownerToken = app.jwt.sign({
    sub: owner.id,
    email: owner.email,
    role: owner.role,
    departmentId: owner.departmentId,
  })
  const collaboratorToken = app.jwt.sign({
    sub: collaborator.id,
    email: collaborator.email,
    role: collaborator.role,
    departmentId: collaborator.departmentId,
  })
  const outsiderToken = app.jwt.sign({
    sub: outsider.id,
    email: outsider.email,
    role: outsider.role,
    departmentId: outsider.departmentId,
  })
  const readOnlyToken = app.jwt.sign({
    sub: readOnly.id,
    email: readOnly.email,
    role: readOnly.role,
    departmentId: readOnly.departmentId,
  })

  const company = await app.prisma.company.create({
    data: {
      name: uniqueLabel('Permission Opportunity Company'),
      segment: 'Smoke test',
      city: 'Buenos Aires',
      solutionLine: 'CRM',
    },
  })
  ids.companies.push(company.id)

  const contact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel('Permission Opportunity Contact'),
      stage: 'PROSPECTO',
      priority: Priority.MEDIA,
    },
  })
  ids.contacts.push(contact.id)

  const createResponse = await app.inject({
    method: 'POST',
    url: '/api/opportunities',
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({
      companyId: company.id,
      contactId: contact.id,
      contactIds: [contact.id],
      ownerUserId: collaborator.id,
      collaboratorUserIds: [collaborator.id, owner.id],
      title: 'Oportunidad con permisos',
      stage: OpportunityStage.CALIFICADO,
      priority: Priority.ALTA,
      probability: 40,
      potentialValue: 1200,
      currency: Currency.USD,
      nextAction: 'Validar permisos',
      nextActionDate: '2026-06-01T00:00:00.000Z',
      notes: 'Smoke permissions',
      score: 50,
    }),
  })

  assert.equal(createResponse.statusCode, 201, createResponse.body)

  const createBody = jsonBody<{
    opportunity: {
      id: string
      ownerUserId: string | null
      collaborators: Array<{ userId: string }>
    }
  }>(createResponse)
  ids.opportunities.push(createBody.opportunity.id)

  assert.equal(createBody.opportunity.ownerUserId, owner.id)
  assert.deepEqual(
    createBody.opportunity.collaborators.map((item) => item.userId).sort(),
    [collaborator.id].sort()
  )

  const collaboratorListResponse = await app.inject({
    method: 'GET',
    url: '/api/opportunities',
    headers: { authorization: `Bearer ${collaboratorToken}` },
  })
  assert.equal(collaboratorListResponse.statusCode, 200, collaboratorListResponse.body)
  const collaboratorListBody = jsonBody<{ opportunities: Array<{ id: string }> }>(
    collaboratorListResponse
  )
  assert.ok(
    collaboratorListBody.opportunities.some((opportunity) => opportunity.id === createBody.opportunity.id)
  )

  const outsiderListResponse = await app.inject({
    method: 'GET',
    url: '/api/opportunities',
    headers: { authorization: `Bearer ${outsiderToken}` },
  })
  assert.equal(outsiderListResponse.statusCode, 200, outsiderListResponse.body)
  const outsiderListBody = jsonBody<{ opportunities: Array<{ id: string }> }>(
    outsiderListResponse
  )
  assert.equal(
    outsiderListBody.opportunities.some((opportunity) => opportunity.id === createBody.opportunity.id),
    false
  )

  const outsiderGetResponse = await app.inject({
    method: 'GET',
    url: `/api/opportunities/${createBody.opportunity.id}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  })
  assert.equal(outsiderGetResponse.statusCode, 403, outsiderGetResponse.body)

  const readOnlyListResponse = await app.inject({
    method: 'GET',
    url: '/api/opportunities',
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyListResponse.statusCode, 200, readOnlyListResponse.body)
  const readOnlyListBody = jsonBody<{ opportunities: Array<{ id: string }> }>(
    readOnlyListResponse
  )
  assert.equal(
    readOnlyListBody.opportunities.some((opportunity) => opportunity.id === createBody.opportunity.id),
    true
  )

  const readOnlyGetResponse = await app.inject({
    method: 'GET',
    url: `/api/opportunities/${createBody.opportunity.id}`,
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyGetResponse.statusCode, 200, readOnlyGetResponse.body)

  const collaboratorPatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/opportunities/${createBody.opportunity.id}`,
    headers: {
      authorization: `Bearer ${collaboratorToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ title: 'Cambio no permitido' }),
  })
  assert.equal(collaboratorPatchResponse.statusCode, 403, collaboratorPatchResponse.body)

  const ownerTransferResponse = await app.inject({
    method: 'PATCH',
    url: `/api/opportunities/${createBody.opportunity.id}`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ ownerUserId: collaborator.id }),
  })
  assert.equal(ownerTransferResponse.statusCode, 409, ownerTransferResponse.body)

  const ownerPatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/opportunities/${createBody.opportunity.id}`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ title: 'Cambio permitido por responsable' }),
  })
  assert.equal(ownerPatchResponse.statusCode, 200, ownerPatchResponse.body)

  const adminPatchResponse = await apiRequest('PATCH', `/api/opportunities/${createBody.opportunity.id}`, {
    notes: 'Cambio administrativo auditado',
  })
  assert.equal(adminPatchResponse.statusCode, 200, adminPatchResponse.body)

  const audit = await app.prisma.auditLog.findFirst({
    where: {
      actorUserId,
      entityType: 'opportunity',
      entityId: createBody.opportunity.id,
      action: 'ADMIN_UPDATE',
    },
  })
  assert.ok(audit)
})

test('restringe proyectos a responsable, colaboradores y administradores', async () => {
  const owner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Owner',
      role: Role.USER,
    },
  })
  const collaborator = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project collaborator').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Collaborator',
      role: Role.USER,
    },
  })
  const outsider = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project outsider').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Outsider',
      role: Role.USER,
    },
  })
  const readOnly = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Readonly',
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(owner.id, collaborator.id, outsider.id, readOnly.id)

  const ownerToken = app.jwt.sign({
    sub: owner.id,
    email: owner.email,
    role: owner.role,
    departmentId: owner.departmentId,
  })
  const collaboratorToken = app.jwt.sign({
    sub: collaborator.id,
    email: collaborator.email,
    role: collaborator.role,
    departmentId: collaborator.departmentId,
  })
  const outsiderToken = app.jwt.sign({
    sub: outsider.id,
    email: outsider.email,
    role: outsider.role,
    departmentId: outsider.departmentId,
  })
  const readOnlyToken = app.jwt.sign({
    sub: readOnly.id,
    email: readOnly.email,
    role: readOnly.role,
    departmentId: readOnly.departmentId,
  })

  const company = await app.prisma.company.create({
    data: {
      name: uniqueLabel('Permission Project Company'),
      segment: 'Smoke test',
      city: 'Buenos Aires',
      solutionLine: 'CRM',
    },
  })
  ids.companies.push(company.id)

  const contact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel('Permission Project Contact'),
      stage: 'PROSPECTO',
      priority: Priority.MEDIA,
    },
  })
  ids.contacts.push(contact.id)

  const opportunity = await app.prisma.opportunity.create({
    data: {
      companyId: company.id,
      contactId: contact.id,
      ownerUserId: owner.id,
      title: uniqueLabel('Permission Project Opportunity'),
      stage: OpportunityStage.NEGOCIACION,
      priority: Priority.ALTA,
      probability: 100,
      potentialValue: '2500.00',
      weightedAmount: '2500.00',
      currency: Currency.USD,
    },
  })
  ids.opportunities.push(opportunity.id)

  const project = await app.prisma.project.create({
    data: {
      opportunityId: opportunity.id,
      companyId: company.id,
      ownerUserId: owner.id,
      title: uniqueLabel('Permission Project'),
      status: ProjectStatus.ACTIVO,
      currency: Currency.USD,
      amountNet: '2500.00',
      taxPercent: '0',
      taxAmount: '0',
      amountGross: '2500.00',
      collaborators: {
        create: [{ userId: collaborator.id }],
      },
    },
  })
  ids.projects.push(project.id)

  const collaboratorGetResponse = await app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}`,
    headers: { authorization: `Bearer ${collaboratorToken}` },
  })
  assert.equal(collaboratorGetResponse.statusCode, 200, collaboratorGetResponse.body)

  const outsiderListResponse = await app.inject({
    method: 'GET',
    url: '/api/projects',
    headers: { authorization: `Bearer ${outsiderToken}` },
  })
  assert.equal(outsiderListResponse.statusCode, 200, outsiderListResponse.body)
  const outsiderListBody = jsonBody<{ projects: Array<{ id: string }> }>(outsiderListResponse)
  assert.equal(outsiderListBody.projects.some((item) => item.id === project.id), false)

  const outsiderGetResponse = await app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  })
  assert.equal(outsiderGetResponse.statusCode, 403, outsiderGetResponse.body)

  const readOnlyListResponse = await app.inject({
    method: 'GET',
    url: '/api/projects',
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyListResponse.statusCode, 200, readOnlyListResponse.body)
  const readOnlyListBody = jsonBody<{ projects: Array<{ id: string }> }>(readOnlyListResponse)
  assert.equal(readOnlyListBody.projects.some((item) => item.id === project.id), true)

  const readOnlyGetResponse = await app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}`,
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyGetResponse.statusCode, 200, readOnlyGetResponse.body)

  const collaboratorPatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/projects/${project.id}`,
    headers: {
      authorization: `Bearer ${collaboratorToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ title: 'Cambio no permitido' }),
  })
  assert.equal(collaboratorPatchResponse.statusCode, 403, collaboratorPatchResponse.body)

  const ownerTransferResponse = await app.inject({
    method: 'PATCH',
    url: `/api/projects/${project.id}`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ ownerUserId: collaborator.id }),
  })
  assert.equal(ownerTransferResponse.statusCode, 409, ownerTransferResponse.body)

  const ownerPatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/projects/${project.id}`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ title: 'Cambio permitido por responsable' }),
  })
  assert.equal(ownerPatchResponse.statusCode, 200, ownerPatchResponse.body)

  const adminPatchResponse = await apiRequest('PATCH', `/api/projects/${project.id}`, {
    notes: 'Cambio administrativo auditado',
  })
  assert.equal(adminPatchResponse.statusCode, 200, adminPatchResponse.body)

  const audit = await app.prisma.auditLog.findFirst({
    where: {
      actorUserId,
      entityType: 'project',
      entityId: project.id,
      action: 'ADMIN_UPDATE',
    },
  })
  assert.ok(audit)
})

test('colaborador propone cambio de oportunidad y responsable lo aprueba', async () => {
  const owner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('proposal owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Proposal Owner',
      role: Role.USER,
    },
  })
  const collaborator = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('proposal collaborator').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Proposal Collaborator',
      role: Role.USER,
    },
  })
  ids.users.push(owner.id, collaborator.id)

  const ownerToken = app.jwt.sign({
    sub: owner.id,
    email: owner.email,
    role: owner.role,
    departmentId: owner.departmentId,
  })
  const collaboratorToken = app.jwt.sign({
    sub: collaborator.id,
    email: collaborator.email,
    role: collaborator.role,
    departmentId: collaborator.departmentId,
  })
  const { company, contact, opportunity } = await createOpportunityFixture('Opportunity Proposal')

  await app.prisma.opportunity.update({
    where: { id: opportunity.id },
    data: { ownerUserId: owner.id },
  })
  await app.prisma.opportunityCollaborator.create({
    data: { opportunityId: opportunity.id, userId: collaborator.id },
  })

  const proposalResponse = await app.inject({
    method: 'POST',
    url: `/api/opportunities/${opportunity.id}/change-proposals`,
    headers: {
      authorization: `Bearer ${collaboratorToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({
      companyId: company.id,
      contactId: contact.id,
      contactIds: [contact.id],
      title: 'Título propuesto por colaborador',
      stage: OpportunityStage.CALIFICADO,
      probability: 60,
      potentialValue: 1000,
      currency: Currency.USD,
      notes: 'Cambio estructurado',
      score: 75,
    }),
  })

  assert.equal(proposalResponse.statusCode, 201, proposalResponse.body)
  const proposalBody = jsonBody<{
    proposal: {
      id: string
      status: ChangeProposalStatus
      beforePayload: { title: string }
      afterPayload: { title: string }
      diffPayload: { changes: Array<{ field: string }> }
    }
  }>(proposalResponse)

  assert.equal(proposalBody.proposal.status, ChangeProposalStatus.PENDIENTE)
  assert.equal(proposalBody.proposal.beforePayload.title, opportunity.title)
  assert.equal(proposalBody.proposal.afterPayload.title, 'Título propuesto por colaborador')
  assert.ok(proposalBody.proposal.diffPayload.changes.some((change) => change.field === 'title'))

  const notification = await app.prisma.notification.findFirst({
    where: {
      userId: owner.id,
      changeProposalId: proposalBody.proposal.id,
      type: 'CHANGE_PROPOSAL',
      status: NotificationStatus.ACTIVE,
    },
  })
  assert.ok(notification)

  const reviewResponse = await app.inject({
    method: 'PATCH',
    url: `/api/opportunities/${opportunity.id}/change-proposals/${proposalBody.proposal.id}/review`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ decision: 'APPROVE', response: 'Aprobado smoke' }),
  })
  assert.equal(reviewResponse.statusCode, 200, reviewResponse.body)

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { title: true },
  })
  assert.equal(updatedOpportunity.title, 'Título propuesto por colaborador')

  const reviewedProposal = await app.prisma.changeProposal.findUniqueOrThrow({
    where: { id: proposalBody.proposal.id },
    select: { status: true, response: true },
  })
  assert.equal(reviewedProposal.status, ChangeProposalStatus.APROBADA)
  assert.equal(reviewedProposal.response, 'Aprobado smoke')

  const resolvedNotification = await app.prisma.notification.findFirstOrThrow({
    where: { changeProposalId: proposalBody.proposal.id },
    select: { status: true },
  })
  assert.equal(resolvedNotification.status, NotificationStatus.RESOLVED)
})

test('colaborador propone cambio de proyecto y responsable lo aprueba', async () => {
  const owner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project proposal owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Proposal Owner',
      role: Role.USER,
    },
  })
  const collaborator = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project proposal collaborator').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Project Proposal Collaborator',
      role: Role.USER,
    },
  })
  ids.users.push(owner.id, collaborator.id)

  const ownerToken = app.jwt.sign({
    sub: owner.id,
    email: owner.email,
    role: owner.role,
    departmentId: owner.departmentId,
  })
  const collaboratorToken = app.jwt.sign({
    sub: collaborator.id,
    email: collaborator.email,
    role: collaborator.role,
    departmentId: collaborator.departmentId,
  })
  const { company, opportunity } = await createOpportunityFixture('Project Proposal')

  const project = await app.prisma.project.create({
    data: {
      opportunityId: opportunity.id,
      companyId: company.id,
      ownerUserId: owner.id,
      title: uniqueLabel('Proyecto con propuesta'),
      status: ProjectStatus.ACTIVO,
      currency: Currency.USD,
      amountNet: '1500.00',
      taxPercent: '0',
      taxAmount: '0',
      amountGross: '1500.00',
      collaborators: {
        create: [{ userId: collaborator.id }],
      },
    },
  })
  ids.projects.push(project.id)

  const proposalResponse = await app.inject({
    method: 'POST',
    url: `/api/projects/${project.id}/change-proposals`,
    headers: {
      authorization: `Bearer ${collaboratorToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({
      title: 'Proyecto renombrado por propuesta',
      notes: 'Nota propuesta estructurada',
    }),
  })

  assert.equal(proposalResponse.statusCode, 201, proposalResponse.body)
  const proposalBody = jsonBody<{
    proposal: {
      id: string
      afterPayload: { title: string }
      diffPayload: { changes: Array<{ field: string }> }
    }
  }>(proposalResponse)
  assert.equal(proposalBody.proposal.afterPayload.title, 'Proyecto renombrado por propuesta')
  assert.ok(proposalBody.proposal.diffPayload.changes.some((change) => change.field === 'title'))

  const reviewResponse = await app.inject({
    method: 'PATCH',
    url: `/api/projects/${project.id}/change-proposals/${proposalBody.proposal.id}/review`,
    headers: {
      authorization: `Bearer ${ownerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ decision: 'APPROVE' }),
  })
  assert.equal(reviewResponse.statusCode, 200, reviewResponse.body)

  const updatedProject = await app.prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    select: { title: true, notes: true },
  })
  assert.equal(updatedProject.title, 'Proyecto renombrado por propuesta')
  assert.equal(updatedProject.notes, 'Nota propuesta estructurada')
})

test('convierte una oportunidad ganada en proyecto con importes e impuestos', async () => {
  const { company, opportunity } = await createOpportunityFixture('Convert')
  await app.prisma.opportunity.update({
    where: { id: opportunity.id },
    data: { currency: Currency.ARS },
  })
  await createApprovalCommitment('APROBACION_GERENCIA_CONVERSION', {
    companyId: company.id,
    opportunityId: opportunity.id,
    title: 'Gerencia aprueba conversión',
  })

  const response = await apiRequest('POST', `/api/opportunities/${opportunity.id}/convert-to-project`, {
    amountNet: 1000,
    taxPercent: 21,
    purchaseOrderNumber: 'OC-SMOKE-001',
    purchaseOrderDate: '2026-04-28T00:00:00.000Z',
    purchaseOrderPaymentTerm: '30 días fecha factura',
  })

  assert.equal(response.statusCode, 201, response.body)

  const body = jsonBody<{
    project: {
      id: string
      status: string
      currency: string
      amountNet: string
      taxAmount: string
      amountGross: string
    }
  }>(response)
  ids.projects.push(body.project.id)

  assert.equal(body.project.status, 'ACTIVO')
  assert.equal(body.project.currency, 'ARS')
  assert.equal(String(body.project.amountNet), '1000')
  assert.equal(String(body.project.taxAmount), '210')
  assert.equal(String(body.project.amountGross), '1210')

  await uploadPurchaseOrder(body.project.id)

  const billingBody = await closeProjectThroughChecklist(body.project.id, {
    invoiceNumber: 'FC-SMOKE-001',
    billingNotes: 'Factura y cobro validados por smoke test.',
    collectedAmount: 1210,
    collectionExchangeRate: 1200.5,
  })

  assert.equal(billingBody.project.status, 'CERRADO_COBRADO')
  assert.equal(billingBody.project.invoiceNumber, 'FC-SMOKE-001')
  assert.ok(billingBody.project.invoiceDate)
  assert.ok(billingBody.project.invoiceDueDate)
  assert.equal(billingBody.project.billingNotes, 'Factura y cobro validados por smoke test.')
  assert.equal(String(billingBody.project.collectedAmount), '1210')
  assert.equal(String(billingBody.project.collectionExchangeRate), '1200.5')
  assert.ok(billingBody.project.collectedAt)
  assert.ok(billingBody.project.closedAt)

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { stage: true, probability: true },
  })

  assert.equal(updatedOpportunity.stage, OpportunityStage.NEGOCIACION)
  assert.equal(updatedOpportunity.probability, 100)
})

test('administrador convierte oportunidad con OC sin aprobación previa', async () => {
  const { opportunity } = await createOpportunityFixture('Conversion Approval')

  const response = await apiRequest(
    'POST',
    `/api/opportunities/${opportunity.id}/convert-to-project`,
    {
      amountNet: 1000,
      taxPercent: 21,
      purchaseOrderNumber: 'OC-SMOKE-BLOCK',
      purchaseOrderDate: '2026-04-28T00:00:00.000Z',
      purchaseOrderPaymentTerm: '30 días fecha factura',
    }
  )

  assert.equal(response.statusCode, 201, response.body)
  const body = jsonBody<{ project: { id: string; status: string } }>(response)
  ids.projects.push(body.project.id)
  assert.equal(body.project.status, ProjectStatus.ACTIVO)

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { stage: true, probability: true },
  })
  assert.equal(updatedOpportunity.stage, OpportunityStage.NEGOCIACION)
  assert.equal(updatedOpportunity.probability, 100)
})

test('responsable solicita conversión y gerente de sucursal aprueba creando proyecto', async () => {
  const { opportunity } = await createOpportunityFixture('Conversion Request')
  const branch = await app.prisma.branch.findFirstOrThrow({
    where: { key: 'BUENOS_AIRES' },
    select: { id: true },
  })
  const seller = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('seller').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Seller',
      role: Role.USER,
      branchId: branch.id,
    },
  })
  const branchManager = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('branch manager').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Branch Manager',
      role: Role.BRANCH_MANAGER,
      branchId: branch.id,
    },
  })
  ids.users.push(seller.id)
  ids.users.push(branchManager.id)
  await app.prisma.opportunity.update({
    where: { id: opportunity.id },
    data: { ownerUserId: seller.id, branchId: branch.id },
  })
  const sellerToken = app.jwt.sign({
    sub: seller.id,
    email: seller.email,
    role: seller.role,
    departmentId: seller.departmentId,
    branchId: seller.branchId,
  })
  const branchManagerToken = app.jwt.sign({
    sub: branchManager.id,
    email: branchManager.email,
    role: branchManager.role,
    departmentId: branchManager.departmentId,
    branchId: branchManager.branchId,
  })

  const requestResponse = await requestProjectConversion(opportunity.id, sellerToken, {
    branchId: branch.id,
  })
  assert.equal(requestResponse.statusCode, 202, requestResponse.body)

  const requestBody = jsonBody<{ proposal: { id: string; status: string } }>(requestResponse)
  assert.equal(requestBody.proposal.status, ChangeProposalStatus.PENDIENTE)

  const projectBeforeReview = await app.prisma.project.count({
    where: { opportunityId: opportunity.id },
  })
  assert.equal(projectBeforeReview, 0)

  const adminNotification = await app.prisma.notification.findFirst({
    where: {
      userId: actorUserId,
      opportunityId: opportunity.id,
      changeProposalId: requestBody.proposal.id,
      type: 'PROJECT_CONVERSION_REQUEST',
      status: NotificationStatus.ACTIVE,
    },
  })
  assert.ok(adminNotification)

  const branchManagerNotification = await app.prisma.notification.findFirst({
    where: {
      userId: branchManager.id,
      opportunityId: opportunity.id,
      changeProposalId: requestBody.proposal.id,
      type: 'PROJECT_CONVERSION_REQUEST',
      status: NotificationStatus.ACTIVE,
    },
  })
  assert.ok(branchManagerNotification)

  const downloadResponse = await app.inject({
    method: 'GET',
    url: `/api/opportunities/${opportunity.id}/project-conversion-requests/${requestBody.proposal.id}/purchase-order`,
    headers: { authorization: `Bearer ${branchManagerToken}` },
  })
  assert.equal(downloadResponse.statusCode, 200, downloadResponse.body)
  assert.match(downloadResponse.body, /orden de compra para solicitud/i)

  const reviewResponse = await app.inject({
    method: 'PATCH',
    url: `/api/opportunities/${opportunity.id}/project-conversion-requests/${requestBody.proposal.id}/review`,
    headers: {
      authorization: `Bearer ${branchManagerToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({
      decision: 'APPROVE',
      response: 'Aprobado por Gerencia de sucursal.',
    }),
  })
  assert.equal(reviewResponse.statusCode, 200, reviewResponse.body)

  const reviewBody = jsonBody<{
    project: { id: string; title: string; status: string }
    proposal: { status: string; response: string | null }
  }>(reviewResponse)
  ids.projects.push(reviewBody.project.id)
  assert.equal(reviewBody.project.status, ProjectStatus.ACTIVO)
  assert.equal(reviewBody.proposal.status, ChangeProposalStatus.APROBADA)
  assert.equal(reviewBody.proposal.response, 'Aprobado por Gerencia de sucursal.')

  const projectDocument = await app.prisma.projectDocument.findFirstOrThrow({
    where: { projectId: reviewBody.project.id, documentType: 'PURCHASE_ORDER' },
    select: { id: true, fileName: true },
  })
  ids.projectDocuments.push(projectDocument.id)
  assert.equal(projectDocument.fileName, 'oc solicitud.txt')

  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { stage: true, probability: true },
  })
  assert.equal(updatedOpportunity.stage, OpportunityStage.NEGOCIACION)
  assert.equal(updatedOpportunity.probability, 100)

  const resolvedNotification = await app.prisma.notification.findUniqueOrThrow({
    where: { id: adminNotification.id },
    select: { status: true, resolvedAt: true },
  })
  assert.equal(resolvedNotification.status, NotificationStatus.RESOLVED)
  assert.ok(resolvedNotification.resolvedAt)

  const resolvedBranchManagerNotification = await app.prisma.notification.findUniqueOrThrow({
    where: { id: branchManagerNotification.id },
    select: { status: true, resolvedAt: true },
  })
  assert.equal(resolvedBranchManagerNotification.status, NotificationStatus.RESOLVED)
  assert.ok(resolvedBranchManagerNotification.resolvedAt)
})

test('solo administradores pueden eliminar proyectos y limpia documentos y alertas', async () => {
  const { company, opportunity } = await createOpportunityFixture('Project Delete')
  const project = await app.prisma.project.create({
    data: {
      opportunityId: opportunity.id,
      companyId: company.id,
      ownerUserId: actorUserId,
      title: uniqueLabel('Project Delete'),
      status: 'ACTIVO',
      currency: Currency.USD,
      amountNet: '1000.00',
      taxPercent: '0.00',
      taxAmount: '0.00',
      amountGross: '1000.00',
    },
  })
  ids.projects.push(project.id)

  const document = await uploadPurchaseOrder(project.id)
  const notification = await app.prisma.notification.create({
    data: {
      projectId: project.id,
      userId: actorUserId,
      type: 'PROJECT_STALE',
      severity: 'WARNING',
      title: 'Proyecto de prueba',
      message: project.title,
      status: 'ACTIVE',
    },
  })

  const regularUser = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('project delete user').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Project Delete User',
      role: Role.USER,
    },
  })
  ids.users.push(regularUser.id)
  const regularToken = app.jwt.sign({
    sub: regularUser.id,
    email: regularUser.email,
    role: regularUser.role,
    departmentId: regularUser.departmentId,
  })

  const forbiddenResponse = await app.inject({
    method: 'DELETE',
    url: `/api/projects/${project.id}`,
    headers: { authorization: `Bearer ${regularToken}` },
  })
  assert.equal(forbiddenResponse.statusCode, 403, forbiddenResponse.body)

  const deleteResponse = await apiRequest('DELETE', `/api/projects/${project.id}`)
  assert.equal(deleteResponse.statusCode, 204, deleteResponse.body)

  const deletedProject = await app.prisma.project.findUnique({ where: { id: project.id } })
  const deletedDocument = await app.prisma.projectDocument.findUnique({
    where: { id: document.id },
  })
  const deletedNotification = await app.prisma.notification.findUnique({
    where: { id: notification.id },
  })

  assert.equal(deletedProject, null)
  assert.equal(deletedDocument, null)
  assert.equal(deletedNotification, null)
})

test('rechaza tokens de usuarios desactivados', async () => {
  const disabledUser = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('disabled').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Disabled',
      role: Role.ADMIN,
      isActive: false,
    },
  })
  ids.users.push(disabledUser.id)

  const disabledToken = app.jwt.sign({
    sub: disabledUser.id,
    email: disabledUser.email,
    role: disabledUser.role,
    departmentId: disabledUser.departmentId,
  })

  const response = await app.inject({
    method: 'GET',
    url: '/api/auth/me',
    headers: {
      authorization: `Bearer ${disabledToken}`,
    },
  })

  assert.equal(response.statusCode, 401, response.body)
})

test('permite que un administrador actualice el email de un usuario', async () => {
  const editableUser = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('editable').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Editable',
      role: Role.USER,
    },
  })
  const duplicateUser = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('duplicate').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Duplicate',
      role: Role.USER,
    },
  })
  ids.users.push(editableUser.id, duplicateUser.id)

  const nextEmail = `${uniqueLabel('updated').replaceAll(' ', '.').toLowerCase()}@example.test`
  const updateResponse = await apiRequest('PATCH', `/api/users/${editableUser.id}`, {
    email: nextEmail.toUpperCase(),
    fullName: editableUser.fullName,
    role: editableUser.role,
    isActive: true,
  })

  assert.equal(updateResponse.statusCode, 200, updateResponse.body)

  const updateBody = jsonBody<{ user: { email: string } }>(updateResponse)
  assert.equal(updateBody.user.email, nextEmail)

  const duplicateResponse = await apiRequest('PATCH', `/api/users/${editableUser.id}`, {
    email: duplicateUser.email,
  })

  assert.equal(duplicateResponse.statusCode, 409, duplicateResponse.body)
})

test('expone readiness operativo y bloquea mutaciones de solo lectura', async () => {
  const readinessResponse = await app.inject({
    method: 'GET',
    url: '/api/health/ready',
  })

  assert.equal(readinessResponse.statusCode, 200, readinessResponse.body)

  const readinessBody = jsonBody<{
    ok: boolean
    checks: { database: boolean; attachmentStorage: boolean }
    attachmentStorage: { provider: string; implemented: boolean }
  }>(readinessResponse)

  assert.equal(readinessBody.ok, true)
  assert.equal(readinessBody.checks.database, true)
  assert.equal(readinessBody.checks.attachmentStorage, true)
  assert.equal(readinessBody.attachmentStorage.provider, 'LOCAL')
  assert.equal(readinessBody.attachmentStorage.implemented, true)

  const readOnlyUser = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Read Only',
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(readOnlyUser.id)

  const readOnlyToken = app.jwt.sign({
    sub: readOnlyUser.id,
    email: readOnlyUser.email,
    role: readOnlyUser.role,
    departmentId: readOnlyUser.departmentId,
  })

  const mutationResponse = await app.inject({
    method: 'POST',
    url: '/api/internal-tasks',
    headers: {
      authorization: `Bearer ${readOnlyToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({}),
  })

  assert.equal(mutationResponse.statusCode, 403, mutationResponse.body)
})

test('restringe operación de solicitudes internas a participantes o administradores', async () => {
  const { company, opportunity } = await createOpportunityFixture('Task Permissions')
  const assignee = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('assignee').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Assignee',
      role: Role.USER,
    },
  })
  const outsider = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('outsider').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Outsider',
      role: Role.USER,
    },
  })
  const readOnly = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('task readonly').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Task Readonly',
      role: Role.READ_ONLY,
    },
  })
  ids.users.push(assignee.id, outsider.id, readOnly.id)

  const taskResponse = await apiRequest('POST', '/api/internal-tasks', {
    companyId: company.id,
    opportunityId: opportunity.id,
    assigneeUserId: assignee.id,
    title: 'Validar permisos operativos smoke',
    description: 'Solicitud para validar restricciones de participantes.',
    priority: 'MEDIA',
    neededBy: '2026-05-05T12:00:00.000Z',
  })

  assert.equal(taskResponse.statusCode, 201, taskResponse.body)
  const taskBody = jsonBody<{ task: { id: string } }>(taskResponse)
  ids.tasks.push(taskBody.task.id)

  const outsiderToken = app.jwt.sign({
    sub: outsider.id,
    email: outsider.email,
    role: outsider.role,
    departmentId: outsider.departmentId,
  })
  const outsiderPatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/internal-tasks/${taskBody.task.id}`,
    headers: {
      authorization: `Bearer ${outsiderToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ status: 'EN_PROCESO' }),
  })

  assert.equal(outsiderPatchResponse.statusCode, 403, outsiderPatchResponse.body)

  const assigneeToken = app.jwt.sign({
    sub: assignee.id,
    email: assignee.email,
    role: assignee.role,
    departmentId: assignee.departmentId,
  })
  const assigneePatchResponse = await app.inject({
    method: 'PATCH',
    url: `/api/internal-tasks/${taskBody.task.id}`,
    headers: {
      authorization: `Bearer ${assigneeToken}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({ status: 'EN_PROCESO' }),
  })

  assert.equal(assigneePatchResponse.statusCode, 200, assigneePatchResponse.body)

  const detailResponse = await app.inject({
    method: 'GET',
    url: `/api/internal-tasks/${taskBody.task.id}`,
    headers: { authorization: `Bearer ${assigneeToken}` },
  })

  assert.equal(detailResponse.statusCode, 200, detailResponse.body)

  const detailBody = jsonBody<{
    task: {
      permissions: {
        canUpdate: boolean
        canCreateCommitment: boolean
        canDelete: boolean
      }
    }
  }>(detailResponse)

  assert.equal(detailBody.task.permissions.canUpdate, true)
  assert.equal(detailBody.task.permissions.canCreateCommitment, true)
  assert.equal(detailBody.task.permissions.canDelete, false)

  const readOnlyToken = app.jwt.sign({
    sub: readOnly.id,
    email: readOnly.email,
    role: readOnly.role,
    departmentId: readOnly.departmentId,
  })
  const readOnlyListResponse = await app.inject({
    method: 'GET',
    url: '/api/internal-tasks',
    headers: { authorization: `Bearer ${readOnlyToken}` },
  })
  assert.equal(readOnlyListResponse.statusCode, 200, readOnlyListResponse.body)
  const readOnlyListBody = jsonBody<{
    tasks: Array<{
      id: string
      permissions: {
        canUpdate: boolean
        canCreateCommitment: boolean
        canDelete: boolean
      }
    }>
  }>(readOnlyListResponse)
  const readOnlyTask = readOnlyListBody.tasks.find((task) => task.id === taskBody.task.id)
  assert.ok(readOnlyTask)
  assert.equal(readOnlyTask.permissions.canUpdate, false)
  assert.equal(readOnlyTask.permissions.canCreateCommitment, false)
  assert.equal(readOnlyTask.permissions.canDelete, false)
})

test('expone modelo operativo, responsabilidades y storage configurado', async () => {
  const response = await apiRequest('GET', '/api/settings/operation-model')

  assert.equal(response.statusCode, 200, response.body)

  const body = jsonBody<{
    operationModel: {
      roles: Array<{ role: string; capabilities: string[] }>
      departments: Array<{ key: string; responsibilities: string[]; typicalCommitments: string[] }>
      projectLifecycle: Array<{ status: string; meaning: string }>
      internalTaskPolicy: { assignmentRule: string; commitmentRule: string }
    }
    attachmentStorage: {
      provider: string
      configured: boolean
      localUploadDir: string | null
    }
  }>(response)

  assert.ok(body.operationModel.roles.some((role) => role.role === Role.ADMIN))
  assert.ok(
    body.operationModel.departments.some(
      (department) =>
        department.key === 'INGENIERIA' &&
        department.typicalCommitments.includes('SOLUCION_VALIDADA')
    )
  )
  assert.ok(
    body.operationModel.projectLifecycle.some(
      (status) => status.status === 'CERRADO_COBRADO' && status.meaning.includes('Facturación')
    )
  )
  assert.ok(body.operationModel.internalTaskPolicy.assignmentRule.includes('área o persona'))
  assert.equal(body.attachmentStorage.provider, 'LOCAL')
  assert.equal(body.attachmentStorage.configured, true)
  assert.ok(body.attachmentStorage.localUploadDir)
})

test('registra solicitud interna, alerta, compromiso y lo expone en la oportunidad', async () => {
  const { company, opportunity } = await createOpportunityFixture('Tasks')
  assert.ok(opportunity.contactId)
  const primaryContactId = opportunity.contactId
  const contactRole = await app.prisma.contactRole.create({
    data: {
      key: uniqueLabel('ROL_TECNICO').replaceAll(' ', '_').toUpperCase(),
      label: 'Evaluador técnico smoke',
      position: 990,
    },
  })
  ids.contactRoles.push(contactRole.id)

  const rolePatchResponse = await apiRequest('PATCH', `/api/opportunities/${opportunity.id}`, {
    contactId: primaryContactId,
    contactLinks: [
      {
        contactId: primaryContactId,
        roleId: contactRole.id,
        isPrimary: true,
      },
    ],
  })

  assert.equal(rolePatchResponse.statusCode, 200, rolePatchResponse.body)

  const taskNeededBy = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  const taskResponse = await apiRequest('POST', '/api/internal-tasks', {
    companyId: company.id,
    opportunityId: opportunity.id,
    assigneeUserId: actorUserId,
    title: 'Validar solución técnica smoke',
    description: 'Confirmar alcance de la solución antes de ofertar.',
    priority: 'ALTA',
    neededBy: taskNeededBy,
  })

  assert.equal(taskResponse.statusCode, 201, taskResponse.body)

  const taskBody = jsonBody<{ task: { id: string } }>(taskResponse)
  ids.tasks.push(taskBody.task.id)

  const requestedTasksResponse = await apiRequest('GET', '/api/internal-tasks?requestedByMe=true')
  assert.equal(requestedTasksResponse.statusCode, 200, requestedTasksResponse.body)

  const requestedTasksBody = jsonBody<{
    tasks: Array<{ id: string }>
  }>(requestedTasksResponse)
  assert.ok(requestedTasksBody.tasks.some((task) => task.id === taskBody.task.id))

  const notificationsResponse = await apiRequest('GET', '/api/notifications?unreadOnly=true&limit=20')
  assert.equal(notificationsResponse.statusCode, 200, notificationsResponse.body)

  const notificationsBody = jsonBody<{
    unreadCount: number
    notifications: Array<{ id: string; taskId: string | null; type: string; severity: string }>
  }>(notificationsResponse)

  assert.ok(notificationsBody.unreadCount > 0)
  assert.ok(
    notificationsBody.notifications.some(
      (notification) =>
        notification.taskId === taskBody.task.id &&
        ['TASK_ASSIGNED', 'TASK_DUE'].includes(notification.type)
    )
  )
  assert.equal(
    notificationsBody.notifications.some(
      (notification) =>
        notification.taskId === taskBody.task.id && notification.type === 'TASK_ASSIGNED'
    ),
    false
  )

  const warningNotificationsResponse = await apiRequest(
    'GET',
    `/api/notifications?unreadOnly=true&severity=${NotificationSeverity.WARNING}&limit=20`
  )
  assert.equal(warningNotificationsResponse.statusCode, 200, warningNotificationsResponse.body)

  const warningNotificationsBody = jsonBody<{
    notifications: Array<{ taskId: string | null; severity: string }>
  }>(warningNotificationsResponse)
  assert.ok(
    warningNotificationsBody.notifications.some(
      (notification) =>
        notification.taskId === taskBody.task.id &&
        notification.severity === NotificationSeverity.WARNING
    )
  )

  const taskDueNotificationsResponse = await apiRequest(
    'GET',
    '/api/notifications?unreadOnly=true&type=TASK_DUE&limit=20'
  )
  assert.equal(taskDueNotificationsResponse.statusCode, 200, taskDueNotificationsResponse.body)

  const taskDueNotificationsBody = jsonBody<{
    notifications: Array<{ taskId: string | null; type: string }>
  }>(taskDueNotificationsResponse)
  assert.ok(
    taskDueNotificationsBody.notifications.some(
      (notification) => notification.taskId === taskBody.task.id && notification.type === 'TASK_DUE'
    )
  )

  const readAllResponse = await apiRequest('PATCH', '/api/notifications/read-all')
  assert.equal(readAllResponse.statusCode, 200, readAllResponse.body)

  const readAllBody = jsonBody<{ updatedCount: number }>(readAllResponse)
  assert.ok(readAllBody.updatedCount > 0)

  const unreadAfterReadAllResponse = await apiRequest(
    'GET',
    '/api/notifications?unreadOnly=true&limit=20'
  )
  assert.equal(unreadAfterReadAllResponse.statusCode, 200, unreadAfterReadAllResponse.body)

  const unreadAfterReadAllBody = jsonBody<{
    notifications: Array<{ taskId: string | null }>
  }>(unreadAfterReadAllResponse)
  assert.equal(
    unreadAfterReadAllBody.notifications.some(
      (notification) => notification.taskId === taskBody.task.id
    ),
    false
  )

  const resolveTaskResponse = await apiRequest('PATCH', `/api/internal-tasks/${taskBody.task.id}`, {
    status: 'RESUELTA',
    response: 'Cierre erróneo para validar reapertura.',
  })
  assert.equal(resolveTaskResponse.statusCode, 200, resolveTaskResponse.body)

  const closedTaskNotificationsResponse = await apiRequest(
    'GET',
    '/api/notifications?status=ACTIVE&type=TASK_DUE&limit=20'
  )
  assert.equal(closedTaskNotificationsResponse.statusCode, 200, closedTaskNotificationsResponse.body)

  const closedTaskNotificationsBody = jsonBody<{
    notifications: Array<{ taskId: string | null; status: string }>
  }>(closedTaskNotificationsResponse)
  assert.equal(
    closedTaskNotificationsBody.notifications.some(
      (notification) => notification.taskId === taskBody.task.id
    ),
    false
  )

  const reopenTaskResponse = await apiRequest('PATCH', `/api/internal-tasks/${taskBody.task.id}`, {
    status: 'PENDIENTE',
  })
  assert.equal(reopenTaskResponse.statusCode, 200, reopenTaskResponse.body)

  const reopenedTaskBody = jsonBody<{
    task: { id: string; status: string; resolvedAt: string | null }
  }>(reopenTaskResponse)
  assert.equal(reopenedTaskBody.task.status, 'PENDIENTE')
  assert.equal(reopenedTaskBody.task.resolvedAt, null)

  const reopenedNotificationsResponse = await apiRequest(
    'GET',
    '/api/notifications?unreadOnly=true&type=TASK_DUE&limit=20'
  )
  assert.equal(reopenedNotificationsResponse.statusCode, 200, reopenedNotificationsResponse.body)

  const reopenedNotificationsBody = jsonBody<{
    notifications: Array<{ taskId: string | null; type: string; readAt: string | null }>
  }>(reopenedNotificationsResponse)
  assert.ok(
    reopenedNotificationsBody.notifications.some(
      (notification) => notification.taskId === taskBody.task.id && notification.type === 'TASK_DUE'
    )
  )

  const commitmentResponse = await apiRequest(
    'POST',
    `/api/internal-tasks/${taskBody.task.id}/commitments`,
    {
      ownerUserId: actorUserId,
      type: 'FECHA_ENTREGA',
      title: 'Fecha validada por ingeniería',
      value: 'Entrega comprometida en 6 semanas',
      dueDate: '2026-06-09T00:00:00.000Z',
      status: 'CONFIRMADO',
    }
  )

  assert.equal(commitmentResponse.statusCode, 201, commitmentResponse.body)

  const commitmentBody = jsonBody<{ commitment: { id: string } }>(commitmentResponse)
  ids.commitments.push(commitmentBody.commitment.id)

  const childTaskResponse = await apiRequest('POST', '/api/internal-tasks', {
    companyId: company.id,
    opportunityId: opportunity.id,
    parentTaskId: taskBody.task.id,
    assigneeUserId: actorUserId,
    title: 'Derivar validación smoke',
    description: 'Solicitud hija para validar trazabilidad de derivaciones.',
    priority: 'MEDIA',
    neededBy: '2026-05-02T12:00:00.000Z',
  })

  assert.equal(childTaskResponse.statusCode, 201, childTaskResponse.body)

  const childTaskBody = jsonBody<{ task: { id: string } }>(childTaskResponse)
  ids.tasks.push(childTaskBody.task.id)

  const grandchildTaskResponse = await apiRequest('POST', '/api/internal-tasks', {
    companyId: company.id,
    opportunityId: opportunity.id,
    parentTaskId: childTaskBody.task.id,
    assigneeUserId: actorUserId,
    title: 'Segunda derivación smoke',
    description: 'Solicitud nieta para validar cadena completa de derivaciones.',
    priority: 'MEDIA',
    neededBy: '2026-05-03T12:00:00.000Z',
  })

  assert.equal(grandchildTaskResponse.statusCode, 201, grandchildTaskResponse.body)

  const grandchildTaskBody = jsonBody<{ task: { id: string } }>(grandchildTaskResponse)
  ids.tasks.push(grandchildTaskBody.task.id)

  const taskDetailResponse = await apiRequest('GET', `/api/internal-tasks/${taskBody.task.id}`)
  assert.equal(taskDetailResponse.statusCode, 200, taskDetailResponse.body)

  const taskDetailBody = jsonBody<{
    task: {
      id: string
      childTasks: Array<{ id: string }>
      commitments: Array<{ id: string }>
    }
  }>(taskDetailResponse)

  assert.equal(taskDetailBody.task.id, taskBody.task.id)
  assert.ok(taskDetailBody.task.childTasks.some((childTask) => childTask.id === childTaskBody.task.id))
  assert.ok(
    taskDetailBody.task.commitments.some(
      (commitment) => commitment.id === commitmentBody.commitment.id
    )
  )

  const grandchildTaskDetailResponse = await apiRequest(
    'GET',
    `/api/internal-tasks/${grandchildTaskBody.task.id}`
  )
  assert.equal(grandchildTaskDetailResponse.statusCode, 200, grandchildTaskDetailResponse.body)

  const grandchildTaskDetailBody = jsonBody<{
    task: {
      id: string
      ancestorTasks: Array<{
        id: string
        requesterUser: { id: string; fullName: string } | null
        assigneeUser: { id: string; fullName: string } | null
      }>
    }
  }>(grandchildTaskDetailResponse)

  assert.deepEqual(
    grandchildTaskDetailBody.task.ancestorTasks.map((ancestorTask) => ancestorTask.id),
    [taskBody.task.id, childTaskBody.task.id]
  )
  assert.ok(grandchildTaskDetailBody.task.ancestorTasks[0]?.requesterUser?.fullName)

  const resolveGrandchildResponse = await apiRequest(
    'PATCH',
    `/api/internal-tasks/${grandchildTaskBody.task.id}`,
    {
      status: 'RESUELTA',
      response: 'Ingeniería validó la derivación y cierra el ciclo.',
    }
  )
  assert.equal(resolveGrandchildResponse.statusCode, 200, resolveGrandchildResponse.body)

  const resolvedGrandchildDetailResponse = await apiRequest(
    'GET',
    `/api/internal-tasks/${grandchildTaskBody.task.id}`
  )
  assert.equal(
    resolvedGrandchildDetailResponse.statusCode,
    200,
    resolvedGrandchildDetailResponse.body
  )

  const resolvedGrandchildDetailBody = jsonBody<{
    task: {
      id: string
      status: string
      ancestorTasks: Array<{ id: string; status: string; response: string | null }>
    }
  }>(resolvedGrandchildDetailResponse)

  assert.equal(resolvedGrandchildDetailBody.task.status, 'RESUELTA')
  assert.deepEqual(
    resolvedGrandchildDetailBody.task.ancestorTasks.map((ancestorTask) => [
      ancestorTask.id,
      ancestorTask.status,
    ]),
    [
      [taskBody.task.id, 'RESUELTA'],
      [childTaskBody.task.id, 'RESUELTA'],
    ]
  )
  assert.ok(
    resolvedGrandchildDetailBody.task.ancestorTasks.every((ancestorTask) =>
      ancestorTask.response?.includes('Cerrada automáticamente')
    )
  )

  const resolvedCycleNotificationsResponse = await apiRequest(
    'GET',
    '/api/notifications?status=ACTIVE&type=TASK_DUE&limit=100'
  )
  assert.equal(
    resolvedCycleNotificationsResponse.statusCode,
    200,
    resolvedCycleNotificationsResponse.body
  )

  const resolvedCycleNotificationsBody = jsonBody<{
    notifications: Array<{ taskId: string | null; type: string }>
  }>(resolvedCycleNotificationsResponse)
  const resolvedCycleTaskIds = new Set([
    taskBody.task.id,
    childTaskBody.task.id,
    grandchildTaskBody.task.id,
  ])
  assert.equal(
    resolvedCycleNotificationsBody.notifications.some((notification) =>
      notification.taskId ? resolvedCycleTaskIds.has(notification.taskId) : false
    ),
    false
  )

  const opportunityResponse = await apiRequest('GET', `/api/opportunities/${opportunity.id}`)
  assert.equal(opportunityResponse.statusCode, 200, opportunityResponse.body)

  const opportunityBody = jsonBody<{
    opportunity: {
      contacts: Array<{ contactId: string; roleId: string | null }>
      internalTasks: Array<{ id: string }>
      commitments: Array<{ id: string }>
      _count: { internalTasks: number; commitments: number }
    }
  }>(opportunityResponse)

  assert.ok(
    opportunityBody.opportunity.contacts.some(
      (contact) => contact.contactId === primaryContactId && contact.roleId === contactRole.id
    )
  )
  assert.ok(opportunityBody.opportunity.internalTasks.some((task) => task.id === taskBody.task.id))
  assert.ok(
    opportunityBody.opportunity.commitments.some(
      (commitment) => commitment.id === commitmentBody.commitment.id
    )
  )
  assert.ok(opportunityBody.opportunity._count.internalTasks >= 1)
  assert.ok(opportunityBody.opportunity._count.commitments >= 1)
})

test('deduplica alertas repetidas para la misma entidad y destinatario', async () => {
  const { opportunity } = await createOpportunityFixture('Notification Dedupe')
  const duplicateType = 'SMOKE_DUPLICATE_ALERT'

  await app.prisma.notification.createMany({
    data: [
      {
        userId: actorUserId,
        opportunityId: opportunity.id,
        type: duplicateType,
        title: 'Alerta duplicada smoke',
        message: 'Debe quedar una sola alerta visible.',
        severity: NotificationSeverity.WARNING,
        status: 'ACTIVE',
      },
      {
        userId: actorUserId,
        opportunityId: opportunity.id,
        type: duplicateType,
        title: 'Alerta duplicada smoke',
        message: 'Debe quedar una sola alerta visible.',
        severity: NotificationSeverity.WARNING,
        status: 'ACTIVE',
      },
    ],
  })

  const response = await apiRequest('GET', '/api/notifications?status=ACTIVE&limit=100')
  assert.equal(response.statusCode, 200, response.body)

  const body = jsonBody<{
    notifications: Array<{ type: string; opportunityId: string | null }>
  }>(response)
  const visibleDuplicates = body.notifications.filter(
    (notification) =>
      notification.type === duplicateType && notification.opportunityId === opportunity.id
  )

  assert.equal(visibleDuplicates.length, 1)

  const persistedCount = await app.prisma.notification.count({
    where: {
      userId: actorUserId,
      opportunityId: opportunity.id,
      type: duplicateType,
    },
  })
  assert.equal(persistedCount, 1)
})

test('genera proyección anual desde proyectos cerrados y permite ajuste por cliente', async () => {
  const { company, opportunity } = await createOpportunityFixture('Projection')
  await createApprovalCommitment('APROBACION_GERENCIA_CONVERSION', {
    companyId: company.id,
    opportunityId: opportunity.id,
    title: 'Gerencia aprueba conversión para proyección',
  })
  const convertResponse = await apiRequest(
    'POST',
    `/api/opportunities/${opportunity.id}/convert-to-project`,
    {
      amountNet: 1000,
      taxPercent: 21,
      purchaseOrderNumber: 'OC-SMOKE-PROJ',
      purchaseOrderDate: '2026-04-28T00:00:00.000Z',
      purchaseOrderPaymentTerm: '30 días fecha factura',
    }
  )

  assert.equal(convertResponse.statusCode, 201, convertResponse.body)

  const convertBody = jsonBody<{ project: { id: string } }>(convertResponse)
  ids.projects.push(convertBody.project.id)
  await uploadPurchaseOrder(convertBody.project.id)

  await closeProjectThroughChecklist(convertBody.project.id, {
    invoiceNumber: 'FC-SMOKE-PROJ',
    collectedAmount: 1210,
  })

  const projectionYear = await nextAvailableProjectionYear()
  const generateResponse = await apiRequest('POST', '/api/sales-projections/generate', {
    year: projectionYear,
    baseYear: new Date().getUTCFullYear(),
    globalIncreasePct: 10,
  })

  assert.equal(generateResponse.statusCode, 201, generateResponse.body)

  const generateBody = jsonBody<{
    plan: {
      id: string
      year: number
      baseYear: number
      lines: Array<{
        id: string
        companyId: string
        currency: string
        baseAmountNet: string
        baseAmountGross: string
        globalIncreasePct: string
        projectedAmountNet: string
        projectedAmountGross: string
      }>
    }
  }>(generateResponse)
  ids.projectionPlans.push(generateBody.plan.id)

  const generatedLine = generateBody.plan.lines.find(
    (line) => line.companyId === company.id && line.currency === Currency.USD
  )

  assert.ok(generatedLine)
  assert.equal(String(generatedLine.baseAmountNet), '1000')
  assert.equal(String(generatedLine.baseAmountGross), '1210')
  assert.equal(String(generatedLine.globalIncreasePct), '10')
  assert.equal(String(generatedLine.projectedAmountNet), '1100')
  assert.equal(String(generatedLine.projectedAmountGross), '1331')

  const overrideResponse = await apiRequest(
    'PATCH',
    `/api/sales-projections/${generateBody.plan.id}/lines/${generatedLine.id}`,
    {
      overrideIncreasePct: 20,
      notes: 'Ajuste por cliente validado en smoke test.',
    }
  )

  assert.equal(overrideResponse.statusCode, 200, overrideResponse.body)

  const overrideBody = jsonBody<{
    line: {
      overrideIncreasePct: string | null
      projectedAmountNet: string
      projectedAmountGross: string
      notes: string | null
    }
  }>(overrideResponse)

  assert.equal(String(overrideBody.line.overrideIncreasePct), '20')
  assert.equal(String(overrideBody.line.projectedAmountNet), '1200')
  assert.equal(String(overrideBody.line.projectedAmountGross), '1452')
  assert.equal(overrideBody.line.notes, 'Ajuste por cliente validado en smoke test.')
})

test('permite configurar catálogo de medios y motivos de actividad', async () => {
  const previousSetting = await app.prisma.systemSetting.findUnique({
    where: { key: ACTIVITY_CATALOG_KEY },
  })

  try {
    const patchResponse = await apiRequest('PATCH', '/api/settings/activity-catalog', {
      media: ['Portal cliente smoke', 'WhatsApp'],
      reasons: ['Validación smoke', 'Entrega'],
    })

    assert.equal(patchResponse.statusCode, 200, patchResponse.body)

    const patchBody = jsonBody<{
      catalog: {
        media: string[]
        reasons: string[]
      }
    }>(patchResponse)

    assert.deepEqual(patchBody.catalog.media, ['Portal cliente smoke', 'WhatsApp'])
    assert.deepEqual(patchBody.catalog.reasons, ['Validación smoke', 'Entrega'])

    const getResponse = await apiRequest('GET', '/api/settings/activity-catalog')
    assert.equal(getResponse.statusCode, 200, getResponse.body)

    const getBody = jsonBody<{
      catalog: {
        media: string[]
        reasons: string[]
      }
    }>(getResponse)

    assert.ok(getBody.catalog.media.includes('Portal cliente smoke'))
    assert.ok(getBody.catalog.reasons.includes('Validación smoke'))
  } finally {
    if (previousSetting) {
      const restoredValue =
        previousSetting.value === null
          ? Prisma.JsonNull
          : (previousSetting.value as Prisma.InputJsonValue)

      await app.prisma.systemSetting.upsert({
        where: { key: ACTIVITY_CATALOG_KEY },
        update: {
          value: restoredValue,
          description: previousSetting.description,
        },
        create: {
          key: ACTIVITY_CATALOG_KEY,
          value: restoredValue,
          description: previousSetting.description,
        },
      })
    } else {
      await app.prisma.systemSetting.deleteMany({
        where: { key: ACTIVITY_CATALOG_KEY },
      })
    }
  }
})

test('genera alertas por actividades con próxima acción vencida', async () => {
  const { company, contact, opportunity } = await createOpportunityFixture('Activity Due')
  const contactOwner = await app.prisma.user.create({
    data: {
      email: `${uniqueLabel('activity-owner').replaceAll(' ', '.').toLowerCase()}@example.test`,
      passwordHash: 'not-used-in-smoke-tests',
      fullName: 'Smoke Test Contact Owner',
      role: Role.USER,
    },
  })
  ids.users.push(contactOwner.id)
  await app.prisma.contact.update({
    where: { id: contact.id },
    data: { ownerName: contactOwner.fullName },
  })
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
  yesterday.setUTCHours(0, 0, 0, 0)

  const activityResponse = await apiRequest('POST', '/api/activities', {
    companyId: company.id,
    contactId: contact.id,
    opportunityId: opportunity.id,
    type: ActivityType.EMAIL,
    medium: 'Email',
    reason: 'Seguimiento',
    subject: 'Seguimiento con alerta vencida',
    notes: 'Actividad creada para validar alerta operativa.',
    happenedAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
    nextAction: 'Confirmar fecha y horario',
    nextActionDate: yesterday.toISOString(),
  })

  assert.equal(activityResponse.statusCode, 201, activityResponse.body)

  const activity = jsonBody<{ activity: { id: string } }>(activityResponse).activity
  ids.activities.push(activity.id)

  const notificationsResponse = await apiRequest(
    'GET',
    '/api/notifications?status=ACTIVE&type=ACTIVITY_DUE&limit=100'
  )
  assert.equal(notificationsResponse.statusCode, 200, notificationsResponse.body)

  const notificationsBody = jsonBody<{
    notifications: Array<{
      activityId: string | null
      type: string
      severity: string
      activity: { id: string; nextAction: string | null } | null
    }>
  }>(notificationsResponse)
  assert.ok(
    notificationsBody.notifications.some(
      (notification) =>
        notification.activityId === activity.id &&
        notification.activity?.id === activity.id &&
        notification.activity.nextAction === 'Confirmar fecha y horario' &&
        notification.type === 'ACTIVITY_DUE' &&
        notification.severity === NotificationSeverity.CRITICAL
    )
  )
  const [opportunityOwnerAlertCount, contactOwnerAlertCount] = await Promise.all([
    app.prisma.notification.count({
      where: { userId: actorUserId, activityId: activity.id, type: 'ACTIVITY_DUE' },
    }),
    app.prisma.notification.count({
      where: { userId: contactOwner.id, activityId: activity.id, type: 'ACTIVITY_DUE' },
    }),
  ])
  assert.equal(opportunityOwnerAlertCount, 1)
  assert.equal(contactOwnerAlertCount, 0)

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
  tomorrow.setUTCHours(0, 0, 0, 0)
  const followUpResponse = await apiRequest('POST', '/api/activities', {
    companyId: company.id,
    contactId: contact.id,
    opportunityId: opportunity.id,
    parentActivityId: activity.id,
    type: ActivityType.EMAIL,
    medium: 'Email',
    reason: 'Seguimiento',
    subject: 'Seguimiento posterior',
    notes: 'No modifica el registro anterior; desplaza la alerta al seguimiento vigente.',
    happenedAt: new Date().toISOString(),
    nextAction: 'Validar nueva fecha',
    nextActionDate: tomorrow.toISOString(),
  })
  assert.equal(followUpResponse.statusCode, 201, followUpResponse.body)

  const followUp = jsonBody<{ activity: { id: string; parentActivityId: string | null } }>(
    followUpResponse
  ).activity
  ids.activities.push(followUp.id)
  assert.equal(followUp.parentActivityId, activity.id)

  const resolvedResponse = await apiRequest(
    'GET',
    '/api/notifications?status=ACTIVE&type=ACTIVITY_DUE&limit=100'
  )
  assert.equal(resolvedResponse.statusCode, 200, resolvedResponse.body)

  const resolvedBody = jsonBody<{
    notifications: Array<{ activityId: string | null }>
  }>(resolvedResponse)
  assert.equal(
    resolvedBody.notifications.some((notification) => notification.activityId === activity.id),
    false
  )

  const originalActivity = await app.prisma.activity.findUniqueOrThrow({
    where: { id: activity.id },
    select: { nextAction: true, nextActionDate: true },
  })
  assert.equal(originalActivity.nextAction, 'Confirmar fecha y horario')
  assert.equal(originalActivity.nextActionDate?.toISOString(), yesterday.toISOString())

  const parentWithFollowUps = await app.prisma.activity.findUniqueOrThrow({
    where: { id: activity.id },
    include: { followUpActivities: { select: { id: true } } },
  })
  assert.ok(
    parentWithFollowUps.followUpActivities.some((candidate) => candidate.id === followUp.id)
  )
})

test('sube, descarga y elimina evidencia local de una actividad', async () => {
  const { company, contact, opportunity } = await createOpportunityFixture('Evidence')
  const activityResponse = await apiRequest('POST', '/api/activities', {
    companyId: company.id,
    contactId: contact.id,
    opportunityId: opportunity.id,
    type: ActivityType.EMAIL,
    medium: 'Email',
    reason: 'Validación de evidencia',
    subject: 'Evidencia smoke',
    notes: 'Actividad creada por endpoint para validar medio, motivo y hora.',
    happenedAt: '2026-04-28T15:30:00.000Z',
    nextAction: 'Adjuntar evidencia',
    nextActionDate: '2026-04-29T00:00:00.000Z',
  })

  assert.equal(activityResponse.statusCode, 201, activityResponse.body)

  const activityBody = jsonBody<{
    activity: {
      id: string
      medium: string | null
      reason: string | null
      happenedAt: string
    }
  }>(activityResponse)
  const activity = activityBody.activity
  ids.activities.push(activity.id)
  assert.equal(activity.medium, 'Email')
  assert.equal(activity.reason, 'Validación de evidencia')
  assert.ok(activity.happenedAt.includes('2026-04-28T15:30:00.000Z'))

  const boundary = `crm-smoke-${Date.now()}`
  const fileContent = 'contenido de evidencia smoke'
  const multipartPayload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\n` +
        'Content-Disposition: form-data; name="file"; filename="evidencia smoke.txt"\r\n' +
        'Content-Type: text/plain\r\n\r\n'
    ),
    Buffer.from(fileContent),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ])

  const uploadResponse = await app.inject({
    method: 'POST',
    url: `/api/activities/${activity.id}/attachments`,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload: multipartPayload,
  })

  assert.equal(uploadResponse.statusCode, 201, uploadResponse.body)

  const uploadBody = jsonBody<{ attachment: { id: string; storageProvider: string } }>(
    uploadResponse
  )
  ids.attachments.push(uploadBody.attachment.id)
  assert.equal(uploadBody.attachment.storageProvider, 'LOCAL')

  const downloadResponse = await apiRequest(
    'GET',
    `/api/activities/${activity.id}/attachments/${uploadBody.attachment.id}/download`
  )

  assert.equal(downloadResponse.statusCode, 200, downloadResponse.body)
  assert.equal(downloadResponse.body, fileContent)

  const deleteResponse = await apiRequest(
    'DELETE',
    `/api/activities/${activity.id}/attachments/${uploadBody.attachment.id}`
  )

  assert.equal(deleteResponse.statusCode, 204, deleteResponse.body)

  const deletedAttachment = await app.prisma.activityAttachment.findUnique({
    where: { id: uploadBody.attachment.id },
    select: { id: true },
  })
  assert.equal(deletedAttachment, null)
})

test('sincroniza próxima acción del contacto y oportunidad al cargar actividad', async () => {
  const { company, contact, opportunity } = await createOpportunityFixture('Activity Snapshot')
  const activityResponse = await apiRequest('POST', '/api/activities', {
    companyId: company.id,
    contactId: contact.id,
    opportunityId: opportunity.id,
    type: ActivityType.WHATSAPP,
    medium: 'WhatsApp',
    reason: 'Seguimiento smoke',
    subject: 'Actividad con próxima acción',
    notes: 'Valida que la próxima acción visible en el CRM salga de la actividad más reciente.',
    happenedAt: '2026-05-10T14:00:00.000Z',
    nextAction: 'Confirmar visita técnica',
    nextActionDate: '2026-06-15T00:00:00.000Z',
  })

  assert.equal(activityResponse.statusCode, 201, activityResponse.body)

  const activity = jsonBody<{ activity: { id: string } }>(activityResponse).activity
  ids.activities.push(activity.id)

  const updatedContact = await app.prisma.contact.findUniqueOrThrow({
    where: { id: contact.id },
    select: { lastActivityDate: true, nextAction: true, nextActionDate: true },
  })
  const updatedOpportunity = await app.prisma.opportunity.findUniqueOrThrow({
    where: { id: opportunity.id },
    select: { lastActivityDate: true, nextAction: true, nextActionDate: true },
  })

  assert.equal(updatedContact.lastActivityDate?.toISOString(), '2026-05-10T14:00:00.000Z')
  assert.equal(updatedContact.nextAction, 'Confirmar visita técnica')
  assert.equal(updatedContact.nextActionDate?.toISOString(), '2026-06-15T00:00:00.000Z')
  assert.equal(updatedOpportunity.lastActivityDate?.toISOString(), '2026-05-10T14:00:00.000Z')
  assert.equal(updatedOpportunity.nextAction, 'Confirmar visita técnica')
  assert.equal(updatedOpportunity.nextActionDate?.toISOString(), '2026-06-15T00:00:00.000Z')
})

test('permite vincular una actividad a varios contactos de la misma empresa', async () => {
  const { company, contact } = await createOpportunityFixture('Activity Multi Contact')
  const secondContact = await app.prisma.contact.create({
    data: {
      companyId: company.id,
      fullName: uniqueLabel('Segundo contacto actividad'),
      email: `${uniqueLabel('multi-contact').replaceAll(' ', '.').toLowerCase()}@example.test`,
      ownerName: 'Smoke Test Admin',
    },
  })
  ids.contacts.push(secondContact.id)

  const activityResponse = await apiRequest('POST', '/api/activities', {
    companyId: company.id,
    contactIds: [contact.id, secondContact.id],
    type: ActivityType.EMAIL,
    medium: 'Email',
    reason: 'Comunicación grupal',
    subject: 'Mail enviado a varios contactos',
    notes: 'Valida actividad vinculada a múltiples personas de la empresa.',
    happenedAt: '2026-05-11T13:00:00.000Z',
    nextAction: 'Esperar respuesta de participantes',
    nextActionDate: '2026-06-16T00:00:00.000Z',
  })

  assert.equal(activityResponse.statusCode, 201, activityResponse.body)

  const activity = jsonBody<{
    activity: {
      id: string
      contactId: string | null
      contacts: Array<{ contactId: string; isPrimary: boolean }>
    }
  }>(activityResponse).activity
  ids.activities.push(activity.id)
  assert.equal(activity.contactId, contact.id)
  assert.deepEqual(
    activity.contacts.map((activityContact) => activityContact.contactId).sort(),
    [contact.id, secondContact.id].sort()
  )

  const secondContactActivitiesResponse = await apiRequest(
    'GET',
    `/api/activities?contactId=${secondContact.id}`
  )
  assert.equal(secondContactActivitiesResponse.statusCode, 200, secondContactActivitiesResponse.body)
  const secondContactActivities = jsonBody<{
    activities: Array<{ id: string }>
  }>(secondContactActivitiesResponse)
  assert.ok(
    secondContactActivities.activities.some((candidate) => candidate.id === activity.id)
  )

  const updatedContacts = await app.prisma.contact.findMany({
    where: { id: { in: [contact.id, secondContact.id] } },
    select: { id: true, nextAction: true, nextActionDate: true },
  })
  assert.equal(updatedContacts.length, 2)
  for (const updatedContact of updatedContacts) {
    assert.equal(updatedContact.nextAction, 'Esperar respuesta de participantes')
    assert.equal(updatedContact.nextActionDate?.toISOString(), '2026-06-16T00:00:00.000Z')
  }
})
