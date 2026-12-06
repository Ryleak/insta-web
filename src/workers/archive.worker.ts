/// <reference lib="webworker" />

import { strFromU8, Unzip, UnzipInflate } from 'fflate'
import { getCategoryKey, normalizeArchivePath } from '../lib/archive'
import { consumePhase1Json, createPhase1Data } from '../lib/phase1'
import { consumePhase2Json, createPhase2Data } from '../lib/phase2'
import { consumePhase3Json, createPhase3Data } from '../lib/phase3'
import { consumePhase4Json, createPhase4Data } from '../lib/phase4'
import { consumePhase5Json, createPhase5Data } from '../lib/phase5'
import { consumePhase6Json, createPhase6Data } from '../lib/phase6'
import type { Phase1Data } from '../lib/phase1'
import type { Phase2Data } from '../lib/phase2'
import type { Phase3Data } from '../lib/phase3'
import type { MessageAttachmentFile, Phase4Data, MessageAttachmentKind } from '../lib/phase4'
import type { Phase5Data } from '../lib/phase5'
import type { Phase6Data } from '../lib/phase6'
import type { InventoryEntry, ScanProgress, ScanRequest, ScanResponse } from '../lib/archive'

const progressIntervalBytes = 2 * 1024 * 1024
const jsonExtension = /\.json$/i
const zipEndSignature = 0x06054b50
const zipEndRecordLength = 22
const maxZipCommentLength = 0xffff
const zip64Sentinel16 = 0xffff
const zip64Sentinel32 = 0xffffffff

function isJsonPath(path: string): boolean {
  return jsonExtension.test(path)
}

function createEntry(path: string, sizeBytes: number, status: InventoryEntry['status'], message?: string): InventoryEntry {
  return {
    path,
    sizeBytes,
    kind: isJsonPath(path) ? 'json' : 'other',
    category: getCategoryKey(path),
    status,
    ...(message ? { message } : {}),
  }
}

function reportProgress(progress: ScanProgress) {
  self.postMessage({ type: 'progress', progress } satisfies ScanResponse)
}

function parseJsonEntry(
  entry: InventoryEntry,
  path: string,
  chunks: Uint8Array[],
  byteLength: number,
  phase1Data: Phase1Data,
  phase2Data: Phase2Data,
  phase3Data: Phase3Data,
  phase4Data: Phase4Data,
  phase5Data: Phase5Data,
  phase6Data: Phase6Data,
): number {
  const content = new Uint8Array(byteLength)
  let offset = 0
  for (const chunk of chunks) {
    content.set(chunk, offset)
    offset += chunk.length
  }

  try {
    const parsed: unknown = JSON.parse(strFromU8(content))
    consumePhase1Json(phase1Data, path, parsed)
    consumePhase2Json(phase2Data, path, parsed)
    consumePhase3Json(phase3Data, path, parsed)
    consumePhase4Json(phase4Data, path, parsed)
    consumePhase5Json(phase5Data, path, parsed)
    consumePhase6Json(phase6Data, path, parsed)
    entry.status = 'parsed'
    entry.sizeBytes = byteLength
    return byteLength
  } catch {
    entry.status = 'parse-error'
    entry.message = 'JSON ayrıştırılamadı.'
    return 0
  }
}

function getAttachmentMimeType(path: string, kind: MessageAttachmentKind): string {
  const extension = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
  if (kind === 'photo') {
    if (extension === 'png') return 'image/png'
    if (extension === 'webp') return 'image/webp'
    if (extension === 'gif') return 'image/gif'
    return 'image/jpeg'
  }
  if (kind === 'video') {
    if (extension === 'webm') return 'video/webm'
    if (extension === 'mov') return 'video/quicktime'
    return 'video/mp4'
  }
  if (extension === 'mp3') return 'audio/mpeg'
  if (extension === 'ogg' || extension === 'oga') return 'audio/ogg'
  if (extension === 'webm') return 'audio/webm'
  return 'audio/mp4'
}

function matchMessageAttachment(
  path: string,
  requested: Map<string, MessageAttachmentKind>,
): { path: string; kind: MessageAttachmentKind } | null {
  for (const [requestedPath, kind] of requested) {
    if (path === requestedPath || path.endsWith(`/${requestedPath}`)) {
      return { path: requestedPath, kind }
    }
  }
  return null
}

function getRequestedMessageAttachments(data: Phase4Data, phase5Data?: Phase5Data): Map<string, MessageAttachmentKind> {
  const requested = new Map<string, MessageAttachmentKind>()
  for (const thread of data.threads) {
    for (const message of thread.messages) {
      for (const attachment of message.attachments) {
        if (attachment.path && !requested.has(attachment.path)) {
          requested.set(attachment.path, attachment.kind)
        }
      }
    }
  }
  for (const path of phase5Data?.mediaPaths ?? []) {
    if (requested.has(path)) continue
    const extension = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
    const kind: MessageAttachmentKind = ['mp4', 'mov', 'webm', 'm4v'].includes(extension ?? '') ? 'video'
      : ['mp3', 'ogg', 'oga', 'aac', 'wav'].includes(extension ?? '') ? 'audio'
        : 'photo'
    requested.set(path, kind)
  }
  return requested
}

async function collectZipMessageAttachments(file: File, phase4Data: Phase4Data, phase5Data: Phase5Data): Promise<MessageAttachmentFile[]> {
  const requested = getRequestedMessageAttachments(phase4Data, phase5Data)
  if (requested.size === 0) return []

  const attachments: MessageAttachmentFile[] = []
  const foundPaths = new Set<string>()
  const unzip = new Unzip(fileEntry => {
    const path = normalizeArchivePath(fileEntry.name)
    if (!path) return
    const match = matchMessageAttachment(path, requested)
    if (!match || foundPaths.has(match.path)) return

    const chunks: Uint8Array[] = []
    fileEntry.ondata = (error, chunk, final) => {
      if (error) {
        chunks.length = 0
        return
      }
      if (chunk.length > 0) chunks.push(chunk)
      if (final) {
        const byteLength = chunks.reduce((total, item) => total + item.length, 0)
        const content = new Uint8Array(byteLength)
        let offset = 0
        for (const item of chunks) {
          content.set(item, offset)
          offset += item.length
        }
        attachments.push({
          path: match.path,
          blob: new Blob([content.buffer], { type: getAttachmentMimeType(match.path, match.kind) }),
        })
        foundPaths.add(match.path)
      }
    }

    try {
      fileEntry.start()
    } catch {
      chunks.length = 0
    }
  })

  unzip.register(UnzipInflate)
  const reader = file.stream().getReader()
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        unzip.push(new Uint8Array(), true)
        break
      }
      unzip.push(value, false)
    }
  } catch (error) {
    reader.releaseLock()
    throw error
  }
  return attachments
}

function collectFolderMessageAttachments(
  files: Array<{ file: File; path: string }>,
  phase4Data: Phase4Data,
): MessageAttachmentFile[] {
  const requested = getRequestedMessageAttachments(phase4Data)
  const attachments: MessageAttachmentFile[] = []
  const foundPaths = new Set<string>()
  for (const item of files) {
    const path = normalizeArchivePath(item.path)
    if (!path) continue
    const match = matchMessageAttachment(path, requested)
    if (!match || foundPaths.has(match.path)) continue
    attachments.push({
      path: match.path,
      blob: item.file.slice(0, item.file.size, getAttachmentMimeType(match.path, match.kind)),
    })
    foundPaths.add(match.path)
  }
  return attachments
}

async function readZipEntryCount(file: File): Promise<number> {
  const tailLength = Math.min(file.size, zipEndRecordLength + maxZipCommentLength)
  const tail = new Uint8Array(await file.slice(file.size - tailLength).arrayBuffer())
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let endOffset = -1

  for (let offset = tail.byteLength - zipEndRecordLength; offset >= 0; offset--) {
    if (
      view.getUint32(offset, true) === zipEndSignature &&
      offset + zipEndRecordLength + view.getUint16(offset + 20, true) === tail.byteLength
    ) {
      endOffset = offset
      break
    }
  }

  if (endOffset < 0) throw new Error('ZIP end record is missing.')

  const diskNumber = view.getUint16(endOffset + 4, true)
  const centralDirectoryDisk = view.getUint16(endOffset + 6, true)
  const entriesOnDisk = view.getUint16(endOffset + 8, true)
  const totalEntries = view.getUint16(endOffset + 10, true)
  const centralDirectorySize = view.getUint32(endOffset + 12, true)
  const centralDirectoryOffset = view.getUint32(endOffset + 16, true)
  const endRecordPosition = file.size - tailLength + endOffset

  if (
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    entriesOnDisk === zip64Sentinel16 ||
    totalEntries === zip64Sentinel16 ||
    centralDirectorySize === zip64Sentinel32 ||
    centralDirectoryOffset === zip64Sentinel32
  ) {
    throw new Error('ZIP layout is unsupported.')
  }

  if (centralDirectoryOffset + centralDirectorySize !== endRecordPosition) {
    throw new Error('ZIP central directory is incomplete.')
  }

  return totalEntries
}

async function scanZip(file: File): Promise<void> {
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  const validSignature =
    signature[0] === 0x50 &&
    signature[1] === 0x4b &&
    ((signature[2] === 0x03 && signature[3] === 0x04) ||
      (signature[2] === 0x05 && signature[3] === 0x06) ||
      (signature[2] === 0x07 && signature[3] === 0x08))

  if (!validSignature) {
    self.postMessage({ type: 'error', message: 'Seçilen dosya geçerli bir ZIP arşivi değil.' } satisfies ScanResponse)
    return
  }

  let expectedEntryCount: number
  try {
    expectedEntryCount = await readZipEntryCount(file)
  } catch {
    self.postMessage({
      type: 'error',
      message: 'ZIP arşivi tamamlanmamış, hasarlı veya desteklenmeyen bir biçimde.',
    } satisfies ScanResponse)
    return
  }

  const entries: InventoryEntry[] = []
  let archiveEntryCount = 0
  let jsonBytes = 0
  let processedBytes = 0
  let nextProgressAt = progressIntervalBytes
  let zipError = false
  const phase1Data = createPhase1Data()
  const phase2Data = createPhase2Data()
  const phase3Data = createPhase3Data()
  const phase4Data = createPhase4Data()
  const phase5Data = createPhase5Data()
  const phase6Data = createPhase6Data()
  const unzip = new Unzip(fileEntry => {
    archiveEntryCount++
    if (fileEntry.name.endsWith('/')) return

    const path = normalizeArchivePath(fileEntry.name)
    if (!path) {
      entries.push(createEntry(fileEntry.name, fileEntry.originalSize ?? 0, 'unsafe-path', 'Güvensiz arşiv yolu.'))
      return
    }

    if (!isJsonPath(path)) {
      entries.push(createEntry(path, fileEntry.originalSize ?? 0, 'unsupported', 'Bu Faz 0 sürümünde dosya türü işlenmiyor.'))
      return
    }

    const entry = createEntry(path, fileEntry.originalSize ?? 0, 'parse-error', 'ZIP girdisi okunamadı.')
    entries.push(entry)

    if (zipError) return

    const chunks: Uint8Array[] = []
    let byteLength = 0
    let entryFailed = false
    fileEntry.ondata = (error, chunk, final) => {
      if (error) {
        entryFailed = true
        entry.status = 'parse-error'
        entry.message = 'ZIP girdisi çözülemedi.'
        chunks.length = 0
        return
      }

      if (entryFailed) return
      if (chunk.length > 0) {
        chunks.push(chunk)
        byteLength += chunk.length
      }

      if (final) jsonBytes += parseJsonEntry(entry, path, chunks, byteLength, phase1Data, phase2Data, phase3Data, phase4Data, phase5Data, phase6Data)
    }

    try {
      fileEntry.start()
    } catch {
      entry.status = 'unsupported'
      entry.message = 'ZIP sıkıştırma biçimi desteklenmiyor.'
      chunks.length = 0
    }
  })

  unzip.register(UnzipInflate)
  const reader = file.stream().getReader()

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        unzip.push(new Uint8Array(), true)
        break
      }

      unzip.push(value, false)
      processedBytes += value.byteLength
      if (processedBytes >= nextProgressAt) {
        reportProgress({ processedFiles: entries.length, processedBytes, totalBytes: file.size })
        nextProgressAt += progressIntervalBytes
      }
    }
  } catch {
    zipError = true
    reader.releaseLock()
    self.postMessage({
      type: 'error',
      message: 'ZIP taranırken hata oluştu. Dosya bozuk veya desteklenmeyen bir biçimde olabilir.',
    } satisfies ScanResponse)
    return
  }

  reportProgress({ processedFiles: entries.length, processedBytes: file.size, totalBytes: file.size })
  if (archiveEntryCount !== expectedEntryCount) {
    self.postMessage({
      type: 'error',
      message: 'ZIP içindeki dosya listesi eksik veya ZIP arşivi tutarsız.',
    } satisfies ScanResponse)
    return
  }

  const referencedAssets = await collectZipMessageAttachments(file, phase4Data, phase5Data)
  phase4Data.attachments = referencedAssets.filter(asset => phase4Data.attachmentPaths.includes(asset.path))
  phase5Data.media = referencedAssets
    .filter(asset => phase5Data.mediaPaths.includes(asset.path))
    .map(asset => ({ ...asset, mimeType: asset.blob.type }))
  self.postMessage({
    type: 'complete',
    source: 'zip',
    entries,
    archiveBytes: file.size,
    jsonBytes,
    phase1Data,
    phase2Data,
    phase3Data,
    phase4Data,
    phase5Data,
    phase6Data,
  } satisfies ScanResponse)
}

async function scanFolder(files: Array<{ file: File; path: string }>): Promise<void> {
  const entries: InventoryEntry[] = []
  const totalBytes = files.reduce((total, item) => total + item.file.size, 0)
  let processedBytes = 0
  let jsonBytes = 0
  const phase1Data = createPhase1Data()
  const phase2Data = createPhase2Data()
  const phase3Data = createPhase3Data()
  const phase4Data = createPhase4Data()
  const phase5Data = createPhase5Data()
  const phase6Data = createPhase6Data()

  for (let index = 0; index < files.length; index++) {
    const { file, path: sourcePath } = files[index]
    const path = normalizeArchivePath(sourcePath)

    if (!path) {
      entries.push(createEntry(sourcePath, file.size, 'unsafe-path', 'Güvensiz dosya yolu.'))
    } else if (!isJsonPath(path)) {
      entries.push(createEntry(path, file.size, 'unsupported', 'Bu Faz 0 sürümünde dosya türü işlenmiyor.'))
    } else {
      const entry = createEntry(path, file.size, 'parse-error', 'JSON okunamadı.')
      entries.push(entry)
      try {
        const parsed: unknown = JSON.parse(await file.text())
        consumePhase1Json(phase1Data, path, parsed)
        consumePhase2Json(phase2Data, path, parsed)
        consumePhase3Json(phase3Data, path, parsed)
        consumePhase4Json(phase4Data, path, parsed)
        consumePhase5Json(phase5Data, path, parsed)
        consumePhase6Json(phase6Data, path, parsed)
        entry.status = 'parsed'
        jsonBytes += file.size
      } catch {
        entry.message = 'JSON ayrıştırılamadı.'
      }
    }

    processedBytes += file.size
    if ((index + 1) % 10 === 0 || index === files.length - 1) {
      reportProgress({
        processedFiles: index + 1,
        totalFiles: files.length,
        processedBytes,
        totalBytes,
      })
    }
  }

  phase4Data.attachments = collectFolderMessageAttachments(files, phase4Data)
  const foundPhase5Media = new Set<string>()
  for (const item of files) {
    const path = normalizeArchivePath(item.path)
    if (!path) continue
    const mediaPath = phase5Data.mediaPaths.find(requested => path === requested || path.endsWith(`/${requested}`))
    if (!mediaPath || foundPhase5Media.has(mediaPath)) continue
    const extension = mediaPath.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
    const kind: MessageAttachmentKind = ['mp4', 'mov', 'webm', 'm4v'].includes(extension ?? '') ? 'video'
      : ['mp3', 'ogg', 'oga', 'aac', 'wav'].includes(extension ?? '') ? 'audio'
        : 'photo'
    const mimeType = getAttachmentMimeType(mediaPath, kind)
    phase5Data.media.push({
      path: mediaPath,
      blob: item.file.slice(0, item.file.size, mimeType),
      mimeType,
    })
    foundPhase5Media.add(mediaPath)
  }
  self.postMessage({
    type: 'complete',
    source: 'folder',
    entries,
    archiveBytes: totalBytes,
    jsonBytes,
    phase1Data,
    phase2Data,
    phase3Data,
    phase4Data,
    phase5Data,
    phase6Data,
  } satisfies ScanResponse)
}

self.onmessage = async (event: MessageEvent<ScanRequest>) => {
  try {
    if (event.data.kind === 'zip') {
      await scanZip(event.data.file)
      return
    }

    await scanFolder(event.data.files)
  } catch {
    self.postMessage({
      type: 'error',
      message: 'Arşiv taranırken beklenmeyen bir hata oluştu. Dosyayı yeniden seçip tekrar dene.',
    } satisfies ScanResponse)
  }
}
