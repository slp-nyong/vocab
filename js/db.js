// 어휘 놀이터 · IndexedDB 저장소
// 어휘(words) · 그림(assets) · 배경(backgrounds) · 설정(meta) 네 저장소를 관리한다.
// 모든 데이터는 브라우저(기기) 안에만 저장되며 외부 서버로 보내지 않는다.

import { DB_NAME, DB_VERSION, SCHEMA_VERSION, UNCATEGORIZED } from './config.js';
import { buildSeed, SEED_VERSION } from './seed.js?v=14';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (!db.objectStoreNames.contains('words')) {
        const words = db.createObjectStore('words', { keyPath: 'id' });
        words.createIndex('word', 'word', { unique: false });
        words.createIndex('pos', 'pos', { unique: false });
        words.createIndex('category', 'category', { unique: false });
      }
      if (!db.objectStoreNames.contains('assets')) {
        const assets = db.createObjectStore('assets', { keyPath: 'id' });
        assets.createIndex('wordId', 'wordId', { unique: false });
      }
      if (!db.objectStoreNames.contains('backgrounds')) {
        db.createObjectStore('backgrounds', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('다른 탭에서 어휘 놀이터를 쓰고 있어 저장소를 열 수 없습니다.'));
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAll(storeName) {
  const db = await openDB();
  return wrap(db.transaction(storeName, 'readonly').objectStore(storeName).getAll());
}

async function putOne(storeName, value) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).put(value);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function putMany(records) {
  const db = await openDB();
  const names = Object.keys(records);
  const tx = db.transaction(names, 'readwrite');
  for (const name of names) {
    const store = tx.objectStore(name);
    for (const rec of records[name]) store.put(rec);
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function clearStores(names) {
  const db = await openDB();
  const tx = db.transaction(names, 'readwrite');
  for (const name of names) tx.objectStore(name).clear();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

// 여러 저장소를 한 트랜잭션으로 통째로 바꿔 쓴다 (시드 갱신용)
async function replaceStores(records) {
  const db = await openDB();
  const names = Object.keys(records);
  const tx = db.transaction(names, 'readwrite');
  for (const name of names) {
    const store = tx.objectStore(name);
    store.clear();
    for (const rec of records[name]) store.put(rec);
  }
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function deleteOne(storeName, key) {
  const db = await openDB();
  const tx = db.transaction(storeName, 'readwrite');
  tx.objectStore(storeName).delete(key);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/* ------------------------------------------------------------------ */
/* 초기화 · 시드                                                       */
/* ------------------------------------------------------------------ */

export async function initDB() {
  await openDB();
  const seeded = await getMeta('seedVersion');
  const wordCount = (await getAll('words')).length;
  if (!seeded || wordCount === 0) {
    await seedDatabase();
  } else if (Number(seeded) < SEED_VERSION) {
    await upgradeSeed();
  }
  const categories = await getMeta('categories');
  if (!categories) {
    const seed = buildSeed();
    await setMeta('categories', seed.categories);
  }
  await setMeta('schemaVersion', SCHEMA_VERSION);
  await refreshStore();
}

// 기기에 있던 옛 시드(임시 SVG 그림·옛 배경)를 새 시드 그림으로 바꾼다.
// 사용자가 직접 등록한 어휘·그림·배경과, 시드 어휘에 올린 업로드 그림은 그대로 둔다.
export async function upgradeSeed() {
  const seed = buildSeed();
  const [existingWords, existingAssets, existingBackgrounds] = await Promise.all([
    getAll('words'),
    getAll('assets'),
    getAll('backgrounds'),
  ]);
  const sourceOf = new Map(existingAssets.map((a) => [a.id, a.source]));
  const oldById = new Map(existingWords.map((w) => [w.id, w]));
  const seedWordIds = new Set(seed.words.map((w) => w.id));

  const mergedSeedWords = seed.words.map((next) => {
    const old = oldById.get(next.id);
    if (!old) return next;
    const images = {
      default: next.images.default,
      extra: old.images?.extra || [],
      states: { ...next.images.states },
    };
    // 사용자가 올린 기본 그림은 유지 (시드 그림만 새것으로 교체)
    if (old.images?.default && sourceOf.get(old.images.default) === 'upload') {
      images.default = old.images.default;
    }
    // 사용자가 올린 상태 그림도 유지
    for (const [state, assetId] of Object.entries(old.images?.states || {})) {
      if (sourceOf.get(assetId) === 'upload') images.states[state] = assetId;
    }
    return { ...old, word: next.word, images, seeded: true };
  });

  const userWords = existingWords.filter((w) => !seedWordIds.has(w.id));
  const userAssets = existingAssets.filter((a) => a.source !== 'seed');
  const seedBgIds = new Set(seed.backgrounds.map((b) => b.id));
  const userBackgrounds = existingBackgrounds.filter((b) => !seedBgIds.has(b.id));

  await replaceStores({
    words: [...mergedSeedWords, ...userWords],
    assets: [...seed.assets, ...userAssets],
    backgrounds: [...seed.backgrounds, ...userBackgrounds],
  });
  await setMeta('seedVersion', SEED_VERSION);
  await refreshStore();
  return { from: 'older', words: mergedSeedWords.length, assets: seed.assets.length };
}

export async function seedDatabase() {
  const seed = buildSeed();
  await clearStores(['words', 'assets', 'backgrounds']);
  await putMany({ words: seed.words, assets: seed.assets, backgrounds: seed.backgrounds });
  await setMeta('categories', seed.categories);
  await setMeta('seedVersion', seed.seedVersion);
  await setMeta('seededAt', seed.seededAt);
}

export async function resetToSeed() {
  await seedDatabase();
  await refreshStore();
}

/* ------------------------------------------------------------------ */
/* 메타                                                                */
/* ------------------------------------------------------------------ */

export async function getMeta(key) {
  const db = await openDB();
  const rec = await wrap(db.transaction('meta', 'readonly').objectStore('meta').get(key));
  return rec ? rec.value : undefined;
}

export async function setMeta(key, value) {
  return putOne('meta', { key, value });
}

/* ------------------------------------------------------------------ */
/* 인메모리 캐시 (화면 렌더링용)                                        */
/* ------------------------------------------------------------------ */

export const store = {
  words: [],
  assets: new Map(),
  backgrounds: [],
  categories: {},
  ready: false,
};

export async function refreshStore() {
  const [words, assets, backgrounds, categories] = await Promise.all([
    getAll('words'),
    getAll('assets'),
    getAll('backgrounds'),
    getMeta('categories'),
  ]);
  store.words = words.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.word.localeCompare(b.word, 'ko'));
  store.assets = new Map(assets.map((a) => [a.id, a]));
  store.backgrounds = backgrounds.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  store.categories = categories || {};
  store.ready = true;
  return store;
}

/* ------------------------------------------------------------------ */
/* 어휘                                                                */
/* ------------------------------------------------------------------ */

export async function saveWord(word) {
  const record = { ...word, updatedAt: Date.now() };
  await putOne('words', record);
  await refreshStore();
  return record;
}

export async function deleteWordCascade(wordId) {
  const db = await openDB();
  const tx = db.transaction(['words', 'assets'], 'readwrite');
  tx.objectStore('words').delete(wordId);
  const index = tx.objectStore('assets').index('wordId');
  const keys = await new Promise((resolve, reject) => {
    const req = index.getAllKeys(wordId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  for (const key of keys) tx.objectStore('assets').delete(key);
  await new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
  await refreshStore();
  return keys.length;
}

export function findWordByName(name, exceptId = null) {
  const target = String(name || '').replace(/\s+/g, '');
  return store.words.filter((w) => w.id !== exceptId && w.word.replace(/\s+/g, '') === target);
}

/* ------------------------------------------------------------------ */
/* 그림 자산                                                           */
/* ------------------------------------------------------------------ */

export async function addAsset(asset) {
  const record = { ...asset, createdAt: asset.createdAt || Date.now() };
  await putOne('assets', record);
  store.assets.set(record.id, record);
  return record;
}

export async function removeAsset(assetId) {
  await deleteOne('assets', assetId);
  store.assets.delete(assetId);
}

export function assetsOfWord(word) {
  const ids = new Set();
  if (word.images?.default) ids.add(word.images.default);
  (word.images?.extra || []).forEach((id) => ids.add(id));
  Object.values(word.images?.states || {}).forEach((id) => ids.add(id));
  return Array.from(ids).map((id) => store.assets.get(id)).filter(Boolean);
}

export function assetUrl(assetId) {
  const asset = store.assets.get(assetId);
  return asset ? asset.dataUrl : null;
}

export function defaultImageUrl(word) {
  const asset = word?.images?.default ? store.assets.get(word.images.default) : null;
  return asset ? asset.dataUrl : null;
}

export function stateImageUrl(word, state) {
  const id = word?.images?.states?.[state];
  const asset = id ? store.assets.get(id) : null;
  return asset ? asset.dataUrl : null;
}

export function assetCount() {
  return store.assets.size;
}

/* ------------------------------------------------------------------ */
/* 배경                                                                */
/* ------------------------------------------------------------------ */

export async function saveBackground(background) {
  const record = { ...background, updatedAt: Date.now() };
  await putOne('backgrounds', record);
  await refreshStore();
  return record;
}

export async function deleteBackground(id) {
  await deleteOne('backgrounds', id);
  await refreshStore();
}

/* ------------------------------------------------------------------ */
/* 범주                                                                */
/* ------------------------------------------------------------------ */

export async function addCategory(pos, category) {
  const categories = { ...(store.categories || {}) };
  const list = new Set(categories[pos] || []);
  if (category && category !== UNCATEGORIZED) list.add(category);
  categories[pos] = Array.from(list);
  await setMeta('categories', categories);
  store.categories = categories;
  return categories;
}

export async function renameCategory(pos, from, to) {
  const categories = { ...(store.categories || {}) };
  categories[pos] = (categories[pos] || []).map((c) => (c === from ? to : c));
  await setMeta('categories', categories);
  const affected = store.words.filter((w) => w.pos === pos && w.category === from);
  for (const w of affected) await putOne('words', { ...w, category: to, updatedAt: Date.now() });
  await refreshStore();
}

export async function removeCategory(pos, category) {
  const categories = { ...(store.categories || {}) };
  categories[pos] = (categories[pos] || []).filter((c) => c !== category);
  await setMeta('categories', categories);
  store.categories = categories;
}

/* ------------------------------------------------------------------ */
/* 장면 꾸미기 저장 (meta)                                             */
/* ------------------------------------------------------------------ */
// 저장한 장면과 치료사 설정은 meta 저장소에 키 하나씩 넣는다.
// DB_VERSION(1) 스키마는 그대로 두고, 기존 기기에서도 meta 저장소가 이미 있으므로
// 새로 만들 필요 없이 바로 읽고 쓸 수 있다.

export const SAVED_SCENES_KEY = 'saved_scenes';
export const SCENE_SETTINGS_KEY = 'scene_settings';

function normalizeScene(scene) {
  if (!scene || typeof scene !== 'object') return null;
  return {
    id: String(scene.id || ''),
    name: String(scene.name || '').trim() || '이름 없는 장면',
    bgId: scene.bgId || null,
    objects: Array.isArray(scene.objects)
      ? scene.objects.filter((o) => o && o.wordId).map((o) => ({
        uid: o.uid || `o_${Math.random().toString(36).slice(2, 8)}`,
        wordId: o.wordId,
        state: o.state || '',
        x: Number.isFinite(o.x) ? o.x : 0.5,
        y: Number.isFinite(o.y) ? o.y : 0.5,
        size: Number.isFinite(o.size) ? o.size : 0.15,
        rot: Number(o.rot) || 0,
        flip: Boolean(o.flip),
        locked: Boolean(o.locked),
      }))
      : [],
    createdAt: Number(scene.createdAt) || Date.now(),
    updatedAt: Number(scene.updatedAt) || Date.now(),
  };
}

export async function loadSavedScenes() {
  const list = await getMeta(SAVED_SCENES_KEY);
  if (!Array.isArray(list)) return [];
  const scenes = list.map(normalizeScene).filter(Boolean);
  return scenes.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

// 같은 id가 있으면 내용을 바꾸고, 없으면 새로 넣는다.
export async function saveSavedScene(scene) {
  const record = normalizeScene({ ...scene, updatedAt: Date.now() });
  if (!record.id) record.id = `scene_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const list = await loadSavedScenes();
  const idx = list.findIndex((s) => s.id === record.id);
  if (idx >= 0) {
    record.createdAt = list[idx].createdAt || record.createdAt;
    list[idx] = record;
  } else {
    list.unshift(record);
  }
  await setMeta(SAVED_SCENES_KEY, list);
  return record;
}

export async function deleteSavedScene(id) {
  const list = await loadSavedScenes();
  const next = list.filter((s) => s.id !== id);
  await setMeta(SAVED_SCENES_KEY, next);
  return list.length - next.length;
}

export async function getSceneSettings() {
  const saved = await getMeta(SCENE_SETTINGS_KEY);
  return saved && typeof saved === 'object' ? saved : null;
}

export async function saveSceneSettings(value) {
  await setMeta(SCENE_SETTINGS_KEY, value && typeof value === 'object' ? value : {});
  return value;
}

/* ------------------------------------------------------------------ */
/* 통계                                                                */
/* ------------------------------------------------------------------ */

export function stats() {
  const words = store.words;
  const withImage = words.filter((w) => w.images?.default).length;
  const stateCount = words.reduce((sum, w) => sum + Object.keys(w.images?.states || {}).length, 0);
  const extraCount = words.reduce((sum, w) => sum + (w.images?.extra || []).length, 0);
  return {
    words: words.length,
    nouns: words.filter((w) => w.pos === '명사').length,
    verbs: words.filter((w) => w.pos === '동사').length,
    adjectives: words.filter((w) => w.pos === '형용사').length,
    concepts: words.filter((w) => w.pos === '개념어').length,
    abstracts: words.filter((w) => w.pos === '추상어').length,
    withImage,
    images: store.assets.size,
    states: stateCount,
    extras: extraCount,
    backgrounds: store.backgrounds.length,
    categories: Object.values(store.categories || {}).reduce((s, l) => s + l.length, 0),
  };
}

/* ------------------------------------------------------------------ */
/* 백업 · 복원                                                         */
/* ------------------------------------------------------------------ */

export async function exportPayload() {
  const [words, assets, backgrounds, categories] = await Promise.all([
    getAll('words'),
    getAll('assets'),
    getAll('backgrounds'),
    getMeta('categories'),
  ]);
  // 저장한 장면·장면 꾸미기 설정도 함께 담아 다른 기기에서 그대로 이어 쓴다.
  const scenes = await loadSavedScenes();
  const sceneSettings = await getSceneSettings();
  return {
    app: 'vocab-playground',
    brand: '소통의 즐거움 LAB',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    counts: {
      words: words.length, assets: assets.length, backgrounds: backgrounds.length, scenes: scenes.length,
    },
    categories: categories || {},
    words,
    assets,
    backgrounds,
    scenes,
    sceneSettings: sceneSettings || null,
  };
}

export function validatePayload(payload) {
  if (!payload || typeof payload !== 'object') return 'JSON 파일을 읽을 수 없습니다.';
  if (!Array.isArray(payload.words)) return '어휘 데이터(words)가 없습니다. 어휘 놀이터 백업 파일이 맞는지 확인해 주세요.';
  if (payload.assets && !Array.isArray(payload.assets)) return '그림 데이터(assets) 형식이 올바르지 않습니다.';
  if (payload.backgrounds && !Array.isArray(payload.backgrounds)) return '배경 데이터(backgrounds) 형식이 올바르지 않습니다.';
  if (payload.scenes && !Array.isArray(payload.scenes)) return '저장한 장면(scenes) 형식이 올바르지 않습니다.';
  return null;
}

export async function importPayload(payload, mode = 'merge') {
  const problem = validatePayload(payload);
  if (problem) throw new Error(problem);

  const incomingWords = payload.words.map((w) => ({ ...w, images: w.images || { default: null, extra: [], states: {} } }));
  const incomingAssets = payload.assets || [];
  const incomingBackgrounds = payload.backgrounds || [];
  const incomingCategories = payload.categories || {};

  const db = await openDB();

  if (mode === 'overwrite') {
    await clearStores(['words', 'assets', 'backgrounds']);
    await putMany({ words: incomingWords, assets: incomingAssets, backgrounds: incomingBackgrounds });
    await setMeta('categories', incomingCategories);
  } else {
    const existingWordIds = new Set((await getAll('words')).map((w) => w.id));
    const existingAssetIds = new Set((await getAll('assets')).map((a) => a.id));
    const existingBgIds = new Set((await getAll('backgrounds')).map((b) => b.id));
    const wordsToPut = incomingWords.filter((w) => !existingWordIds.has(w.id));
    const assetsToPut = incomingAssets.filter((a) => !existingAssetIds.has(a.id));
    const bgsToPut = incomingBackgrounds.filter((b) => !existingBgIds.has(b.id));
    await putMany({ words: wordsToPut, assets: assetsToPut, backgrounds: bgsToPut });
    const mergedCategories = { ...(await getMeta('categories') || {}) };
    for (const [pos, list] of Object.entries(incomingCategories)) {
      mergedCategories[pos] = Array.from(new Set([...(mergedCategories[pos] || []), ...(Array.isArray(list) ? list : [])]));
    }
    await setMeta('categories', mergedCategories);
  }

  // 저장한 장면 — 같은 id는 기존 것을 유지하고(병합), 덮어쓰기는 그대로 바꾼다.
  const incomingScenes = (payload.scenes || []).map(normalizeScene).filter(Boolean);
  const existingScenes = await loadSavedScenes();
  const existingSceneIds = new Set(existingScenes.map((s) => s.id));
  const scenesToPut = mode === 'overwrite'
    ? incomingScenes
    : [...existingScenes, ...incomingScenes.filter((s) => !existingSceneIds.has(s.id))];
  await setMeta(SAVED_SCENES_KEY, scenesToPut);
  if (mode === 'overwrite' || payload.sceneSettings) {
    const incomingSettings = payload.sceneSettings && typeof payload.sceneSettings === 'object' ? payload.sceneSettings : null;
    if (incomingSettings && (mode === 'overwrite' || !(await getSceneSettings()))) {
      await setMeta(SCENE_SETTINGS_KEY, incomingSettings);
    }
  }

  await setMeta('lastImportAt', Date.now());
  await refreshStore();
  return {
    words: incomingWords.length,
    assets: incomingAssets.length,
    backgrounds: incomingBackgrounds.length,
    scenes: scenesToPut.length,
    mode,
  };
}

// 저장 공간 사용량 (지원 브라우저에서만)
export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}
