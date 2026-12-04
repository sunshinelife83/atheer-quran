const DB_NAME = "AtheerQuranOfflineDB";
const STORE = "offline_audios";

function openOfflineAudioDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error("IndexedDB is unavailable"));

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) database.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onblocked = () => reject(new Error("Offline audio database upgrade is blocked by another tab"));
    request.onerror = () => reject(request.error || new Error("Unable to open offline audio database"));
  });
}

function runOfflineAudioTransaction(transactionMode, execute) {
  return openOfflineAudioDatabase().then((database) => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      database.close();
      fn(value);
    };

    let transaction;
    try {
      transaction = database.transaction(STORE, transactionMode);
    } catch (error) {
      database.close();
      reject(error);
      return;
    }

    let resultValue;
    transaction.oncomplete = () => finish(resolve, resultValue);
    transaction.onabort = () => finish(reject, transaction.error || new Error("Offline audio transaction aborted"));
    transaction.onerror = () => finish(reject, transaction.error || new Error("Offline audio transaction failed"));

    try {
      execute(transaction.objectStore(STORE), (value) => { resultValue = value; }, (error) => finish(reject, error));
    } catch (error) {
      finish(reject, error);
    }
  }));
}

export function saveOfflineAudio(record) {
  if (!record || typeof record !== "object" || !record.id) {
    return Promise.reject(new TypeError("Offline audio record must include an id"));
  }
  return runOfflineAudioTransaction("readwrite", (store, setResult, fail) => {
    const request = store.put(record);
    request.onsuccess = () => setResult(request.result);
    request.onerror = () => fail(request.error || new Error("Failed to save offline audio"));
  });
}

export function getOfflineAudio(id) {
  if (!id) return Promise.reject(new TypeError("Offline audio id is required"));
  return runOfflineAudioTransaction("readonly", (store, setResult, fail) => {
    const request = store.get(id);
    request.onsuccess = () => setResult(request.result);
    request.onerror = () => fail(request.error || new Error("Failed to read offline audio"));
  });
}

export function listOfflineAudio() {
  return runOfflineAudioTransaction("readonly", (store, setResult, fail) => {
    const request = store.getAll();
    request.onsuccess = () => setResult(request.result || []);
    request.onerror = () => fail(request.error || new Error("Failed to list offline audio"));
  });
}

export function listOfflineAudioMeta() {
  return runOfflineAudioTransaction("readonly", (store, setResult, fail) => {
    if (typeof store.openCursor === "function") {
      const items = [];
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          setResult(items);
          return;
        }
        const { audioBlob, ...meta } = cursor.value || {};
        items.push(meta);
        cursor.continue();
      };
      request.onerror = () => fail(request.error || new Error("Failed to list offline audio metadata"));
      return;
    }
    const request = store.getAll();
    request.onsuccess = () => {
      setResult((request.result || []).map(({ audioBlob, ...meta }) => meta));
    };
    request.onerror = () => fail(request.error || new Error("Failed to list offline audio metadata"));
  });
}

export function deleteOfflineAudio(id) {
  if (!id) return Promise.reject(new TypeError("Offline audio id is required"));
  return runOfflineAudioTransaction("readwrite", (store, setResult, fail) => {
    const request = store.delete(id);
    request.onsuccess = () => setResult(request.result);
    request.onerror = () => fail(request.error || new Error("Failed to delete offline audio"));
  });
}
