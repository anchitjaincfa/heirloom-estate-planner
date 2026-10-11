import {
  listEstates, listRooms, listItems, listPhotos, listPeople, listClaims, listEvents,
  saveEstate, saveRoom, saveItem, savePhoto, savePerson, saveClaim, saveEvent, deleteEstate, newId
} from './store.js';

const FORMAT = 'heirloom-estate-backup';
const VERSION = 1;

function fileName(value, extension) {
  const safe = String(value || 'estate').normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9_-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 64) || 'estate';
  return `${safe}.${extension}`;
}

function fileOf(content, name, type) {
  return new File([content], name, { type });
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function csvCell(value) {
  let text = value == null ? '' : Array.isArray(value) ? value.join('; ') : String(value);
  if (typeof value !== 'number' && /^[\s]*[=+\-@\t\r]/.test(text)) text = '\'' + text;
  return `"${text.replace(/"/g, '""')}"`;
}

async function collect(estateId) {
  const estate = (await listEstates()).find(record => record.id === estateId);
  if (!estate) throw new Error('Estate not found');
  const [rooms, items, people, events] = await Promise.all([
    listRooms(estateId), listItems(estateId), listPeople(estateId), listEvents(estateId)
  ]);
  const [photoGroups, claimGroups] = await Promise.all([
    Promise.all(items.map(item => listPhotos(item.id))),
    Promise.all(items.map(item => listClaims(item.id)))
  ]);
  return { estate, rooms, items, people, events, photos: photoGroups.flat(), claims: claimGroups.flat() };
}

function blobDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function exportBackup(estateId) {
  const data = await collect(estateId);
  const photos = await Promise.all(data.photos.map(async ({ blob, ...metadata }) => ({
    ...metadata,
    dataUrl: await blobDataURL(blob)
  })));
  const backup = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), ...data, photos };
  validate(backup);
  return fileOf(JSON.stringify(backup), fileName(data.estate.name || data.estate.title, 'heirloom.json'), 'application/json');
}

function recordArray(value, name) {
  if (!Array.isArray(value)) throw new Error(`Invalid backup: ${name} must be an array`);
  const ids = new Set();
  for (const record of value) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || typeof record.id !== 'string' || !record.id || ids.has(record.id)) {
      throw new Error(`Invalid backup: duplicate or missing ${name} ID`);
    }
    ids.add(record.id);
  }
  return ids;
}

function validate(backup) {
  if (!backup || backup.format !== FORMAT || backup.version !== VERSION) throw new Error('Unsupported backup format or version');
  if (!backup.estate || typeof backup.estate.id !== 'string' || !backup.estate.id) throw new Error('Invalid backup estate');
  const ids = Object.fromEntries(['rooms', 'items', 'photos', 'people', 'claims', 'events'].map(name => [name, recordArray(backup[name], name)]));
  const estateId = backup.estate.id;
  for (const room of backup.rooms) if (room.estateId !== estateId) throw new Error('Invalid room estate link');
  for (const item of backup.items) {
    if (item.estateId !== estateId || (item.roomId && !ids.rooms.has(item.roomId))) throw new Error('Invalid item link');
  }
  for (const person of backup.people) if (person.estateId !== estateId) throw new Error('Invalid person estate link');
  for (const event of backup.events) {
    if (event.estateId !== estateId || (event.itemId && !ids.items.has(event.itemId)) || (event.personId && !ids.people.has(event.personId))) throw new Error('Invalid event link');
  }
  for (const claim of backup.claims) if (!ids.items.has(claim.itemId) || (claim.personId && !ids.people.has(claim.personId))) throw new Error('Invalid claim link');
  for (const photo of backup.photos) {
    if (!ids.items.has(photo.itemId) || typeof photo.dataUrl !== 'string' || !/^data:image\/(jpeg|png|webp|gif|heic|avif);base64,[a-z0-9+/=]*$/i.test(photo.dataUrl)) {
      throw new Error('Invalid photo link or data');
    }
  }
}

export async function importBackup(file) {
  if (!file || typeof file.text !== 'function') throw new TypeError('Select a backup file');
  let backup;
  try { backup = JSON.parse(await file.text()); }
  catch { throw new Error('Backup is not valid JSON'); }
  validate(backup);

  // Every imported ID changes, so importing the same backup twice cannot overwrite local records.
  const map = { estate: newId() };
  for (const kind of ['rooms', 'items', 'photos', 'people', 'claims', 'events']) {
    map[kind] = new Map(backup[kind].map(record => [record.id, newId()]));
  }
  const remap = (kind, id) => id ? map[kind].get(id) : id;
  let estate;
  try {
    estate = await saveEstate({ ...backup.estate, id: map.estate });
  for (const room of backup.rooms) await saveRoom({ ...room, id: remap('rooms', room.id), estateId: map.estate });
  for (const person of backup.people) await savePerson({ ...person, id: remap('people', person.id), estateId: map.estate });
  for (const item of backup.items) await saveItem({
    ...item, id: remap('items', item.id), estateId: map.estate, roomId: remap('rooms', item.roomId)
  });
  for (const claim of backup.claims) await saveClaim({
    ...claim, id: remap('claims', claim.id), itemId: remap('items', claim.itemId), personId: remap('people', claim.personId)
  });
  for (const event of backup.events) await saveEvent({
    ...event, id: remap('events', event.id), estateId: map.estate, itemId: remap('items', event.itemId),
    personId: remap('people', event.personId)
  });
  for (const { dataUrl, ...photo } of backup.photos) {
    const [header, encoded] = dataUrl.split(',');
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    const blob = new Blob([bytes], { type: header.slice(5, -7) });
    await savePhoto({ ...photo, id: remap('photos', photo.id), itemId: remap('items', photo.itemId), blob });
  }
    return estate;
  } catch (error) {
    if (estate) await deleteEstate(map.estate).catch(() => {});
    throw error;
  }
}

export async function exportCSV(estateId) {
  const { estate, rooms, items, people, claims, photos } = await collect(estateId);
  const roomNames = new Map(rooms.map(room => [room.id, room.name || room.title || '']));
  const personNames = new Map(people.map(person => [person.id, person.name || '']));
  const headers = ['ID', 'Room', 'Name', 'Description', 'Category', 'Condition', 'Estimated value', 'Currency', 'Disposition', 'Claimants', 'Photo count', 'Created at', 'Updated at'];
  const rows = items.map(item => [
    item.id, roomNames.get(item.roomId) || '', item.name || item.title || '', item.description || '',
    item.category || '', item.condition || '', item.estimatedValue ?? item.value ?? '',
    item.currency || '', item.disposition || '', claims.filter(claim => claim.itemId === item.id)
      .map(claim => personNames.get(claim.personId) || claim.personName || '').filter(Boolean).join('; '),
    photos.filter(photo => photo.itemId === item.id).length, item.createdAt || '', item.updatedAt || ''
  ]);
  const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  return fileOf(csv, fileName(estate.name || estate.title, 'csv'), 'text/csv;charset=utf-8');
}

export async function exportPrintable(estateId) {
  const { estate, rooms, items, people, claims, photos } = await collect(estateId);
  const roomNames = new Map(rooms.map(room => [room.id, room.name || room.title || '']));
  const personNames = new Map(people.map(person => [person.id, person.name || '']));
  const rows = items.map(item => `<tr><td>${escapeHTML(roomNames.get(item.roomId) || '')}</td><td>${escapeHTML(item.name || item.title || '')}</td><td>${escapeHTML(item.description || '')}</td><td>${escapeHTML(item.category || '')}</td><td>${escapeHTML(item.condition || '')}</td><td>${escapeHTML(item.estimatedValue ?? item.value ?? '')}</td><td>${escapeHTML(item.currency || '')}</td><td>${escapeHTML(claims.filter(claim => claim.itemId === item.id).map(claim => personNames.get(claim.personId) || claim.personName || '').filter(Boolean).join('; '))}</td><td>${photos.filter(photo => photo.itemId === item.id).length}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escapeHTML(estate.name || estate.title || 'Estate inventory')}</title><style>body{font:14px/1.5 system-ui,sans-serif;margin:2rem;color:#222}h1{font-size:1.7rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:.45rem;text-align:left;vertical-align:top}thead{background:#eee}@media print{body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}}</style><h1>${escapeHTML(estate.name || estate.title || 'Estate inventory')}</h1><p>Exported ${escapeHTML(new Date().toLocaleString())} · ${items.length} items</p><table><thead><tr><th>Room</th><th>Item</th><th>Description</th><th>Category</th><th>Condition</th><th>Estimated value</th><th>Currency</th><th>Claimants</th><th>Photos</th></tr></thead><tbody>${rows}</tbody></table></html>`;
  return fileOf(html, fileName(estate.name || estate.title, 'html'), 'text/html;charset=utf-8');
}
