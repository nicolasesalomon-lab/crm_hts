import { randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AttachmentStorageProvider } from '@prisma/client'
import { env } from '../config/env.js'

const uploadRoot = path.isAbsolute(env.LOCAL_UPLOAD_DIR)
  ? env.LOCAL_UPLOAD_DIR
  : path.resolve(process.cwd(), env.LOCAL_UPLOAD_DIR)

export class UnsupportedAttachmentStorageError extends Error {
  constructor(provider: AttachmentStorageProvider) {
    super(`Proveedor de adjuntos no soportado: ${provider}`)
  }
}

export function sanitizeAttachmentFileName(fileName: string) {
  const safeName = fileName
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^_+|_+$/g, '')

  return safeName || 'evidencia'
}

type SaveAttachmentInput = {
  activityId?: string
  projectId?: string
  conversionRequestId?: string
  fileName: string
  buffer: Buffer
}

type SavedAttachment = {
  storageProvider: AttachmentStorageProvider
  storageKey: string
  sizeBytes: number
}

type AttachmentDownload = {
  stream: ReturnType<typeof createReadStream>
  sizeBytes: number
}

export interface AttachmentStorageAdapter {
  provider: AttachmentStorageProvider
  save: (input: SaveAttachmentInput) => Promise<SavedAttachment>
  open: (storageKey: string) => Promise<AttachmentDownload | null>
  delete: (storageKey: string) => Promise<void>
}

class LocalAttachmentStorage implements AttachmentStorageAdapter {
  provider = AttachmentStorageProvider.LOCAL

  private getUploadPath(storageKey: string) {
    const absolutePath = path.resolve(uploadRoot, storageKey)

    if (absolutePath !== uploadRoot && !absolutePath.startsWith(`${uploadRoot}${path.sep}`)) {
      throw new Error('Ruta de adjunto inválida')
    }

    return absolutePath
  }

  async save(input: SaveAttachmentInput) {
    const ownerId = input.activityId ?? input.projectId ?? input.conversionRequestId

    if (!ownerId) {
      throw new Error('El adjunto necesita una actividad, proyecto o solicitud asociada')
    }

    const safeFileName = sanitizeAttachmentFileName(input.fileName)
    const namespace = input.projectId
      ? 'projects'
      : input.conversionRequestId
        ? 'conversion-requests'
        : 'activities'
    const storageKey = `${namespace}/${ownerId}/${Date.now()}-${randomUUID()}-${safeFileName}`
    const filePath = this.getUploadPath(storageKey)

    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, input.buffer)

    return {
      storageProvider: this.provider,
      storageKey,
      sizeBytes: input.buffer.byteLength,
    }
  }

  async open(storageKey: string) {
    const filePath = this.getUploadPath(storageKey)
    const fileStats = await stat(filePath).catch(() => null)

    if (!fileStats) {
      return null
    }

    return {
      stream: createReadStream(filePath),
      sizeBytes: fileStats.size,
    }
  }

  async delete(storageKey: string) {
    await unlink(this.getUploadPath(storageKey)).catch(() => undefined)
  }
}

class GoogleDriveAttachmentStorage implements AttachmentStorageAdapter {
  provider = AttachmentStorageProvider.GOOGLE_DRIVE

  async save(_input: SaveAttachmentInput): Promise<SavedAttachment> {
    throw new UnsupportedAttachmentStorageError(this.provider)
  }

  async open(_storageKey: string): Promise<AttachmentDownload | null> {
    throw new UnsupportedAttachmentStorageError(this.provider)
  }

  async delete(_storageKey: string): Promise<void> {
    throw new UnsupportedAttachmentStorageError(this.provider)
  }
}

const localAttachmentStorage = new LocalAttachmentStorage()
const googleDriveAttachmentStorage = new GoogleDriveAttachmentStorage()

export function isAttachmentStorageConfigured(provider: AttachmentStorageProvider) {
  if (provider === AttachmentStorageProvider.LOCAL) {
    return true
  }

  if (provider === AttachmentStorageProvider.GOOGLE_DRIVE) {
    return false
  }

  return false
}

export function getAttachmentStorage(provider: AttachmentStorageProvider) {
  if (provider === AttachmentStorageProvider.LOCAL) {
    return localAttachmentStorage
  }

  if (provider === AttachmentStorageProvider.GOOGLE_DRIVE) {
    return googleDriveAttachmentStorage
  }

  throw new UnsupportedAttachmentStorageError(provider)
}

export function getDefaultAttachmentStorage() {
  return getAttachmentStorage(env.ATTACHMENT_STORAGE_PROVIDER)
}

export function getAttachmentStorageStatus() {
  const provider = env.ATTACHMENT_STORAGE_PROVIDER

  return {
    provider,
    configured: isAttachmentStorageConfigured(provider),
    implemented: provider === AttachmentStorageProvider.LOCAL,
    localUploadDir: provider === AttachmentStorageProvider.LOCAL ? uploadRoot : null,
    googleDriveFolderIdConfigured: Boolean(env.GOOGLE_DRIVE_FOLDER_ID),
    googleDriveServiceAccountConfigured: Boolean(env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON),
  }
}
