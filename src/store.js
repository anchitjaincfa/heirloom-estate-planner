const DB_NAME = 'heirloom-estate-planner';
const DB_VERSION = 1;
const TABLES = ['estates', 'rooms', 'items', 'photos', 'people', 'claims', 'events', 'settings'];
let opening;

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error('Database transaction aborted'));
    transaction.onerror = () => reject(transaction.error || new Error('Database transaction failed'));
  });
}

function requireId(value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${name} is required`);
  return value;
}

function requireObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('A record object is required');
  return value;
}

export function newId() {
  return crypto.randomUUID();
}

export function init() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const name of TABLES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: name === 'settings' ? 'key' : 'id' });
        }
        const indexes = {
          rooms: ['estateId'],
          items: ['estateId', 'roomId'],
          photos: ['itemId'],
          people: ['estateId'],
          claims: ['itemId', 'personId'],
          events: ['estateId', 'itemId', 'personId']
        };
        for (const [name, fields] of Object.entries(indexes)) {
          const store = request.transaction.objectStore(name);
          for (const field of fields) if (!store.indexNames.contains(field)) store.createIndex(field, field, { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); opening = undefined; };
        db.onclose = () => { opening = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Close other tabs to upgrade the local database'));
    }).catch(error => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

async function list(name, index, value) {
  const db = await init();
  const tx = db.transaction(name, 'readonly');
  const done = transactionDone(tx);
  const request = index ? tx.objectStore(name).index(index).getAll(value) : tx.objectStore(name).getAll();
  const records = await requestResult(request);
  await done;
  return records;
}

async function save(name, partial, required = []) {
  requireObject(partial);
  const db = await init();
  const tx = db.transaction(TABLES.filter(table => table !== 'settings'), 'readwrite');
  const done = transactionDone(tx);
  try {
    const store = tx.objectStore(name);
    const id = partial.id || newId();
    const previous = await requestResult(store.get(id));
    const record = { ...previous, ...partial, id, createdAt: previous?.createdAt || partial.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    for (const key of required) requireId(record[key], key);
    const get = (table, key) => requestResult(tx.objectStore(table).get(key));
    if (record.estateId && name !== 'estates' && !(await get('estates', record.estateId))) throw new Error('Estate not found');
    if (name === 'items' && record.roomId) {
      const room = await get('rooms', record.roomId);
      if (!room || room.estateId !== record.estateId) throw new Error('Room does not belong to this estate');
    }
    if (name === 'photos' || name === 'claims') {
      const item = await get('items', record.itemId);
      if (!item) throw new Error('Item not found');
      if (name === 'claims' && record.personId) {
        const person = await get('people', record.personId);
        if (!person || person.estateId !== item.estateId) throw new Error('Claimant does not belong to this estate');
      }
    }
    if (name === 'events') {
      if (record.itemId) {
        const item = await get('items', record.itemId);
        if (!item || item.estateId !== record.estateId) throw new Error('Event item does not belong to this estate');
      }
      if (record.personId) {
        const person = await get('people', record.personId);
        if (!person || person.estateId !== record.estateId) throw new Error('Event person does not belong to this estate');
      }
    }
    await requestResult(store.put(record));
    await done;
    return record;
  } catch (error) {
    try { tx.abort(); } catch {}
    await done.catch(() => {});
    throw error;
  }
}

async function remove(name, id) {
  requireId(id, 'id');
  const db = await init();
  const tx = db.transaction(name, 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore(name).delete(id);
  await done;
}

async function deleteByIndex(store, index, value, onRecord) {
  const records = await requestResult(store.index(index).getAll(value));
  for (const record of records) {
    if (onRecord) await onRecord(record);
    store.delete(record.id);
  }
}

function linkedDelete(id, kind) {
  return init().then(async db => {
    const tx = db.transaction(TABLES.filter(name => name !== 'settings'), 'readwrite');
    const done = transactionDone(tx);
    try {
      const stores = Object.fromEntries(TABLES.filter(name => name !== 'settings').map(name => [name, tx.objectStore(name)]));
      const removeItem = async itemId => {
        await deleteByIndex(stores.photos, 'itemId', itemId);
        await deleteByIndex(stores.claims, 'itemId', itemId);
        const linkedEvents = await requestResult(stores.events.index('itemId').getAll(itemId));
        for (const event of linkedEvents) stores.events.put({ ...event, itemId: null, updatedAt: new Date().toISOString() });
        stores.items.delete(itemId);
      };
      if (kind === 'estate') {
        await deleteByIndex(stores.items, 'estateId', id, item => removeItem(item.id));
        await deleteByIndex(stores.rooms, 'estateId', id);
        await deleteByIndex(stores.people, 'estateId', id);
        await deleteByIndex(stores.events, 'estateId', id);
        stores.estates.delete(id);
      } else if (kind === 'room') {
        const items = await requestResult(stores.items.index('roomId').getAll(id));
        for (const item of items) stores.items.put({ ...item, roomId: null, updatedAt: new Date().toISOString() });
        stores.rooms.delete(id);
      } else {
        await removeItem(id);
      }
      await done;
    } catch (error) {
      tx.abort();
      await done.catch(() => {});
      throw error;
    }
  });
}

export const listEstates = () => list('estates');
export const saveEstate = partial => save('estates', partial);
export const deleteEstate = id => linkedDelete(requireId(id, 'id'), 'estate');
export const listRooms = estateId => list('rooms', 'estateId', requireId(estateId, 'estateId'));
export const saveRoom = partial => save('rooms', partial, ['estateId']);
export const deleteRoom = id => linkedDelete(requireId(id, 'id'), 'room');
export const listItems = estateId => list('items', 'estateId', requireId(estateId, 'estateId'));
export const saveItem = partial => save('items', partial, ['estateId']);
export const deleteItem = id => linkedDelete(requireId(id, 'id'), 'item');
export const listPhotos = itemId => list('photos', 'itemId', requireId(itemId, 'itemId'));
export async function savePhoto(partial) {
  requireObject(partial);
  if (!(partial.blob instanceof Blob)) throw new TypeError('Photo blob must be a Blob');
  if (!/^image\/(jpeg|png|webp|gif|heic|heif|bmp|avif)$/i.test(partial.blob.type)) throw new TypeError('Unsupported image type');
  return save('photos', partial, ['itemId']);
}
export const deletePhoto = id => remove('photos', id);
export const listPeople = estateId => list('people', 'estateId', requireId(estateId, 'estateId'));
export const savePerson = partial => save('people', partial, ['estateId']);
export const listClaims = itemId => list('claims', 'itemId', requireId(itemId, 'itemId'));
export const saveClaim = partial => save('claims', partial, ['itemId']);
export async function deletePerson(id) {
  requireId(id, 'id');
  const db = await init();
  const tx = db.transaction(['people', 'claims', 'events'], 'readwrite');
  const done = transactionDone(tx);
  try {
    for (const table of ['claims', 'events']) {
      const store = tx.objectStore(table);
      const linked = await requestResult(store.index('personId').getAll(id));
      for (const record of linked) store.put({ ...record, personId: null, updatedAt: new Date().toISOString() });
    }
    tx.objectStore('people').delete(id);
    await done;
  } catch (error) {
    try { tx.abort(); } catch {}
    await done.catch(() => {});
    throw error;
  }
}
export const deleteClaim = id => remove('claims', id);
export const deleteEvent = id => remove('events', id);
export const listEvents = estateId => list('events', 'estateId', requireId(estateId, 'estateId'));
export const saveEvent = partial => save('events', partial, ['estateId']);
export async function getSetting(key) {
  const db = await init();
  const tx = db.transaction('settings', 'readonly');
  const done = transactionDone(tx);
  const result = await requestResult(tx.objectStore('settings').get(requireId(key, 'key')));
  await done;
  return result?.value;
}
export async function setSetting(key, value) {
  const db = await init();
  const tx = db.transaction('settings', 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore('settings').put({ key: requireId(key, 'key'), value });
  await done;
  return value;
}
