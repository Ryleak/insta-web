const databaseName = 'instagram-archive-viewer'
const databaseVersion = 1
const archiveStoreName = 'archives'
const latestArchiveKey = 'latest'

interface StoredArchive {
  id: typeof latestArchiveKey
  name: string
  type: string
  lastModified: number
  blob: Blob
}

function openArchiveDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('Bu tarayıcı yerel arşiv saklamayı desteklemiyor.'))
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(archiveStoreName, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Tarayıcıdaki arşiv deposu açılamadı.'))
    request.onblocked = () => reject(new Error('Tarayıcıdaki arşiv deposu başka bir sekme tarafından kilitlendi.'))
  })
}

function waitForTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Arşiv deposu işlemi tamamlanamadı.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Arşiv deposuna erişilemedi.'))
  })
}

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Arşiv deposundan okunamadı.'))
  })
}

export async function saveLastArchive(file: File): Promise<boolean> {
  const db = await openArchiveDatabase()
  try {
    const transaction = db.transaction(archiveStoreName, 'readwrite')
    const completed = waitForTransaction(transaction)
    transaction.objectStore(archiveStoreName).put({
      id: latestArchiveKey,
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
      blob: file,
    } satisfies StoredArchive)
    await completed

    try {
      return await navigator.storage?.persist?.() ?? false
    } catch {
      return false
    }
  } finally {
    db.close()
  }
}

export async function loadLastArchive(): Promise<File | null> {
  const db = await openArchiveDatabase()
  try {
    const transaction = db.transaction(archiveStoreName, 'readonly')
    const completed = waitForTransaction(transaction)
    const record = await readRequest(transaction.objectStore(archiveStoreName).get(latestArchiveKey)) as StoredArchive | undefined
    await completed
    if (!record) return null
    return new File([record.blob], record.name, { type: record.type, lastModified: record.lastModified })
  } finally {
    db.close()
  }
}

export async function removeLastArchive(): Promise<void> {
  const db = await openArchiveDatabase()
  try {
    const transaction = db.transaction(archiveStoreName, 'readwrite')
    const completed = waitForTransaction(transaction)
    transaction.objectStore(archiveStoreName).delete(latestArchiveKey)
    await completed
  } finally {
    db.close()
  }
}
