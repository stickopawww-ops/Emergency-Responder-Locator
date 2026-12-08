
(function () {
  const DB_NAME = "EmergencyResponderDB";
  const DB_VERSION = 3;

  const RESPONDER_STORE = "responderCache";
  const OUTAGE_STORE = "outageReportCache";

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;

        if (!database.objectStoreNames.contains(RESPONDER_STORE)) {
          database.createObjectStore(RESPONDER_STORE, {
            keyPath: "category"
          });
        }

        if (!database.objectStoreNames.contains(OUTAGE_STORE)) {
          database.createObjectStore(OUTAGE_STORE, {
            keyPath: "clientId"
          });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveResponders(category, responders) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(
        RESPONDER_STORE,
        "readwrite"
      );

      transaction.objectStore(RESPONDER_STORE).put({
        category,
        responders,
        savedAt: new Date().toISOString()
      });

      transaction.oncomplete = () => {
        database.close();
        resolve(true);
      };

      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };

      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    });
  }

  async function getResponders(category) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(
        RESPONDER_STORE,
        "readonly"
      );

      const request = transaction
        .objectStore(RESPONDER_STORE)
        .get(category);

      request.onsuccess = () => {
        const result = request.result || null;
        database.close();
        resolve(result);
      };

      request.onerror = () => {
        database.close();
        reject(request.error);
      };
    });
  }

  async function saveOutageReports(clientId, reports) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(
        OUTAGE_STORE,
        "readwrite"
      );

      transaction.objectStore(OUTAGE_STORE).put({
        clientId,
        reports,
        savedAt: new Date().toISOString()
      });

      transaction.oncomplete = () => {
        database.close();
        resolve(true);
      };

      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };

      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    });
  }

  async function getOutageReports(clientId) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
      const transaction = database.transaction(
        OUTAGE_STORE,
        "readonly"
      );

      const request = transaction
        .objectStore(OUTAGE_STORE)
        .get(clientId);

      request.onsuccess = () => {
        const result = request.result || null;
        database.close();
        resolve(result);
      };

      request.onerror = () => {
        database.close();
        reject(request.error);
      };
    });
  }

  window.OfflineStorage = {
    saveResponders,
    getResponders,
    saveOutageReports,
    getOutageReports
  };
})();
