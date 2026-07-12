// Capa de datos IndexedDB. Todo vive en un único registro por piscina
// (incluidas fotos como Blob, historial y averías) para que abrir/editar
// una ficha sea una sola transacción, rápida y sin joins.

const DB_NAME = 'piscinas-db';
const DB_VERSION = 1;
const STORE = 'piscinas';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('nombre', 'nombre', { unique: false });
        store.createIndex('orden', 'orden', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2));
}

function todayISO() {
  return new Date().toISOString();
}

// Estructura por defecto de una ficha nueva.
function defaultPiscina(overrides = {}) {
  const now = todayISO();
  return {
    id: uid(),
    nombre: '',
    direccion: '',
    tipoCliente: 'particular', // 'particular' | 'comunidad'
    volumen: '',
    medidas: '',
    profundidad: '',
    tipoPiscina: '', // 'skimmer' | 'desbordante'
    tipoFiltro: '',
    observacionesGenerales: '',
    orden: Date.now(),
    estado: 'normal', // facil | normal | guerra | problematica

    organizacion: {
      diasMantenimiento: [], // ['L','M','X','J','V','S','D']
      horarioRecomendado: '',
      horaLimite: '',
      avisarAntes: false,
      metodoAcceso: '', // 'llamar' | 'whatsapp' | 'directo'
      tenemosLlaves: false,
      tenemosMando: false,
      hayAlarma: false,
      codigoAlarma: '',
      codigoPortal: '',
      dondeAparcar: '',
      otrasNotasAcceso: '',
      telefono: ''
    },

    cliente: {
      notas: ''
    },

    mantenimiento: {
      aspirarSkimmer: false,
      aspirarLimpiafondos: false,
      necesitaRosca: false,
      robot: false,
      cepillarParedes: false,
      cepillarLineaAgua: false,
      cloro: 'estable', // baja | estable | sube
      ph: 'estable',
      observaciones: ''
    },

    entorno: {
      muchosArboles: false,
      muchoSol: false,
      muchaSombra: false,
      vientoConTierra: false,
      muchosInsectos: false,
      muchoUso: false,
      pocoUso: false
    },

    instalacion: {
      tipoBomba: '',
      tipoFiltro: '',
      prefiltro: '',
      dosificador: '',
      electrolisis: false,
      reguladorPh: false,
      reguladorCloro: false,
      notas: ''
    },

    averias: [], // { id, texto, fecha, solucionado, fechaSolucionado }
    historial: [], // { id, fecha, texto }
    fotos: [], // { id, categoria, blob, fecha }

    valoracion: {
      dificultad: 0,
      suciedad: 0,
      consumoCloro: 0,
      consumoPh: 0,
      tiempoHabitual: '' // '15' | '20' | '30' | '40' | '40+'
    },

    trucos: '',

    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

async function getAllPiscinas() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getPiscina(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePiscina(piscina) {
  piscina.updatedAt = todayISO();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(piscina);
    tx.oncomplete = () => resolve(piscina);
    tx.onerror = () => reject(tx.error);
  });
}

async function createPiscina(overrides = {}) {
  const p = defaultPiscina(overrides);
  await savePiscina(p);
  return p;
}

async function deletePiscina(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---- Copia de seguridad (exportar / importar) ----
// Las fotos se guardan como Blob en IndexedDB, pero un JSON no puede contener
// Blobs, así que se convierten a dataURL (texto) de ida y vuelta.

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

async function exportAll() {
  const piscinas = await getAllPiscinas();
  const piscinasSerializables = await Promise.all(piscinas.map(async (p) => {
    const fotos = await Promise.all((p.fotos || []).map(async (f) => ({
      id: f.id,
      categoria: f.categoria,
      fecha: f.fecha,
      dataUrl: f.blob ? await blobToDataUrl(f.blob) : null
    })));
    return { ...p, fotos };
  }));
  return {
    app: 'mis-piscinas',
    version: 1,
    exportedAt: todayISO(),
    piscinas: piscinasSerializables
  };
}

async function importAll(data) {
  if (!data || !Array.isArray(data.piscinas)) {
    throw new Error('El archivo no tiene el formato esperado');
  }
  let count = 0;
  for (const p of data.piscinas) {
    const fotos = await Promise.all((p.fotos || []).map(async (f) => ({
      id: f.id,
      categoria: f.categoria,
      fecha: f.fecha,
      blob: f.dataUrl ? await dataUrlToBlob(f.dataUrl) : null
    })));
    await savePiscina({ ...p, fotos });
    count++;
  }
  return count;
}

window.DB = {
  getAllPiscinas,
  getPiscina,
  savePiscina,
  createPiscina,
  deletePiscina,
  defaultPiscina,
  uid,
  todayISO,
  exportAll,
  importAll
};
