import net from 'node:net'
import tls from 'node:tls'
import { env } from '../config/env.js'

interface SmtpConnection {
  writeLine: (line: string) => Promise<void>
  readResponse: () => Promise<{ code: number; message: string }>
  upgradeToTls: () => Promise<void>
  close: () => void
}

interface SendMailInput {
  to: string
  subject: string
  text: string
  html: string
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function createError(prefix: string, response: { code: number; message: string }) {
  return new Error(`${prefix}: ${response.code} ${response.message}`)
}

function createConnection(): Promise<SmtpConnection> {
  return new Promise((resolve, reject) => {
    const secure = env.SMTP_SECURE ?? false
    let socket: net.Socket | tls.TLSSocket
    let buffer = ''
    const queue: Array<(value: { code: number; message: string }) => void> = []

    const consume = () => {
      while (true) {
        const separatorIndex = buffer.indexOf('\r\n')

        if (separatorIndex === -1) {
          return
        }

        const line = buffer.slice(0, separatorIndex)
        buffer = buffer.slice(separatorIndex + 2)

        if (!/^\d{3}[ -]/.test(line)) {
          continue
        }

        if (line[3] === '-') {
          continue
        }

        const code = Number(line.slice(0, 3))
        const message = line.slice(4)
        const next = queue.shift()

        if (next) {
          next({ code, message })
        }
      }
    }

    const attachListeners = () => {
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8')
        consume()
      })
      socket.on('error', reject)
    }

    const connectOptions = {
      host: env.SMTP_HOST!,
      port: env.SMTP_PORT,
    }

    socket = secure ? tls.connect(connectOptions) : net.connect(connectOptions)

    socket.once('connect', () => {
      attachListeners()
      resolve({
        writeLine(line) {
          return new Promise((writeResolve, writeReject) => {
            socket.write(`${line}\r\n`, (error) => {
              if (error) {
                writeReject(error)
                return
              }

              writeResolve()
            })
          })
        },
        readResponse() {
          return new Promise((responseResolve) => {
            queue.push(responseResolve)
            consume()
          })
        },
        upgradeToTls() {
          return new Promise((upgradeResolve, upgradeReject) => {
            socket.removeAllListeners('data')
            socket.removeAllListeners('error')
            const tlsSocket = tls.connect({
              socket,
              servername: env.SMTP_HOST!,
            })
            socket = tlsSocket
            buffer = ''
            tlsSocket.once('secureConnect', () => {
              attachListeners()
              upgradeResolve()
            })
            tlsSocket.once('error', upgradeReject)
          })
        },
        close() {
          socket.end()
        },
      })
    })

    socket.once('error', reject)
  })
}

function toBase64(value: string) {
  return Buffer.from(value, 'utf8').toString('base64')
}

function escapeHeader(value: string) {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function buildMimeMessage({ to, subject, text, html }: SendMailInput) {
  const fromName = env.SMTP_FROM_NAME || 'CRM HTS'
  const fromAddress = env.SMTP_FROM_EMAIL || env.SMTP_USER || 'no-reply@example.com'
  const boundary = `crm-hts-${Date.now()}`

  return [
    `From: ${escapeHeader(fromName)} <${fromAddress}>`,
    `To: <${to}>`,
    `Subject: ${escapeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    html,
    `--${boundary}--`,
    '.',
  ].join('\r\n')
}

export function isSmtpConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM_EMAIL)
}

export async function sendMail(input: SendMailInput) {
  if (!isSmtpConfigured()) {
    throw new Error('SMTP no configurado')
  }

  const connection = await createConnection()

  try {
    const greeting = await connection.readResponse()
    if (greeting.code >= 400) {
      throw createError('SMTP greeting inválido', greeting)
    }

    await connection.writeLine(`EHLO crm-hts.local`)
    let response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('EHLO falló', response)
    }

    if (!(env.SMTP_SECURE ?? false) && (env.SMTP_STARTTLS ?? true)) {
      await connection.writeLine('STARTTLS')
      response = await connection.readResponse()
      if (response.code >= 400) {
        throw createError('STARTTLS falló', response)
      }

      await connection.upgradeToTls()
      await connection.writeLine('EHLO crm-hts.local')
      response = await connection.readResponse()
      if (response.code >= 400) {
        throw createError('EHLO post-TLS falló', response)
      }
    }

    await connection.writeLine('AUTH LOGIN')
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('AUTH LOGIN falló', response)
    }

    await connection.writeLine(toBase64(env.SMTP_USER!))
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('SMTP usuario rechazado', response)
    }

    await connection.writeLine(toBase64(env.SMTP_PASS!))
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('SMTP contraseña rechazada', response)
    }

    await connection.writeLine(`MAIL FROM:<${env.SMTP_FROM_EMAIL}>`)
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('MAIL FROM falló', response)
    }

    await connection.writeLine(`RCPT TO:<${input.to}>`)
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('RCPT TO falló', response)
    }

    await connection.writeLine('DATA')
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('DATA falló', response)
    }

    await connection.writeLine(buildMimeMessage(input))
    response = await connection.readResponse()
    if (response.code >= 400) {
      throw createError('Envío SMTP falló', response)
    }

    await connection.writeLine('QUIT')
    await connection.readResponse().catch(() => undefined)
  } finally {
    connection.close()
  }
}

export function renderPasswordResetEmail(input: {
  fullName: string
  resetUrl: string
  expiresAt: string
}) {
  const expirationLabel = new Date(input.expiresAt).toLocaleString('es-AR')
  const text = [
    `Hola ${input.fullName},`,
    '',
    'Recibimos un pedido para restablecer tu contraseña del CRM HTS.',
    `Usá este enlace de un solo uso: ${input.resetUrl}`,
    `Vence: ${expirationLabel}`,
    '',
    'Si no pediste este cambio, ignorá este correo.',
  ].join('\n')

  const html = `
    <div style="font-family:Arial,sans-serif;background:#f5f7fb;padding:32px;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px">
        <div style="display:inline-block;padding:10px 14px;border-radius:999px;background:#0f172a;color:#ffffff;font-weight:700;letter-spacing:.08em;font-size:12px">CRM HTS</div>
        <h1 style="margin:24px 0 12px;font-size:26px;line-height:1.15">Restablecé tu contraseña</h1>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6">Hola ${input.fullName}, recibimos un pedido para restablecer tu contraseña.</p>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.6">El enlace es de un solo uso y vence el <strong>${expirationLabel}</strong>.</p>
        <a href="${input.resetUrl}" style="display:inline-block;padding:14px 20px;border-radius:12px;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700">Crear nueva contraseña</a>
        <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#475569">Si no pediste este cambio, ignorá este correo. Tu contraseña actual seguirá vigente.</p>
        <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all">${input.resetUrl}</p>
      </div>
    </div>
  `.trim()

  return {
    subject: 'CRM HTS | Restablecer contraseña',
    text,
    html,
  }
}

export function renderTaskAssignmentEmail(input: {
  recipientName: string
  taskTitle: string
  taskUrl: string
  companyName: string
  requesterName?: string | null
  assigneeLabel?: string | null
  neededBy?: string | Date | null
  priority?: string | null
  description?: string | null
}) {
  const neededByLabel = input.neededBy
    ? new Date(input.neededBy).toLocaleString('es-AR')
    : 'Sin fecha de necesidad'
  const requesterLabel = input.requesterName || 'CRM HTS'
  const assigneeLabel = input.assigneeLabel || 'Sin asignación específica'
  const priorityLabel = input.priority || 'MEDIA'
  const descriptionText = input.description?.trim()
  const text = [
    `Hola ${input.recipientName},`,
    '',
    'Tenés una nueva solicitud interna asignada en el CRM HTS.',
    '',
    `Solicitud: ${input.taskTitle}`,
    `Empresa: ${input.companyName}`,
    `Solicitante: ${requesterLabel}`,
    `Asignación: ${assigneeLabel}`,
    `Prioridad: ${priorityLabel}`,
    `Fecha de necesidad: ${neededByLabel}`,
    ...(descriptionText ? ['', `Detalle: ${descriptionText}`] : []),
    '',
    `Abrir solicitud: ${input.taskUrl}`,
  ].join('\n')

  const html = `
    <div style="font-family:Arial,sans-serif;background:#f5f7fb;padding:32px;color:#0f172a">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px">
        <div style="display:inline-block;padding:10px 14px;border-radius:999px;background:#0f172a;color:#ffffff;font-weight:700;letter-spacing:.08em;font-size:12px">CRM HTS</div>
        <h1 style="margin:24px 0 12px;font-size:24px;line-height:1.2">Nueva solicitud interna asignada</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6">Hola ${escapeHtml(input.recipientName)}, tenés una nueva tarea para revisar.</p>
        <div style="border:1px solid #e2e8f0;border-radius:14px;padding:18px;background:#f8fafc">
          <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.12em;color:#64748b">Solicitud</p>
          <h2 style="margin:0 0 16px;font-size:20px;line-height:1.25">${escapeHtml(input.taskTitle)}</h2>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><strong>Empresa:</strong> ${escapeHtml(input.companyName)}</p>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><strong>Solicitante:</strong> ${escapeHtml(requesterLabel)}</p>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><strong>Asignación:</strong> ${escapeHtml(assigneeLabel)}</p>
          <p style="margin:0 0 8px;font-size:14px;line-height:1.6"><strong>Prioridad:</strong> ${escapeHtml(priorityLabel)}</p>
          <p style="margin:0;font-size:14px;line-height:1.6"><strong>Fecha de necesidad:</strong> ${escapeHtml(neededByLabel)}</p>
        </div>
        ${
          descriptionText
            ? `<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#334155">${escapeHtml(descriptionText)}</p>`
            : ''
        }
        <a href="${escapeHtml(input.taskUrl)}" style="display:inline-block;margin-top:24px;padding:14px 20px;border-radius:12px;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700">Abrir solicitud</a>
        <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all">${escapeHtml(input.taskUrl)}</p>
      </div>
    </div>
  `.trim()

  return {
    subject: `CRM HTS | Nueva solicitud interna: ${input.taskTitle}`,
    text,
    html,
  }
}
