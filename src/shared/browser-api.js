// Cross-browser WebExtension API wrapper (Chrome MV3 & Firefox MV3)
export const extApi = typeof globalThis.browser !== 'undefined'
  ? globalThis.browser
  : globalThis.chrome;

export function storageGet(keys) {
  return new Promise((resolve, reject) => {
    try {
      const result = extApi.storage.local.get(keys, (items) => {
        if (extApi.runtime?.lastError) {
          reject(new Error(extApi.runtime.lastError.message));
          return;
        }
        resolve(items);
      });
      if (result && typeof result.then === 'function') {
        result.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export function storageSet(items) {
  return new Promise((resolve, reject) => {
    try {
      const result = extApi.storage.local.set(items, () => {
        if (extApi.runtime?.lastError) {
          reject(new Error(extApi.runtime.lastError.message));
          return;
        }
        resolve();
      });
      if (result && typeof result.then === 'function') {
        result.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export function sendMessage(message) {
  return new Promise((resolve, reject) => {
    try {
      const result = extApi.runtime.sendMessage(message, (response) => {
        if (extApi.runtime?.lastError) {
          reject(new Error(extApi.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
      if (result && typeof result.then === 'function') {
        result.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}
