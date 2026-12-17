/**
 * IndexedDB Cache Manager for Mumbai University Result Explorer.
 * Stores parsed PDF datasets locally in the browser so massive Gazette PDFs
 * (thousands of pages) only need to be parsed once per upload.
 */
const MUResultDB = (() => {
    const DB_NAME = 'mu_result_explorer_db';
    const DB_VERSION = 1;
    const STORE_NAME = 'datasets';
    const ACTIVE_KEY = 'mu_active_dataset_id';

    function openDB() {
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) {
                reject(new Error('IndexedDB is not supported in this browser.'));
                return;
            }
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
                    store.createIndex('uploadedAt', 'uploadedAt', { unique: false });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
        });
    }

    async function saveDataset(dataset) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            const store = tx.objectStore(STORE_NAME);
            store.put(dataset);
            tx.oncomplete = () => {
                setActiveId(dataset.id);
                db.close();
                resolve(dataset.id);
            };
            tx.onerror = () => {
                db.close();
                reject(tx.error || new Error('Failed to save dataset to cache.'));
            };
            tx.onabort = () => {
                db.close();
                reject(tx.error || new Error('Cache transaction aborted (storage quota may be full).'));
            };
        });
    }

    async function getDataset(id) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const req = store.get(id);
            req.onsuccess = () => {
                db.close();
                resolve(req.result || null);
            };
            req.onerror = () => {
                db.close();
                reject(req.error);
            };
        });
    }

    async function listDatasets() {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const store = tx.objectStore(STORE_NAME);
            const list = [];
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor) {
                    const val = cursor.value;
                    // Return lightweight metadata without duplicating huge student arrays in listings
                    list.push({
                        id: val.id,
                        fileName: val.fileName,
                        fileSize: val.fileSize,
                        pageCount: val.pageCount,
                        uploadedAt: val.uploadedAt,
                        examTitle: val.examTitle,
                        semester: val.semester,
                        branch: val.branch,
                        examSession: val.examSession,
                        resultDate: val.resultDate,
                        studentCount: val.students ? val.students.length : 0,
                        collegeCount: val.colleges ? val.colleges.length : 0,
                        subjectCount: val.subjects ? val.subjects.length : 0,
                        passCount: val.stats ? val.stats.passCount : 0
                    });
                    cursor.continue();
                } else {
                    db.close();
                    list.sort((a, b) => b.uploadedAt - a.uploadedAt);
                    resolve(list);
                }
            };
            cursorReq.onerror = () => {
                db.close();
                reject(cursorReq.error);
            };
        });
    }

    async function deleteDataset(id) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).delete(id);
            tx.oncomplete = () => {
                if (getActiveId() === id) {
                    localStorage.removeItem(ACTIVE_KEY);
                }
                db.close();
                resolve();
            };
            tx.onerror = () => {
                db.close();
                reject(tx.error);
            };
        });
    }

    async function clearAll() {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).clear();
            tx.oncomplete = () => {
                localStorage.removeItem(ACTIVE_KEY);
                db.close();
                resolve();
            };
            tx.onerror = () => {
                db.close();
                reject(tx.error);
            };
        });
    }

    function getActiveId() {
        try {
            return localStorage.getItem(ACTIVE_KEY);
        } catch {
            return null;
        }
    }

    function setActiveId(id) {
        try {
            localStorage.setItem(ACTIVE_KEY, id);
        } catch {
            // Ignore localStorage restrictions
        }
    }

    return {
        saveDataset,
        getDataset,
        listDatasets,
        deleteDataset,
        clearAll,
        getActiveId,
        setActiveId
    };
})();
