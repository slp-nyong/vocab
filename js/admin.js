// 어휘 놀이터 · 관리자(공통 DB)
// 어휘 관리(검색·필터·등록·수정·삭제), 그림 관리(기본/추가/상태), 범주 관리

import {
  $, $$, el, esc, uid, toast, openModal, confirmDialog, fileDropZone, checkerToggle,
  prepareImage, splitList, joinList, formatDate, loadImage, debounce,
} from './utils.js';
import {
  store, saveWord, deleteWordCascade, findWordByName, addAsset, removeAsset, addCategory,
  removeCategory, assetsOfWord, stats,
} from './db.js?v=13';
import { POS_LIST, PLACES, CONTENTS, DIFFICULTY, STATE_PRESETS, UNCATEGORIZED, stateLabel } from './config.js';
import { placeholderArt } from './art.js';
import { renderBatch } from './batch.js';
import { renderBackgrounds } from './backgrounds.js';
import { renderBackup } from './backup.js';

const state = {
  panel: 'words',
  q: '',
  pos: '',
  category: '',
  place: '',
  image: '',
};

let mounted = false;

export function mountAdmin() {
  if (!mounted) {
    $$('#adminTabs .admin-tab').forEach((tab) => {
      tab.addEventListener('click', () => showPanel(tab.dataset.panel));
    });
    $('#admin-shortcut-new')?.addEventListener('click', () => openWordEditor(null));
    $('#admin-shortcut-batch')?.addEventListener('click', () => showPanel('batch'));
    mounted = true;
  }
  showPanel(state.panel);
}

export function showPanel(name) {
  state.panel = name;
  $$('#adminTabs .admin-tab').forEach((tab) => {
    const on = tab.dataset.panel === name;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  });
  const root = $('#admin-panel');
  if (!root) return;
  root.innerHTML = '';
  if (name === 'batch') renderBatch(root);
  else if (name === 'backgrounds') renderBackgrounds(root);
  else if (name === 'backup') renderBackup(root);
  else renderWords(root);
  refreshAdminCounts();
}

export function refreshAdminCounts() {
  const s = stats();
  $$('[data-count="words"]').forEach((n) => { n.textContent = s.words; });
  $$('[data-count="backgrounds"]').forEach((n) => { n.textContent = s.backgrounds; });
}

/* ------------------------------------------------------------------ */
/* 어휘 목록                                                           */
/* ------------------------------------------------------------------ */

function categoriesFor(pos) {
  if (pos && store.categories[pos]) return store.categories[pos];
  return Array.from(new Set(Object.values(store.categories || {}).flat()));
}

function filteredWords() {
  const q = state.q.trim().replace(/\s+/g, '').toLowerCase();
  return store.words.filter((w) => {
    if (q) {
      const hay = `${w.word}${w.speechNote || ''}${w.memo || ''}`.replace(/\s+/g, '').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (state.pos && w.pos !== state.pos) return false;
    if (state.category && w.category !== state.category) return false;
    if (state.place && !(w.places || []).includes(state.place)) return false;
    if (state.image === 'yes' && !w.images?.default) return false;
    if (state.image === 'no' && w.images?.default) return false;
    if (state.image === 'state' && !Object.keys(w.images?.states || {}).length) return false;
    return true;
  });
}

function renderWords(root) {
  const total = store.words.length;
  const wrapper = el('div', { class: 'words-panel' });

  const search = el('input', {
    class: 'input', type: 'search', placeholder: '어휘명·발음·메모 검색 (예: 사과, 숟가락)', value: state.q,
    'aria-label': '어휘명 검색',
  });
  search.addEventListener('input', debounce(() => {
    state.q = search.value;
    updateResults();
  }, 120));

  const posSelect = el('select', { class: 'select', 'aria-label': '품사 필터' });
  posSelect.append(el('option', { value: '' }, ['품사 전체']));
  POS_LIST.forEach((p) => posSelect.append(el('option', { value: p }, [`${p} (${store.words.filter((w) => w.pos === p).length})`])));
  posSelect.value = state.pos;
  posSelect.addEventListener('change', () => { state.pos = posSelect.value; state.category = catSelect.value = ''; rebuildCatOptions(); updateResults(); });

  const catSelect = el('select', { class: 'select', 'aria-label': '의미 범주 필터' });
  const placeSelect = el('select', { class: 'select', 'aria-label': '관련 장소 필터' });
  placeSelect.append(el('option', { value: '' }, ['장소 전체']));
  PLACES.forEach((p) => placeSelect.append(el('option', { value: p }, [p])));
  placeSelect.value = state.place;
  placeSelect.addEventListener('change', () => { state.place = placeSelect.value; updateResults(); });

  const imageSelect = el('select', { class: 'select', 'aria-label': '그림 유무 필터' });
  [
    ['', '그림 전체'],
    ['yes', '기본 그림 있음'],
    ['no', '기본 그림 없음'],
    ['state', '상태 그림 있는 어휘'],
  ].forEach(([v, label]) => imageSelect.append(el('option', { value: v }, [label])));
  imageSelect.value = state.image;
  imageSelect.addEventListener('change', () => { state.image = imageSelect.value; updateResults(); });

  function rebuildCatOptions() {
    const opts = state.pos ? (store.categories[state.pos] || []) : categoriesFor('');
    catSelect.innerHTML = '';
    catSelect.append(el('option', { value: '' }, ['의미 범주 전체']));
    opts.forEach((c) => {
      const count = store.words.filter((w) => w.category === c && (!state.pos || w.pos === state.pos)).length;
      catSelect.append(el('option', { value: c }, [`${c} (${count})`]));
    });
    catSelect.value = state.category;
  }
  rebuildCatOptions();
  catSelect.addEventListener('change', () => { state.category = catSelect.value; updateResults(); });

  const resetBtn = el('button', { class: 'btn ghost tiny', type: 'button' }, ['필터 초기화']);
  resetBtn.addEventListener('click', () => {
    state.q = ''; state.pos = ''; state.category = ''; state.place = ''; state.image = '';
    search.value = ''; posSelect.value = ''; placeSelect.value = ''; imageSelect.value = '';
    rebuildCatOptions();
    updateResults();
  });

  const resultLine = el('div', { class: 'result-line' });
  const grid = el('div', { class: 'word-grid', role: 'list' });

  wrapper.append(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-row' }, [
        el('div', { class: 'search-box' }, [el('span', { class: 'ico', html: '🔎' }), search]),
        el('button', { class: 'btn primary', type: 'button', onclick: () => openWordEditor(null) }, ['＋ 새 어휘 등록']),
        el('button', { class: 'btn ghost', type: 'button', onclick: openCategoryManager }, ['🏷️ 의미 범주 관리']),
      ]),
      el('div', { class: 'filters' }, [posSelect, catSelect, placeSelect, imageSelect, resetBtn]),
      resultLine,
    ]),
    grid,
  );
  root.append(wrapper);

  function updateResults() {
    const list = filteredWords();
    grid.innerHTML = '';
    resultLine.innerHTML = '';
    resultLine.append(
      el('span', { html: `전체 <b>${total}</b>개 중 <b>${list.length}</b>개 표시` }),
      el('span', { class: 'panel-note', html: '카드를 누르면 어휘를 수정하고 그림을 바꿀 수 있어요.' }),
    );
    if (!list.length) {
      grid.append(el('div', { class: 'empty', style: 'grid-column: 1 / -1' }, [
        el('span', { class: 'empty-emoji', html: '🔍' }),
        el('div', { html: '조건에 맞는 어휘가 없습니다.<br><b>필터를 초기화</b>하거나 새 어휘를 등록해 보세요.' }),
      ]));
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((word) => frag.append(wordCard(word)));
    grid.append(frag);
  }

  updateResults();
}

function wordCard(word) {
  const asset = word.images?.default ? store.assets.get(word.images.default) : null;
  const imgUrl = asset?.dataUrl || placeholderArt(word.word);
  const imgCount = (word.images?.default ? 1 : 0) + (word.images?.extra || []).length + Object.keys(word.images?.states || {}).length;
  const card = el('button', {
    class: 'word-card', type: 'button', role: 'listitem',
    onclick: () => openWordEditor(word.id),
    'aria-label': `${word.word} 어휘 수정`,
  }, [
    el('div', { class: 'thumb' }, [el('img', { src: imgUrl, alt: `${word.word} 그림`, loading: 'lazy' })]),
    imgCount > 1 ? el('span', { class: 'img-count', html: `그림 ${imgCount}` }) : null,
    el('div', { class: 'word-name' }, [
      el('span', { html: esc(word.word) }),
      word.images?.default ? null : el('span', { class: 'badge gray', html: '그림 없음' }),
    ]),
    el('div', { class: 'meta' }, [
      el('span', { class: 'badge pink', html: esc(word.pos) }),
      el('span', { html: esc(word.category || UNCATEGORIZED) }),
      (word.places || []).length ? el('span', { class: 'meta-places', html: `📍 ${esc(word.places.slice(0, 2).join('·'))}${word.places.length > 2 ? ` 외 ${word.places.length - 2}` : ''}` }) : null,
    ]),
  ]);
  return card;
}

/* ------------------------------------------------------------------ */
/* 어휘 편집기                                                         */
/* ------------------------------------------------------------------ */

function blankWord() {
  return {
    id: uid('voc'),
    word: '',
    pos: '명사',
    category: '',
    subCategory: '',
    places: ['주방'],
    images: { default: null, extra: [], states: {} },
    relatedVerbs: [],
    relatedConcepts: [],
    relatedObjects: [],
    contents: CONTENTS.map((c) => c.key),
    defaultSize: 100,
    defaultFlip: false,
    defaultRotation: 0,
    difficulty: 1,
    speechNote: '',
    memo: '',
    sortOrder: (store.words.length ? (store.words[store.words.length - 1].sortOrder || 0) : 0) + 1,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export function openWordEditor(wordId) {
  const existing = wordId ? store.words.find((w) => w.id === wordId) : null;
  const draft = existing ? JSON.parse(JSON.stringify(existing)) : blankWord();
  const pendingAssets = new Map(); // id -> asset (저장 시 반영)
  const removedAssets = new Set();
  let dirty = false;
  const markDirty = () => { dirty = true; };

  const imageMain = el('div', { class: 'image-main' });
  const checkerBtn = checkerToggle(imageMain);
  const imageTools = el('div', { class: 'image-tools' });
  const stateList = el('div', { class: 'state-list' });
  const extraGrid = el('div', { class: 'extra-grid' });
  const sizeValue = el('span', { class: 'panel-note' });
  const sizeRange = el('input', { type: 'range', min: '40', max: '200', step: '5', value: String(draft.defaultSize ?? 100), 'aria-label': '장면 기본 크기' });
  const rotateRange = el('input', { type: 'range', min: '0', max: '350', step: '10', value: String(draft.defaultRotation ?? 0), 'aria-label': '기본 회전' });
  const flipBtn = el('button', { class: 'btn tiny ghost', type: 'button', 'aria-pressed': String(Boolean(draft.defaultFlip)) }, ['↔ 좌우반전']);

  const dupWarning = el('p', { class: 'field-hint', style: 'color:#c94b72; display:none' });

  const wordInput = el('input', { class: 'input', type: 'text', value: draft.word, placeholder: '예: 사과', maxlength: '24', 'aria-label': '기본 어휘명' });
  const posSelect = el('select', { class: 'select', 'aria-label': '품사' });
  POS_LIST.forEach((p) => posSelect.append(el('option', { value: p }, [p])));
  posSelect.value = draft.pos;

  const catSelect = el('select', { class: 'select', 'aria-label': '의미 범주' });
  const subInput = el('input', { class: 'input', type: 'text', value: draft.subCategory || '', placeholder: '예: 식사 도구', 'aria-label': '하위 범주' });
  const placeWrap = el('div', { class: 'chip-select' });
  const contentsWrap = el('div', { class: 'check-grid' });
  const difficultySelect = el('select', { class: 'select', 'aria-label': '난이도' });
  DIFFICULTY.forEach((d) => difficultySelect.append(el('option', { value: String(d.value) }, [d.label])));
  difficultySelect.value = String(draft.difficulty || 1);
  const speechInput = el('input', { class: 'input', type: 'text', value: draft.speechNote || '', placeholder: '예: [사과], [숟까락]', 'aria-label': '발음·조음 정보' });
  const memoInput = el('textarea', { class: 'textarea', placeholder: '임상 메모, 지도 팁 등', 'aria-label': '비고' });
  memoInput.value = draft.memo || '';
  const verbsInput = el('input', { class: 'input', type: 'text', value: joinList(draft.relatedVerbs), placeholder: '예: 씻다, 자르다, 먹다', 'aria-label': '관련 동작어' });
  const conceptsInput = el('input', { class: 'input', type: 'text', value: joinList(draft.relatedConcepts), placeholder: '예: 크다, 작다', 'aria-label': '관련 개념어' });
  const objectsInput = el('input', { class: 'input', type: 'text', value: joinList(draft.relatedObjects), placeholder: '예: 칼, 도마, 접시', 'aria-label': '관련 사물' });

  function rebuildCatSelect(selected) {
    const list = store.categories[draft.pos] || [];
    catSelect.innerHTML = '';
    catSelect.append(el('option', { value: '' }, ['범주 선택']));
    list.forEach((c) => catSelect.append(el('option', { value: c }, [c])));
    catSelect.append(el('option', { value: UNCATEGORIZED }, [UNCATEGORIZED]));
    catSelect.value = selected != null ? selected : (draft.category || '');
    if (!catSelect.value && list.length) {
      draft.category = list[0];
      catSelect.value = list[0];
    }
  }

  function rebuildPlaces() {
    placeWrap.innerHTML = '';
    PLACES.forEach((p) => {
      const active = draft.places.includes(p);
      const chip = el('button', { class: `chip small ${active ? 'active' : ''}`, type: 'button', 'aria-pressed': String(active) }, [p]);
      chip.addEventListener('click', () => {
        if (draft.places.includes(p)) draft.places = draft.places.filter((x) => x !== p);
        else draft.places = [...draft.places, p];
        markDirty();
        rebuildPlaces();
      });
      placeWrap.append(chip);
    });
  }

  function rebuildContents() {
    contentsWrap.innerHTML = '';
    CONTENTS.forEach((c) => {
      const active = draft.contents.includes(c.key);
      const chip = el('button', { class: `chip small ${active ? 'active' : ''}`, type: 'button', 'aria-pressed': String(active) }, [`${c.icon} ${c.label}`]);
      chip.addEventListener('click', () => {
        draft.contents = active ? draft.contents.filter((x) => x !== c.key) : [...draft.contents, c.key];
        markDirty();
        rebuildContents();
      });
      contentsWrap.append(chip);
    });
  }

  /* ---------- 이미지 ---------- */

  function currentUrl(assetId) {
    if (!assetId) return null;
    if (pendingAssets.has(assetId)) return pendingAssets.get(assetId).dataUrl;
    return store.assets.get(assetId)?.dataUrl || null;
  }

  function renderImages() {
    const url = currentUrl(draft.images.default);
    imageMain.innerHTML = '';
    imageMain.append(el('img', {
      src: url || placeholderArt(draft.word || '?'),
      alt: '기본 그림 미리보기',
      style: `transform: scale(${(draft.defaultSize || 100) / 100}) rotate(${draft.defaultRotation || 0}deg) scaleX(${draft.defaultFlip ? -1 : 1}); transition: transform .15s ease;`,
    }));
    imageMain.classList.toggle('no-image', !url);

    imageTools.innerHTML = '';
    const uploadBtn = el('button', { class: 'btn tiny primary', type: 'button' }, ['⬆ 기본 그림 업로드']);
    uploadBtn.addEventListener('click', () => pickImages(false, async (files) => {
      const file = files[0];
      if (!file) return;
      try {
        const prepared = await prepareImage(file);
        setDefaultAsset(prepared, file.name);
      } catch (err) { toast(err.message, 'error'); }
    }));
    imageTools.append(uploadBtn, checkerBtn);
    if (url) {
      const del = el('button', { class: 'btn tiny soft-danger', type: 'button' }, ['기본 그림 삭제']);
      del.addEventListener('click', () => {
        if (draft.images.default) {
          removedAssets.add(draft.images.default);
          pendingAssets.delete(draft.images.default);
        }
        draft.images.default = null;
        markDirty();
        renderImages();
      });
      imageTools.append(del);
    }

    // 상태별 그림
    stateList.innerHTML = '';
    const states = Object.entries(draft.images.states || {});
    states.forEach(([stateName, assetId]) => {
      const label = stateLabel(draft.word, stateName);
      const item = el('div', { class: 'state-item' }, [
        el('img', { src: currentUrl(assetId) || placeholderArt(stateName), alt: `${label} 그림` }),
        el('span', { class: 'state-name', title: label, html: esc(label) }),
      ]);
      const x = el('button', { class: 'state-x', type: 'button', 'aria-label': `${stateName} 그림 삭제`, html: '✕' });
      x.addEventListener('click', () => {
        if (assetId) { removedAssets.add(assetId); pendingAssets.delete(assetId); }
        delete draft.images.states[stateName];
        markDirty();
        renderImages();
      });
      item.append(x);
      stateList.append(item);
    });
    const addState = el('button', { class: 'add-tile', type: 'button' }, [
      el('span', { class: 'plus', html: '＋' }),
      el('span', { html: '상태 그림' }),
    ]);
    addState.addEventListener('click', () => openStateDialog());
    stateList.append(addState);

    // 추가 그림
    extraGrid.innerHTML = '';
    (draft.images.extra || []).forEach((assetId) => {
      const item = el('div', { class: 'state-item' }, [
        el('img', { src: currentUrl(assetId) || placeholderArt('추가'), alt: '추가 그림' }),
        el('span', { class: 'state-name', html: '추가 그림' }),
      ]);
      const x = el('button', { class: 'state-x', type: 'button', 'aria-label': '추가 그림 삭제', html: '✕' });
      x.addEventListener('click', () => {
        if (assetId) { removedAssets.add(assetId); pendingAssets.delete(assetId); }
        draft.images.extra = draft.images.extra.filter((id) => id !== assetId);
        markDirty();
        renderImages();
      });
      item.append(x);
      extraGrid.append(item);
    });
    const addExtra = el('button', { class: 'add-tile', type: 'button' }, [
      el('span', { class: 'plus', html: '＋' }),
      el('span', { html: '추가 그림' }),
    ]);
    addExtra.addEventListener('click', () => pickImages(true, async (files) => {
      for (const file of files) {
        try {
          const prepared = await prepareImage(file);
          const asset = makeAsset(prepared, 'extra', '');
          pendingAssets.set(asset.id, asset);
          draft.images.extra.push(asset.id);
          markDirty();
        } catch (err) { toast(err.message, 'error'); }
      }
      renderImages();
    }));
    extraGrid.append(addExtra);

    sizeValue.textContent = `${draft.defaultSize}%`;
    sizeRange.value = String(draft.defaultSize);
    rotateRange.value = String(draft.defaultRotation);
    flipBtn.setAttribute('aria-pressed', String(Boolean(draft.defaultFlip)));
    flipBtn.textContent = draft.defaultFlip ? '↔ 좌우반전 켜짐' : '↔ 좌우반전';
  }

  function makeAsset(prepared, role, stateName) {
    return {
      id: uid('img'),
      wordId: draft.id,
      role,
      state: stateName || '',
      name: prepared.name,
      mime: prepared.mime,
      dataUrl: prepared.dataUrl,
      width: prepared.width,
      height: prepared.height,
      source: 'upload',
      createdAt: Date.now(),
    };
  }

  function setDefaultAsset(prepared, name) {
    const asset = makeAsset({ ...prepared, name }, 'default', '');
    if (draft.images.default) {
      removedAssets.add(draft.images.default);
      pendingAssets.delete(draft.images.default);
    }
    pendingAssets.set(asset.id, asset);
    draft.images.default = asset.id;
    markDirty();
    renderImages();
  }

  function openStateDialog() {
    const nameInput = el('input', { class: 'input', list: 'state-presets', placeholder: '예: 씻은, 자른, 열린', 'aria-label': '상태 이름' });
    const datalist = el('datalist', { id: 'state-presets' });
    STATE_PRESETS.forEach((s) => datalist.append(el('option', { value: s })));
    const fileNote = el('div', { class: 'field-hint', html: '이름을 적고 그림 파일을 고르면 바로 등록됩니다.' });
    const fileInput = el('input', { type: 'file', accept: 'image/*', class: 'sr-only' });
    const pickBtn = el('button', { class: 'btn primary wide', type: 'button', disabled: 'disabled' }, ['그림 파일 선택']);
    const modal = openModal({
      title: '상태별 그림 추가',
      subtitle: '같은 어휘의 다른 상태(씻은 사과, 자른 사과 등)를 등록합니다.',
      size: 'sm',
      body: el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '상태 이름 <span class="req">*</span>' }),
        nameInput, datalist, fileNote, fileInput, pickBtn,
      ]),
    });
    nameInput.addEventListener('input', () => {
      const v = nameInput.value.trim();
      pickBtn.disabled = !v;
      if (draft.images.states?.[v]) fileNote.innerHTML = '<b style="color:#c94b72">이미 같은 이름의 상태 그림이 있습니다. 저장하면 교체됩니다.</b>';
    });
    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      const stateName = nameInput.value.trim();
      if (!file || !stateName) return;
      try {
        const prepared = await prepareImage(file);
        if (draft.images.states[stateName]) {
          removedAssets.add(draft.images.states[stateName]);
          pendingAssets.delete(draft.images.states[stateName]);
        }
        const asset = makeAsset(prepared, 'state', stateName);
        pendingAssets.set(asset.id, asset);
        draft.images.states[stateName] = asset.id;
        markDirty();
        renderImages();
        modal.close();
        toast(`'${stateName}' 상태 그림을 등록했습니다`, 'ok');
      } catch (err) { toast(err.message, 'error'); }
    });
    setTimeout(() => nameInput.focus(), 80);
  }

  // 드래그 & 드롭으로 기본 그림 바꾸기
  imageMain.addEventListener('dragover', (e) => { e.preventDefault(); imageMain.classList.add('dragover'); });
  imageMain.addEventListener('dragleave', () => imageMain.classList.remove('dragover'));
  imageMain.addEventListener('drop', async (e) => {
    e.preventDefault();
    imageMain.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareImage(file);
      setDefaultAsset(prepared, file.name);
    } catch (err) { toast(err.message, 'error'); }
  });

  sizeRange.addEventListener('input', () => { draft.defaultSize = Number(sizeRange.value); markDirty(); renderImages(); });
  rotateRange.addEventListener('input', () => { draft.defaultRotation = Number(rotateRange.value); markDirty(); renderImages(); });
  flipBtn.addEventListener('click', () => { draft.defaultFlip = !draft.defaultFlip; markDirty(); renderImages(); });

  /* ---------- 필드 ---------- */

  wordInput.addEventListener('input', () => {
    draft.word = wordInput.value;
    markDirty();
    checkDuplicate();
    // 기본 그림이 없으면 자리표시자 글자 갱신
    if (!draft.images.default) renderImages();
  });

  function checkDuplicate() {
    const dup = findWordByName(wordInput.value, existing?.id);
    if (dup.length) {
      dupWarning.style.display = 'block';
      dupWarning.innerHTML = `같은 이름의 어휘가 이미 있습니다: <b>${dup.map((d) => `${esc(d.word)}(${esc(d.pos)})`).join(', ')}</b> — 저장할 때 한 번 더 확인합니다.`;
    } else {
      dupWarning.style.display = 'none';
    }
  }

  posSelect.addEventListener('change', () => {
    draft.pos = posSelect.value;
    markDirty();
    rebuildCatSelect('');
  });
  catSelect.addEventListener('change', () => { draft.category = catSelect.value; markDirty(); });
  subInput.addEventListener('input', () => { draft.subCategory = subInput.value; markDirty(); });
  difficultySelect.addEventListener('change', () => { draft.difficulty = Number(difficultySelect.value); markDirty(); });
  speechInput.addEventListener('input', () => { draft.speechNote = speechInput.value; markDirty(); });
  memoInput.addEventListener('input', () => { draft.memo = memoInput.value; markDirty(); });

  const addCatBtn = el('button', { class: 'btn tiny ghost', type: 'button' }, ['＋ 범주 추가']);
  addCatBtn.addEventListener('click', () => {
    openCategoryManager(draft.pos, (newCat) => {
      if (!newCat) return;
      draft.category = newCat;
      markDirty();
      rebuildCatSelect(newCat);
      toast(`'${newCat}' 범주를 추가했습니다`, 'ok');
    });
  });

  rebuildCatSelect(draft.category);
  rebuildPlaces();
  rebuildContents();
  renderImages();
  if (draft.word) checkDuplicate();

  const fields = el('div', { class: 'editor-fields' }, [
    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '기본 정보' }),
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '기본 어휘명 <span class="req">*</span>' }),
          wordInput,
          dupWarning,
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '품사 <span class="req">*</span>' }),
          posSelect,
        ]),
      ]),
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '의미 범주' }),
          el('div', { style: 'display:flex; gap:6px' }, [catSelect, addCatBtn]),
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '하위 범주' }),
          subInput,
        ]),
      ]),
      el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '관련 장소 <span class="panel-note">(복수 선택)</span>' }),
        placeWrap,
      ]),
    ]),

    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '활용 가능한 콘텐츠' }),
      contentsWrap,
      el('p', { class: 'field-hint', html: '이 어휘를 어느 메뉴에서 쓸지 정합니다. Phase 1에서는 설정만 저장되고, 해당 화면은 다음 단계에서 열립니다.' }),
    ]),

    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '의미 관계 <span class="badge">선택</span>' }),
      el('div', { class: 'field-row-3' }, [
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '관련 동작어' }),
          verbsInput,
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '관련 개념어' }),
          conceptsInput,
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '관련 사물' }),
          objectsInput,
        ]),
      ]),
      el('p', { class: 'field-hint', html: '쉼표(,)로 구분해 여러 개를 적을 수 있습니다.' }),
    ]),

    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '중재 정보' }),
      el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '난이도' }),
          difficultySelect,
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', html: '관련 말소리·조음' }),
          speechInput,
        ]),
      ]),
      el('div', { class: 'field', style: 'margin-top:12px' }, [
        el('label', { class: 'field-label', html: '비고' }),
        memoInput,
      ]),
    ]),
  ]);

  const imagePanel = el('div', { class: 'image-panel' }, [
    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '기본 그림 <span class="badge pink">대표 그림</span>' }),
      imageMain,
      imageTools,
      el('p', { class: 'field-hint', html: '그림을 끌어다 놓아도 바뀝니다. 투명 PNG는 체크무늬로 확인하세요.' }),
    ]),
    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '상태별 그림 <span class="badge mint">열린 냉장고 · 씻은 사과</span>' }),
      stateList,
    ]),
    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '추가 그림' }),
      extraGrid,
    ]),
    el('div', { class: 'section' }, [
      el('div', { class: 'section-title', html: '장면 기본값' }),
      el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '기본 크기' }),
        el('div', { class: 'slider-row' }, [sizeRange, sizeValue]),
      ]),
      el('div', { class: 'field', style: 'margin-top:10px' }, [
        el('label', { class: 'field-label', html: '기본 회전' }),
        rotateRange,
      ]),
      el('div', { style: 'margin-top:10px; display:flex; gap:6px; flex-wrap:wrap' }, [
        flipBtn,
        el('span', { class: 'field-hint', html: '장면 꾸미기에서 사물을 놓을 때의 기본값입니다.' }),
      ]),
    ]),
  ]);

  const footer = el('div', { class: 'modal-actions' });
  if (existing) {
    const delBtn = el('button', { class: 'btn soft-danger', type: 'button', style: 'margin-right:auto' }, ['🗑 이 어휘 삭제']);
    delBtn.addEventListener('click', async () => {
      const imgCount = assetsOfWord(existing).length;
      const ok = await confirmDialog({
        title: '어휘를 삭제할까요?',
        message: `'${existing.word}' 어휘와 연결된 그림 ${imgCount}장이 함께 삭제됩니다. 이 작업은 되돌릴 수 없습니다.`,
        confirmText: '삭제',
        danger: true,
      });
      if (!ok) return;
      await deleteWordCascade(existing.id);
      modal.close(true);
      toast(`'${existing.word}' 어휘를 삭제했습니다`, 'ok');
      showPanel('words');
      refreshAdminCounts();
      document.dispatchEvent(new CustomEvent('vocab:data-changed'));
    });
    footer.append(delBtn);
  }
  const cancelBtn = el('button', { class: 'btn ghost', type: 'button' }, ['취소']);
  cancelBtn.addEventListener('click', () => modal.close());
  const saveBtn = el('button', { class: 'btn primary', type: 'button' }, ['저장']);
  saveBtn.addEventListener('click', async () => {
    const name = wordInput.value.trim();
    if (!name) { toast('기본 어휘명을 입력해 주세요', 'warn'); wordInput.focus(); return; }
    if (!catSelect.value) {
      draft.category = UNCATEGORIZED;
      if (!(store.categories[draft.pos] || []).includes(UNCATEGORIZED)) await addCategory(draft.pos, UNCATEGORIZED);
    }

    const dup = findWordByName(name, existing?.id);
    if (dup.length) {
      const ok = await confirmDialog({
        title: '같은 이름의 어휘가 있습니다',
        message: `이미 '${dup[0].word}'(${dup[0].pos}) 어휘가 등록되어 있습니다. 그래도 새로 저장할까요?`,
        confirmText: '그래도 저장',
      });
      if (!ok) return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = '저장 중…';
    try {
      draft.word = name;
      draft.category = catSelect.value || UNCATEGORIZED;
      draft.subCategory = subInput.value.trim();
      draft.relatedVerbs = splitList(verbsInput.value);
      draft.relatedConcepts = splitList(conceptsInput.value);
      draft.relatedObjects = splitList(objectsInput.value);
      draft.updatedAt = Date.now();

      for (const asset of pendingAssets.values()) await addAsset(asset);
      for (const id of removedAssets) await removeAsset(id);
      await saveWord(draft);
      modal.close(true);
      toast(existing ? `'${draft.word}' 어휘를 수정했습니다` : `'${draft.word}' 어휘를 등록했습니다`, 'ok');
      showPanel('words');
      refreshAdminCounts();
      document.dispatchEvent(new CustomEvent('vocab:data-changed'));
    } catch (err) {
      console.error(err);
      toast(`저장하지 못했습니다: ${err.message}`, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = '저장';
    }
  });
  footer.append(cancelBtn, saveBtn);

  const modal = openModal({
    title: `${existing ? '어휘 수정' : '새 어휘 등록'}`,
    subtitle: `${esc(existing ? existing.word : '공통 DB에 새 어휘를 추가합니다')} · 고유 ID <code>${esc(draft.id)}</code>${existing ? ` · 최근 수정 ${formatDate(existing.updatedAt)}` : ''}`,
    size: 'xl',
    body: el('div', { class: 'editor-grid' }, [imagePanel, fields]),
    footer,
    dismissible: true,
    beforeClose: async () => {
      if (!dirty) return true;
      return confirmDialog({
        title: '수정을 그만둘까요?',
        message: '저장하지 않은 변경 사항이 사라집니다.',
        confirmText: '그만두기',
        danger: true,
      });
    },
    onClose: () => {},
  });
  modal.body.scrollTop = 0;
  setTimeout(() => wordInput.focus({ preventScroll: true }), 100);
}

// 파일 선택 헬퍼 (모달 위에 input을 붙였다 떼는 방식)
function pickImages(multiple, cb) {
  const input = el('input', { type: 'file', accept: 'image/png,image/svg+xml,image/webp,image/jpeg', multiple: multiple ? 'multiple' : null, class: 'sr-only' });
  document.body.append(input);
  input.addEventListener('change', () => {
    const files = Array.from(input.files || []);
    input.remove();
    if (files.length) cb(files);
  });
  input.click();
}

/* ------------------------------------------------------------------ */
/* 의미 범주 관리                                                      */
/* ------------------------------------------------------------------ */

export function openCategoryManager(presetPos = null, onAdd = null) {
  const posSelect = el('select', { class: 'select', 'aria-label': '품사 선택' });
  POS_LIST.forEach((p) => posSelect.append(el('option', { value: p }, [p])));
  posSelect.value = presetPos || '명사';

  const listWrap = el('div', { class: 'chip-select', style: 'margin-top:4px' });
  const addInput = el('input', { class: 'input', type: 'text', placeholder: '새 의미 범주 이름 (예: 주방용품)', maxlength: '20' });
  const addBtn = el('button', { class: 'btn primary', type: 'button' }, ['추가']);

  function renderList() {
    listWrap.innerHTML = '';
    const list = store.categories[posSelect.value] || [];
    if (!list.length) {
      listWrap.append(el('span', { class: 'panel-note', html: '등록된 범주가 없습니다.' }));
    }
    list.forEach((category) => {
      const used = store.words.filter((w) => w.pos === posSelect.value && w.category === category).length;
      const chip = el('span', { class: 'chip small' }, [
        category,
        used ? el('span', { style: 'opacity:.55; font-weight:600', html: String(used) }) : null,
      ]);
      if (!used) {
        const x = el('button', { type: 'button', class: 'state-x', style: 'position:static; width:16px; height:16px; border:0; background:transparent; font-size:10px', html: '✕', 'aria-label': `${category} 범주 삭제` });
        x.addEventListener('click', async () => {
          await removeCategory(posSelect.value, category);
          renderList();
          toast(`'${category}' 범주를 목록에서 뺐습니다`, 'ok');
          document.dispatchEvent(new CustomEvent('vocab:data-changed'));
          if (state.panel === 'words') showPanel('words');
        });
        chip.append(x);
      }
      listWrap.append(chip);
    });
  }

  async function submitAdd() {
    const value = addInput.value.trim();
    if (!value) { addInput.focus(); return; }
    if ((store.categories[posSelect.value] || []).includes(value)) {
      toast('이미 있는 범주입니다', 'warn');
      return;
    }
    await addCategory(posSelect.value, value);
    addInput.value = '';
    renderList();
    document.dispatchEvent(new CustomEvent('vocab:data-changed'));
    if (onAdd) {
      onAdd(value);
      modal.close();
    } else {
      toast(`'${value}' 범주를 추가했습니다`, 'ok');
      if (state.panel === 'words') showPanel('words');
    }
  }

  addBtn.addEventListener('click', submitAdd);
  addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitAdd(); } });
  posSelect.addEventListener('change', renderList);

  const modal = openModal({
    title: onAdd ? '의미 범주 추가' : '의미 범주 관리',
    subtitle: '품사별 의미 범주를 추가하거나, 쓰이지 않는 범주를 정리합니다.',
    size: 'md',
    body: el('div', { class: 'field', style: 'gap:14px' }, [
      el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '품사' }), posSelect]),
      el('div', { class: 'field' }, [el('label', { class: 'field-label', html: '현재 범주' }), listWrap]),
      el('div', { class: 'field' }, [
        el('label', { class: 'field-label', html: '범주 추가' }),
        el('div', { style: 'display:flex; gap:8px' }, [addInput, addBtn]),
      ]),
    ]),
    footer: el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: () => modal.close() }, ['닫기']),
    ]),
  });
  renderList();
  setTimeout(() => addInput.focus(), 80);
}
