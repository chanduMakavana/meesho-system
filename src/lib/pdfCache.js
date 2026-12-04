const DB_NAME = 'meesho_system_cache';
const STORE_PDFS = 'pdfs';
const STORE_LOCAL_DB = 'local_store';
const DB_VERSION = 1;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        db.createObjectStore(STORE_PDFS);
      }
      if (!db.objectStoreNames.contains(STORE_LOCAL_DB)) {
        db.createObjectStore(STORE_LOCAL_DB);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheSourcePdf(batchId, uint8OrArrayBuffer) {
  const db = await openDb();
  if (!db) return;
  const bytes =
    uint8OrArrayBuffer instanceof Uint8Array
      ? uint8OrArrayBuffer
      : new Uint8Array(uint8OrArrayBuffer);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    tx.objectStore(STORE_PDFS).put(bytes, batchId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedSourcePdf(batchId) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const req = tx.objectStore(STORE_PDFS).get(batchId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCachedSourcePdf(batchId) {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    tx.objectStore(STORE_PDFS).delete(batchId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGet(key, fallback = null) {
  const db = await openDb();
  if (!db) return fallback;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_DB, 'readonly');
    const req = tx.objectStore(STORE_LOCAL_DB).get(key);
    req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key, val) {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LOCAL_DB, 'readwrite');
    tx.objectStore(STORE_LOCAL_DB).put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
