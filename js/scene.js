// 어휘 놀이터 · ② 장면 꾸미기 (Phase 3)
// 배경 위에 공통 DB의 사물·인물 그림을 여러 개 놓고, 끌어 옮기고, 크기·회전·반전·순서·잠금을
// 바꾸며 장면을 구성한다. 만든 장면은 기기에 저장하고, PNG 이미지로 내보내고, A4 활동지로 인쇄한다.
// 어휘·그림·배경은 ① 어휘 배움터와 같은 공통 DB(store)를 그대로 쓰고, 음성도 같은 재생기를 쓴다.

import {
  $, el, esc, uid, toast, openModal, confirmDialog, loadImage, formatDate, debounce,
} from './utils.js';
import {
  store, defaultImageUrl, stateImageUrl,
  loadSavedScenes, saveSavedScene, deleteSavedScene, getSceneSettings, saveSceneSettings,
} from './db.js?v=15';
import { POS_LIST, PLACES, UNCATEGORIZED, stateLabel } from './config.js';
import { placeholderArt } from './art.js';
import { speakLine, stopSpeech } from './learn.js?v=15';

/* ------------------------------------------------------------------ */
/* 상수 · 기본값                                                       */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = 'vocab-learn-goals';   // 목표 어휘는 배움터와 같은 목록을 쓴다
const STAGE_RATIO = 3 / 2;

const SIZE_PRESETS = { 소: 0.12, 중: 0.18, 대: 0.26 };
const RATE_OPTIONS = [
  { value: 0.75, label: '느리게 0.75x' },
  { value: 0.95, label: '보통 0.95x' },
  { value: 1.15, label: '빠르게 1.15x' },
];
const SHEET_TYPES = [
  { value: 1, icon: '🖼️', label: '완성된 장면 그림', sub: 'A4 가로' },
  { value: 2, icon: '🃏', label: '장면 + 목표 어휘', sub: 'A4 세로' },
  { value: 3, icon: '💬', label: '장면 + 표현 질문', sub: 'A4 세로' },
  { value: 4, icon: '✂️', label: '오려 붙이기', sub: 'A4 세로' },
];
const CUT_SIZES = ['소', '중', '대'];

// 사물 크기는 화면 너비 대비 비율(0~1)이다. 크기 버튼과 모서리 리사이즈가 같은 범위를 쓴다.
const MIN_SIZE = 0.04;
const MAX_SIZE = 0.9;
const RESIZE_CORNERS = ['nw', 'ne', 'sw', 'se'];
const FULL_BOX = { x: 0, y: 0, w: 1, h: 1 };   // 그림 외곽 상자를 아직 못 쟀을 때

function defaultSettings() {
  return {
    showName: true,
    tts: true,
    rate: 0.95,
    defaultSize: '중',
    childMode: false,
    allow: { add: true, size: false, rotate: false, layer: false, duplicate: false, delete: false, state: false },
    barCollapsed: false,
    goals: [],
    lastBgId: null,
  };
}

function readGoals() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeGoals(list) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify([...new Set(list)])); } catch { /* 저장이 막힌 창 */ }
}

/* ------------------------------------------------------------------ */
/* 모듈 상태                                                           */
/* ------------------------------------------------------------------ */

const state = {
  mounted: false,
  refs: null,
  bgId: null,
  objects: [],          // 배열 순서 = 겹친 순서(뒤 → 앞)
  selectedUid: null,
  pendingUid: null,     // 팔레트에서 막 놓은 사물 — 캔버스를 누르면 그 자리로 옮긴다
  undo: [],
  redo: [],
  drag: null,
  resize: null,         // 모서리 핸들로 크기를 바꾸는 중
  settings: defaultSettings(),
  goals: new Set(readGoals()),
  filters: { q: '', pos: '', category: '', place: '', onlyGoals: false },
  currentSceneId: null,
  currentSceneName: '',
  settingsReady: false,
  hinted: false,
};

const persistSettings = debounce(() => {
  if (!state.settingsReady) return;
  saveSceneSettings({
    ...state.settings,
    goals: [...state.goals],
    lastBgId: state.bgId,
  }).catch((err) => console.warn('장면 설정을 저장하지 못했습니다', err));
}, 250);

async function ensureSettings() {
  if (state.settingsReady) return;
  let saved = null;
  try { saved = await getSceneSettings(); } catch { saved = null; }
  const merged = { ...defaultSettings(), ...(saved || {}) };
  merged.allow = { ...defaultSettings().allow, ...(saved?.allow || {}) };
  merged.rate = RATE_OPTIONS.some((o) => o.value === Number(merged.rate)) ? Number(merged.rate) : 0.95;
  merged.defaultSize = SIZE_PRESETS[merged.defaultSize] ? merged.defaultSize : '중';
  merged.showName = Boolean(merged.showName);
  merged.tts = Boolean(merged.tts);
  merged.childMode = Boolean(merged.childMode);
  // 처음 열면 설정 바를 접어 두고 장면 캔버스를 먼저 보여 준다.
  merged.barCollapsed = saved && Object.prototype.hasOwnProperty.call(saved, 'barCollapsed')
    ? Boolean(saved.barCollapsed)
    : true;
  state.settings = merged;
  const savedGoals = Array.isArray(merged.goals) ? merged.goals : [];
  state.goals = new Set([...readGoals(), ...savedGoals]);
  writeGoals([...state.goals]);
  if (!state.bgId) {
    const preferred = store.backgrounds.find((b) => b.id === merged.lastBgId) || store.backgrounds[0];
    state.bgId = preferred ? preferred.id : null;
  }
  state.settingsReady = true;
}

/* ------------------------------------------------------------------ */
/* 작은 도우미                                                          */
/* ------------------------------------------------------------------ */

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// 팔레트에서 놓을 때 겹치지 않게 쓰는 기본 자리 (가운데 → 둘레)
const SPOTS = [
  [0.5, 0.55], [0.33, 0.46], [0.67, 0.46], [0.33, 0.7], [0.67, 0.7],
  [0.5, 0.32], [0.22, 0.6], [0.78, 0.6], [0.5, 0.78],
];

function wordById(id) {
  return store.words.find((w) => w.id === id) || null;
}

function selectedObject() {
  return state.objects.find((o) => o.uid === state.selectedUid) || null;
}

function currentBackground() {
  return store.backgrounds.find((b) => b.id === state.bgId) || store.backgrounds[0] || null;
}

function rawImageFor(obj) {
  const word = wordById(obj.wordId);
  if (!word) return placeholderArt(obj.wordId || '사물');
  const src = obj.state ? stateImageUrl(word, obj.state) : defaultImageUrl(word);
  return src || placeholderArt(obj.state ? stateLabel(word.word, obj.state) : word.word);
}

// 또박톡에서 그대로 가져온 그림 일부는 흰 배경이 칠해져 있다.
// 장면 위에 올리면 흰 사각형이 보이므로, 가장자리에서 이어진 흰색만 지워
// 투명한 오려내기 그림으로 만들어 쓴다(안쪽 흰색은 검은 외곽선에 막혀 그대로 남는다).
const cutCache = new Map();   // 원본 src → 흰 배경을 지운 dataURL

function imageFor(obj) {
  const base = rawImageFor(obj);
  return cutCache.get(base) || base;
}

async function cutout(src) {
  if (!src) return src;
  if (cutCache.has(src)) return cutCache.get(src);
  let out = src;
  try {
    if (!/^data:image\/jpe?g/i.test(src)) out = await removeWhiteBackdrop(src);
  } catch (err) {
    console.warn('그림 배경을 지우지 못했습니다', err);
  }
  cutCache.set(src, out);
  return out;
}

async function removeWhiteBackdrop(src) {
  const img = await loadImage(src);
  const w = img.naturalWidth || 0;
  const h = img.naturalHeight || 0;
  if (!w || !h) return src;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  // 이미 투명 배경이면 그대로 둔다.
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  if (corners.every((i) => px[i + 3] < 8)) return src;

  const T = 232;
  const visited = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let sp = 0;
  const isWhite = (i) => px[i * 4] >= T && px[i * 4 + 1] >= T && px[i * 4 + 2] >= T;
  const push = (i) => {
    if (i >= 0 && i < w * h && !visited[i] && isWhite(i)) { visited[i] = 1; stack[sp++] = i; }
  };
  for (let x = 0; x < w; x += 1) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y += 1) { push(y * w); push(y * w + w - 1); }
  while (sp > 0) {
    const i = stack[--sp];
    px[i * 4 + 3] = 0;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}

/* 그림의 실제 잉크 영역(content bbox)
   600×600 정사각 PNG 안에는 투명 여백이 많아, 그대로 두면 선택 점선·집기 영역이
   그림보다 훨씬 크게 보인다. 알파 > 10 인 픽셀의 외곽을 비율(0~1)로 재어 캐싱한다.
   저장 좌표·크기는 그대로 두고 '보이는 테두리'만 그림에 맞춘다(내보내기·인쇄와 어긋나지 않게). */
const boxCache = new Map();      // src → {x, y, w, h}
const boxPending = new Map();    // src → Promise

function artBox(src) {
  return boxCache.get(src) || null;
}

function measureArtBox(src) {
  if (!src) return Promise.resolve(null);
  if (boxCache.has(src)) return Promise.resolve(boxCache.get(src));
  if (boxPending.has(src)) return boxPending.get(src);
  const job = (async () => {
    try {
      const img = await loadImage(src);
      const nw = img.naturalWidth || 0;
      const nh = img.naturalHeight || 0;
      if (!nw || !nh) return null;
      const scale = Math.min(1, 256 / Math.max(nw, nh));
      const w = Math.max(1, Math.round(nw * scale));
      const h = Math.max(1, Math.round(nh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let minX = w; let minY = h; let maxX = -1; let maxY = -1;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          if (data[(y * w + x) * 4 + 3] > 10) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < 0) return FULL_BOX;
      const box = {
        x: minX / w,
        y: minY / h,
        w: (maxX - minX + 1) / w,
        h: (maxY - minY + 1) / h,
      };
      boxCache.set(src, box);
      return box;
    } catch {
      return FULL_BOX;
    } finally {
      boxPending.delete(src);
    }
  })();
  boxPending.set(src, job);
  return job;
}

async function warmImages(objects) {
  const list = [...new Set(objects.map((o) => rawImageFor(o)).filter(Boolean))];
  await Promise.all(list.map((src) => cutout(src)));
  await Promise.all(objects.map((o) => measureArtBox(imageFor(o))));
}

function labelFor(obj) {
  const word = wordById(obj.wordId);
  if (!word) return '';
  return obj.state ? stateLabel(word.word, obj.state) : word.word;
}

function can(cap) {
  if (!state.settings.childMode) return true;
  if (cap === 'move') return true;
  return Boolean(state.settings.allow?.[cap]);
}

function normalize(text) {
  return String(text || '').replace(/\s+/g, '').toLowerCase();
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

/* ------------------------------------------------------------------ */
/* 화면 뼈대                                                           */
/* ------------------------------------------------------------------ */

export async function mountScene() {
  const host = $('#view-scene');
  if (!host) return;
  await ensureSettings();
  if (!state.mounted) {
    buildUI(host);
    state.mounted = true;
  }
  // 관리자에서 어휘·그림·배경을 고쳤을 수 있으니 배경 목록도 최신 상태로 맞춘다.
  if (!store.backgrounds.some((b) => b.id === state.bgId)) {
    state.bgId = store.backgrounds[0]?.id || null;
  }
  renderAll();
}

// 다른 탭으로 나가면 장면에서 나던 소리를 멈춘다.
export function stopSceneSpeech() {
  if (state.drag) {
    state.drag = null;
    state.refs?.stage?.classList.remove('dragging');
  }
  stopSpeech();
}

function buildUI(host) {
  host.innerHTML = '';
  const refs = {};

  // ---------------- 상단 바 : 배경 + 도구 ----------------
  const bgStrip = el('div', { class: 'scene-bg-strip', role: 'group', 'aria-label': '배경 선택' });
  refs.bgStrip = bgStrip;

  const undoBtn = el('button', { class: 'btn tiny ghost scene-undo', type: 'button', title: '실행 취소 (Ctrl+Z)' }, ['↶ 실행 취소']);
  const redoBtn = el('button', { class: 'btn tiny ghost scene-redo', type: 'button', title: '다시 실행 (Ctrl+Shift+Z)' }, ['↷ 다시 실행']);
  const resetBtn = el('button', { class: 'btn tiny soft-danger scene-clear', type: 'button' }, ['🧹 전체 초기화']);
  const saveBtn = el('button', { class: 'btn tiny primary scene-save', type: 'button' }, ['💾 장면 저장']);
  const loadBtn = el('button', { class: 'btn tiny ghost scene-load', type: 'button' }, ['📂 불러오기']);
  const pngBtn = el('button', { class: 'btn tiny ghost scene-png', type: 'button' }, ['🖼️ PNG 저장']);
  const sheetBtn = el('button', { class: 'btn tiny ghost scene-sheet-open', type: 'button' }, ['🖨️ 활동지 인쇄']);
  refs.undoBtn = undoBtn;
  refs.redoBtn = redoBtn;

  undoBtn.addEventListener('click', () => undo());
  redoBtn.addEventListener('click', () => redo());
  resetBtn.addEventListener('click', () => resetScene());
  saveBtn.addEventListener('click', () => openSaveModal());
  loadBtn.addEventListener('click', () => openSaveModal({ focusList: true }));
  pngBtn.addEventListener('click', () => exportPng(pngBtn));
  sheetBtn.addEventListener('click', () => openSheetModal());

  const top = el('section', { class: 'panel scene-top', 'aria-label': '장면 꾸미기 도구' }, [
    el('div', { class: 'scene-top-bg' }, [
      el('span', { class: 'scene-top-label', html: '🏞️ 배경' }),
      bgStrip,
    ]),
    el('div', { class: 'scene-tools' }, [
      el('div', { class: 'scene-tool-group' }, [undoBtn, redoBtn, resetBtn]),
      el('div', { class: 'scene-tool-group' }, [saveBtn, loadBtn]),
      el('div', { class: 'scene-tool-group' }, [pngBtn, sheetBtn]),
    ]),
  ]);

  // ---------------- 무대 위 글자 숨김 바 ----------------
  // 치료사 설정 바를 접어 둔 채로 장면을 꾸며도 사물 이름(글자)을 바로 숨길 수 있게
  // 무대 바로 위에 항상 보이는 버튼을 둔다. 설정과는 같은 state.settings.showName 을 쓴다.
  const nameState = el('span', { class: 'scene-name-state' }, ['🏷️ 지금 사물 이름이 보여요']);
  const nameQuick = el('button', {
    class: 'btn tiny scene-name-quick is-on', type: 'button', 'aria-pressed': 'true',
    title: '사물 그림 아래 이름(글자)을 숨깁니다',
  }, ['🏷️ 글자 숨기기']);
  nameQuick.addEventListener('click', () => toggleShowName());
  refs.nameQuick = nameQuick;
  refs.nameState = nameState;

  const stageBar = el('div', { class: 'scene-stage-bar' }, [nameState, nameQuick]);

  // ---------------- 치료사 설정 바 ----------------
  const barBody = el('div', { class: 'learn-bar-body scene-bar-body' });
  const bar = el('section', { class: 'learn-bar panel scene-bar', 'aria-label': '장면 꾸미기 치료사 설정' }, [
    el('button', {
      class: 'learn-bar-head',
      type: 'button',
      'aria-expanded': 'true',
      onclick: () => {
        state.settings.barCollapsed = !state.settings.barCollapsed;
        persistSettings();
        applyBarState();
      },
    }, [
      el('span', { class: 'learn-bar-title', html: '🧑‍🏫 치료사 설정' }),
      el('span', { class: 'learn-bar-hint', html: '어휘명·음성·기본 크기·목표 어휘·아동 모드' }),
      el('span', { class: 'learn-bar-caret', html: '▾', 'aria-hidden': 'true' }),
    ]),
    barBody,
  ]);
  refs.bar = bar;
  refs.barBody = barBody;

  // 어휘명 표시
  const nameToggle = el('button', { class: 'btn tiny learn-toggle-name scene-toggle-name', type: 'button', 'aria-pressed': 'true' }, ['ON']);
  nameToggle.addEventListener('click', () => toggleShowName());
  refs.nameToggle = nameToggle;

  // 음성
  const ttsToggle = el('button', { class: 'btn tiny learn-toggle-tts scene-toggle-tts', type: 'button', 'aria-pressed': 'true' }, ['ON']);
  ttsToggle.addEventListener('click', () => {
    state.settings.tts = !state.settings.tts;
    persistSettings();
    renderSettings();
    if (!state.settings.tts) stopSpeech();
  });
  refs.ttsToggle = ttsToggle;

  const rateSelect = el('select', { class: 'select learn-rate scene-rate', 'aria-label': '음성 속도' });
  RATE_OPTIONS.forEach((o) => rateSelect.append(el('option', { value: String(o.value) }, [o.label])));
  rateSelect.addEventListener('change', () => {
    state.settings.rate = Number(rateSelect.value);
    persistSettings();
  });
  refs.rateSelect = rateSelect;

  // 기본 크기
  const sizeRow = el('div', { class: 'scene-size-row', role: 'group', 'aria-label': '사물 기본 크기' });
  const sizeButtons = CUT_SIZES.map((label) => {
    const btn = el('button', { class: 'learn-count scene-size', type: 'button', dataset: { size: label }, 'aria-pressed': 'false' }, [label]);
    btn.addEventListener('click', () => {
      state.settings.defaultSize = label;
      persistSettings();
      renderSettings();
    });
    sizeRow.append(btn);
    return btn;
  });
  refs.sizeButtons = sizeButtons;

  // 목표 어휘
  const goalOnlyBtn = el('button', { class: 'btn tiny ghost learn-goal-only scene-goal-only', type: 'button', 'aria-pressed': 'false' }, ['⭐ 목표 어휘만']);
  goalOnlyBtn.addEventListener('click', () => {
    state.filters.onlyGoals = !state.filters.onlyGoals;
    renderPalette();
    renderSettings();
    if (state.filters.onlyGoals && !state.goals.size) {
      toast('아직 목표 어휘가 없어요. 팔레트 카드의 ☆ 를 눌러 정해 주세요.', 'warn', 3200);
    }
  });
  refs.goalOnlyBtn = goalOnlyBtn;

  const goalCount = el('span', { class: 'learn-goal-count scene-goal-count' });
  refs.goalCount = goalCount;

  // 아동 모드
  const childToggle = el('button', { class: 'btn tiny ghost scene-child-toggle', type: 'button', 'aria-pressed': 'false' }, ['🧒 아동 모드 OFF']);
  childToggle.addEventListener('click', () => {
    state.settings.childMode = !state.settings.childMode;
    persistSettings();
    renderSettings();
    renderObjectBar();
    renderPalette();
    renderStage();
    if (state.settings.childMode) {
      toast('아동 모드 — 움직이기만 되고 크기·회전·삭제는 잠깁니다', 'ok', 2800);
    } else {
      toast('치료사 모드 — 모든 조작을 쓸 수 있어요', 'ok', 2200);
    }
  });
  refs.childToggle = childToggle;

  const allowRow = el('div', { class: 'scene-allow-row' });
  refs.allowRow = allowRow;
  const allowBoxes = {};
  const ALLOW_ITEMS = [
    ['add', '사물 추가'],
    ['size', '크기'],
    ['rotate', '회전·반전'],
    ['layer', '순서'],
    ['duplicate', '복제'],
    ['delete', '삭제'],
    ['state', '상태 그림'],
  ];
  ALLOW_ITEMS.forEach(([key, label]) => {
    const input = el('input', { type: 'checkbox' });
    input.addEventListener('change', () => {
      state.settings.allow[key] = input.checked;
      persistSettings();
      renderStage();
      renderObjectBar();
      renderPalette();
    });
    allowBoxes[key] = input;
    allowRow.append(el('label', { class: 'scene-allow-item' }, [input, el('span', { html: label })]));
  });
  refs.allowBoxes = allowBoxes;

  barBody.append(el('div', { class: 'learn-bar-grid scene-bar-grid' }, [
    el('div', { class: 'learn-field' }, [
      el('span', { class: 'field-label', html: '어휘명 표시' }),
      el('div', { class: 'learn-inline' }, [nameToggle, el('span', { class: 'field-hint', html: 'OFF = 이름 말하기' })]),
    ]),
    el('div', { class: 'learn-field' }, [
      el('span', { class: 'field-label', html: '🔊 음성' }),
      el('div', { class: 'learn-inline' }, [ttsToggle, rateSelect]),
    ]),
    el('div', { class: 'learn-field' }, [
      el('span', { class: 'field-label', html: '사물 기본 크기' }),
      el('div', { class: 'learn-inline' }, [sizeRow]),
    ]),
    el('div', { class: 'learn-field' }, [
      el('span', { class: 'field-label', html: '⭐ 목표 어휘' }),
      el('div', { class: 'learn-inline' }, [goalOnlyBtn, goalCount]),
    ]),
    el('div', { class: 'learn-field scene-field-child' }, [
      el('span', { class: 'field-label', html: '🧒 아동 모드 · 조작 제한' }),
      el('div', { class: 'learn-inline' }, [childToggle]),
      allowRow,
    ]),
  ]));

  // ---------------- 장면 캔버스 ----------------
  const bgImg = el('img', { class: 'scene-bg-img', alt: '장소 배경', draggable: 'false' });
  const layer = el('div', { class: 'scene-objects' });
  const hint = el('div', { class: 'scene-stage-hint' }, [
    el('div', { class: 'scene-stage-hint-card' }, [
      el('div', { class: 'scene-stage-hint-emoji', html: '🏠' }),
      el('div', { html: '오른쪽(아래) 팔레트에서 사물·인물을 눌러<br/>장면을 꾸며 보세요' }),
    ]),
  ]);
  const stage = el('div', {
    class: 'scene-stage', id: 'sceneStage', tabindex: '0',
    'aria-label': '장면 꾸미기 캔버스', 'aria-describedby': 'sceneStageHelp',
  }, [bgImg, layer, hint]);
  refs.stage = stage;
  refs.bgImg = bgImg;
  refs.layer = layer;
  refs.hint = hint;

  const stageStatus = el('div', { class: 'scene-stage-status' });
  const stageHelp = el('p', { class: 'field-hint scene-stage-help', id: 'sceneStageHelp', html: '사물을 끌어 옮기고, 모서리 동그라미를 끌어 크기를 바꾸고, 위의 <b>×</b> 로 바로 지울 수 있어요. 아래 조작 바에서 회전·순서·잠금도 바꿀 수 있고, 같은 사물을 여러 개 놓을 수 있어요.' });

  // ---------------- 사물 조작 바 ----------------
  const objLabel = el('div', { class: 'scene-obj-label' });
  const objBarBody = el('div', { class: 'scene-obj-actions' });
  const statesHost = el('div', { class: 'scene-states' });
  const objBar = el('section', { class: 'panel scene-obj-bar', 'aria-label': '선택한 사물 조작' }, [
    el('div', { class: 'scene-obj-head' }, [
      objLabel,
      statesHost,
    ]),
    objBarBody,
  ]);
  refs.objBar = objBar;
  refs.objLabel = objLabel;
  refs.objActions = objBarBody;
  refs.states = statesHost;

  const ACTIONS = [
    { act: 'size-down', label: '➖ 작게', cap: 'size', title: '크기 줄이기' },
    { act: 'size-up', label: '➕ 크게', cap: 'size', title: '크기 키우기' },
    { act: 'flip', label: '↔️ 좌우반전', cap: 'rotate' },
    { act: 'rot-left', label: '↺ 왼쪽', cap: 'rotate', title: '15° 왼쪽 회전' },
    { act: 'rot-right', label: '↻ 오른쪽', cap: 'rotate', title: '15° 오른쪽 회전' },
    { act: 'front', label: '⬆️ 맨 앞', cap: 'layer' },
    { act: 'forward', label: '▲ 앞으로', cap: 'layer' },
    { act: 'backward', label: '▼ 뒤로', cap: 'layer' },
    { act: 'back', label: '⬇️ 맨 뒤', cap: 'layer' },
    { act: 'duplicate', label: '⧉ 복제', cap: 'duplicate' },
    { act: 'lock', label: '🔒 잠금', cap: 'lock' },
    { act: 'delete', label: '🗑️ 삭제', cap: 'delete' },
  ];
  const actionButtons = {};
  ACTIONS.forEach(({ act, label, title }) => {
    const btn = el('button', {
      class: `btn tiny ghost scene-act scene-act-${act}`, type: 'button', dataset: { act }, title: title || label,
    }, [label]);
    btn.addEventListener('click', () => runAction(act));
    actionButtons[act] = btn;
    objBarBody.append(btn);
  });
  refs.actionButtons = actionButtons;

  // ---------------- 팔레트 ----------------
  const search = el('input', { class: 'input', type: 'search', placeholder: '사물·인물 이름으로 찾기 (예: 사과)', 'aria-label': '사물 검색' });
  search.addEventListener('input', () => {
    state.filters.q = search.value;
    renderPalette();
  });
  refs.search = search;

  const posRow = el('div', { class: 'learn-pos-row scene-pos-row', role: 'group', 'aria-label': '품사 선택' });
  const posButtons = [{ value: '', label: '전체' }, ...POS_LIST.map((p) => ({ value: p, label: p }))].map((opt) => {
    const btn = el('button', {
      class: 'learn-pos scene-pos' + (state.filters.pos === opt.value ? ' active' : ''),
      type: 'button', dataset: { pos: opt.value }, 'aria-pressed': String(state.filters.pos === opt.value),
    }, [opt.label]);
    btn.addEventListener('click', () => {
      state.filters.pos = opt.value;
      state.filters.category = '';
      renderPalette();
    });
    posRow.append(btn);
    return btn;
  });
  refs.posButtons = posButtons;

  const catSelect = el('select', { class: 'select scene-cat', 'aria-label': '의미 범주 선택' });
  catSelect.addEventListener('change', () => {
    state.filters.category = catSelect.value;
    renderPalette();
  });
  refs.catSelect = catSelect;

  const placeSelect = el('select', { class: 'select scene-place', 'aria-label': '장소 선택' });
  placeSelect.append(el('option', { value: '' }, ['장소 전체']));
  PLACES.forEach((p) => placeSelect.append(el('option', { value: p }, [p])));
  placeSelect.addEventListener('change', () => {
    state.filters.place = placeSelect.value;
    renderPalette();
  });
  refs.placeSelect = placeSelect;

  const resetFilters = el('button', { class: 'btn tiny ghost scene-filter-reset', type: 'button' }, ['필터 초기화']);
  resetFilters.addEventListener('click', () => {
    state.filters = { q: '', pos: '', category: '', place: '', onlyGoals: false };
    search.value = '';
    renderPalette();
    renderSettings();
  });

  const paletteCount = el('div', { class: 'scene-palette-count' });
  const grid = el('div', { class: 'scene-grid', role: 'list', 'aria-label': '사물·인물 그림' });
  refs.grid = grid;
  refs.paletteCount = paletteCount;

  const palette = el('aside', { class: 'panel scene-side', 'aria-label': '사물·인물 팔레트' }, [
    el('div', { class: 'scene-side-head' }, [
      el('div', { class: 'panel-title', html: '🧺 사물 · 인물' }),
      el('span', { class: 'panel-note scene-tap-note', html: '누르면 바로 놓여요' }),
    ]),
    el('div', { class: 'scene-search-box search-box' }, [el('span', { class: 'ico', html: '🔎' }), search]),
    posRow,
    el('div', { class: 'scene-filters' }, [catSelect, placeSelect, resetFilters]),
    paletteCount,
    grid,
  ]);

  const main = el('div', { class: 'scene-main' }, [
    el('div', { class: 'scene-left' }, [
      stageBar,
      el('div', { class: 'scene-stage-wrap' }, [stage, el('div', { class: 'scene-under-stage' }, [stageStatus, stageHelp])]),
      objBar,
    ]),
    palette,
  ]);

  host.append(
    el('div', { class: 'page-head scene-head' }, [
      el('div', {}, [
        el('h1', { class: 'page-title', html: '<span class="emoji">②</span> 장면 꾸미기' }),
        el('p', { class: 'page-sub', html: '주방 배경 위에 사물과 인물을 자유롭게 놓고 옮기며 장면을 구성합니다. 완성한 장면은 이미지로 저장하거나 활동지로 인쇄해 수업에 씁니다.' }),
      ]),
      el('div', { class: 'page-head-actions' }, [
        el('button', { class: 'btn ghost', type: 'button', onclick: () => document.querySelector('#nav .tab[data-view="admin"]')?.click() }, ['⚙️ 관리자에서 자료 고치기']),
      ]),
    ]),
    top,
    bar,
    main,
  );

  state.refs = {
    ...refs,
    stageStatus,
    stageHelp,
  };

  wireStage();
  applyBarState();
}

/* ------------------------------------------------------------------ */
/* 렌더                                                                */
/* ------------------------------------------------------------------ */

function renderAll() {
  renderBackgrounds();
  renderStage();
  renderPalette();
  renderSettings();
  renderObjectBar();
  renderHistoryButtons();
}

function renderBackgrounds() {
  const strip = state.refs?.bgStrip;
  if (!strip) return;
  strip.innerHTML = '';
  const list = store.backgrounds;
  if (!list.length) {
    strip.append(el('span', { class: 'field-hint', html: '등록된 배경이 없어요 — 관리자 → 배경 관리에서 추가해 주세요.' }));
    return;
  }
  list.forEach((bg) => {
    const active = bg.id === state.bgId;
    const btn = el('button', {
      class: 'scene-bg-chip' + (active ? ' active' : ''),
      type: 'button',
      dataset: { bgId: bg.id },
      'aria-pressed': String(active),
      title: bg.name,
    }, [
      el('span', { class: 'scene-bg-thumb' }, [
        bg.image?.dataUrl ? el('img', { src: bg.image.dataUrl, alt: '', draggable: 'false' }) : el('span', { class: 'scene-bg-none', html: '🏞️' }),
      ]),
      el('span', { class: 'scene-bg-name', html: esc(bg.name) }),
    ]);
    btn.addEventListener('click', () => {
      if (state.bgId === bg.id) return;
      pushHistory();
      state.bgId = bg.id;
      persistSettings();
      renderBackgrounds();
      renderStage();
    });
    strip.append(btn);
  });
}

function renderStage() {
  const refs = state.refs;
  if (!refs) return;
  const bg = currentBackground();
  if (bg?.image?.dataUrl) {
    refs.bgImg.src = bg.image.dataUrl;
    refs.bgImg.style.visibility = 'visible';
  } else {
    refs.bgImg.removeAttribute('src');
    refs.bgImg.style.visibility = 'hidden';
  }
  refs.layer.innerHTML = '';
  state.objects.forEach((obj, index) => refs.layer.append(objectEl(obj, index)));
  const empty = state.objects.length === 0;
  refs.stage.classList.toggle('is-empty', empty);
  refs.stage.classList.toggle('has-selection', Boolean(selectedObject()));
  refs.hint.style.display = empty && !state.pendingUid ? '' : 'none';
  refs.stageStatus.innerHTML = `배경 <b>${esc(bg ? bg.name : '없음')}</b> · 사물 <b>${state.objects.length}</b>개${state.pendingUid ? ' · <span class="scene-placing">화면을 눌러 놓는 중…</span>' : ''}`;
  renderObjectBar();
}

function objectEl(obj, index) {
  const word = wordById(obj.wordId);
  const selected = obj.uid === state.selectedUid;
  const src = imageFor(obj);
  const box = artBox(src) || FULL_BOX;
  const wrap = el('div', {
    class: 'scene-obj' + (selected ? ' selected' : '') + (obj.locked ? ' locked' : ''),
    dataset: { uid: obj.uid, wordId: obj.wordId, state: obj.state || '' },
    role: 'button',
    tabindex: '0',
    'aria-label': `${labelFor(obj) || '사물'} ${selected ? '(선택됨)' : ''}`,
    style: `left:${(obj.x * 100).toFixed(3)}%; top:${(obj.y * 100).toFixed(3)}%; width:${(obj.size * 100).toFixed(3)}%; z-index:${index + 1}; transform: translate(-50%, -50%) rotate(${obj.rot}deg);`,
  });
  wrap.append(el('img', {
    class: 'scene-obj-img',
    src,
    alt: '',
    draggable: 'false',
    style: `transform: scaleX(${obj.flip ? -1 : 1});`,
  }));

  // 선택 테두리·집기 영역은 그림의 실제 잉크 영역(box)에 맞춰 그린다.
  const frame = el('div', { class: 'scene-obj-frame', style: frameStyle(box) });
  if (state.settings.showName) {
    frame.append(el('span', { class: 'scene-obj-name', html: esc(labelFor(obj)) }));
  }
  if (selected) {
    if (!obj.locked && can('size')) {
      RESIZE_CORNERS.forEach((corner) => {
        frame.append(el('span', {
          class: `scene-handle scene-handle-${corner}`,
          dataset: { corner },
          'aria-hidden': 'true',
        }));
      });
    }
    if (!obj.locked && can('delete')) {
      const del = el('button', {
        class: 'scene-obj-del', type: 'button',
        title: '이 사물 지우기', 'aria-label': `${labelFor(obj) || '사물'} 지우기`,
      }, ['×']);
      del.addEventListener('pointerdown', (event) => event.stopPropagation());
      del.addEventListener('click', (event) => {
        event.stopPropagation();
        runAction('delete');
        toast('사물을 지웠어요 — 실행 취소(↶)로 되돌릴 수 있어요', 'ok', 2200);
      });
      frame.append(del);
      if (toolbarNeedsFlip(obj, box)) frame.classList.add('flip-toolbar');
    }
  }
  wrap.append(frame);
  if (obj.locked) wrap.append(el('span', { class: 'scene-obj-lock', html: '🔒', 'aria-hidden': 'true' }));

  // 그림을 처음 재는 중이면, 잰 뒤에 테두리를 그림에 맞춰 다시 맞춘다.
  if (!artBox(src)) {
    measureArtBox(src).then((measured) => {
      if (!measured || !frame.isConnected) return;
      frame.setAttribute('style', frameStyle(measured));
      if (selected && frame.classList.contains('flip-toolbar') !== toolbarNeedsFlip(obj, measured)) {
        frame.classList.toggle('flip-toolbar', toolbarNeedsFlip(obj, measured));
      }
    });
  }
  return wrap;
}

function frameStyle(box) {
  return `left:${(box.x * 100).toFixed(3)}%; top:${(box.y * 100).toFixed(3)}%;`
    + ` width:${(box.w * 100).toFixed(3)}%; height:${(box.h * 100).toFixed(3)}%;`;
}

// 그림 위쪽에 × 버튼 자리가 없으면 아래쪽에 붙인다.
// (무대는 3:2 비율이라 사물 높이는 size × 1.5 만큼의 세로 비율을 차지한다)
function toolbarNeedsFlip(obj, box) {
  const frameTop = obj.y - 0.75 * obj.size + box.y * 1.5 * obj.size;
  return frameTop < 0.09;
}

function renderHistoryButtons() {
  const { undoBtn, redoBtn } = state.refs || {};
  if (undoBtn) undoBtn.disabled = state.undo.length === 0;
  if (redoBtn) redoBtn.disabled = state.redo.length === 0;
}

// 사물 이름(글자) 표시를 뒤집고 저장한다. 치료사 설정의 토글과 무대 위 버튼이 함께 쓴다.
function toggleShowName() {
  state.settings.showName = !state.settings.showName;
  persistSettings();
  renderStage();
  renderPalette();
  renderSettings();
  toast(state.settings.showName ? '사물 이름을 보여 줍니다' : '사물 이름을 숨겼어요 — 이름 말하기 활동에 좋아요', 'ok', 1900);
}

function renderSettings() {
  const refs = state.refs;
  if (!refs) return;
  const s = state.settings;
  refs.nameToggle.textContent = s.showName ? 'ON' : 'OFF';
  refs.nameToggle.setAttribute('aria-pressed', String(s.showName));
  refs.nameToggle.classList.toggle('is-on', s.showName);
  if (refs.nameQuick) {
    refs.nameQuick.textContent = s.showName ? '🏷️ 글자 숨기기' : '🏷️ 글자 보이기';
    refs.nameQuick.setAttribute('aria-pressed', String(s.showName));
    refs.nameQuick.classList.toggle('is-on', s.showName);
    refs.nameQuick.title = s.showName ? '사물 그림 아래 이름(글자)을 숨깁니다' : '사물 그림 아래 이름(글자)을 다시 보여 줍니다';
  }
  if (refs.nameState) {
    refs.nameState.textContent = s.showName ? '🏷️ 지금 사물 이름이 보여요' : '🏷️ 지금 사물 이름을 숨겼어요';
  }
  refs.ttsToggle.textContent = s.tts ? 'ON' : 'OFF';
  refs.ttsToggle.setAttribute('aria-pressed', String(s.tts));
  refs.ttsToggle.classList.toggle('is-on', s.tts);
  refs.rateSelect.value = String(s.rate);
  refs.rateSelect.disabled = !s.tts;
  refs.sizeButtons.forEach((btn) => {
    const on = btn.dataset.size === s.defaultSize;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  refs.goalOnlyBtn.setAttribute('aria-pressed', String(state.filters.onlyGoals));
  refs.goalOnlyBtn.classList.toggle('is-on', state.filters.onlyGoals);
  refs.goalCount.textContent = `목표 ${state.goals.size}개`;
  refs.childToggle.textContent = s.childMode ? '🧒 아동 모드 ON' : '🧒 아동 모드 OFF';
  refs.childToggle.setAttribute('aria-pressed', String(s.childMode));
  refs.childToggle.classList.toggle('is-on', s.childMode);
  Object.entries(refs.allowBoxes).forEach(([key, box]) => {
    box.checked = Boolean(s.allow?.[key]);
  });
  // 조작 제한 항목은 아동 모드일 때만 펼쳐 보여 준다.
  refs.allowRow.hidden = !s.childMode;
  refs.bar.dataset.childMode = String(s.childMode);
  applyBarState();
}

function applyBarState() {
  const { bar, barBody } = state.refs || {};
  if (!bar || !barBody) return;
  const collapsed = state.settings.barCollapsed;
  bar.classList.toggle('collapsed', collapsed);
  barBody.hidden = collapsed;
  const head = bar.querySelector('.learn-bar-head');
  if (head) head.setAttribute('aria-expanded', String(!collapsed));
}

function renderObjectBar() {
  const refs = state.refs;
  if (!refs?.objBar) return;
  const obj = selectedObject();
  const word = obj ? wordById(obj.wordId) : null;
  refs.objBar.classList.toggle('is-empty', !obj);
  refs.objLabel.innerHTML = obj
    ? `<span class="scene-obj-chip">${esc(labelFor(obj))}</span><span class="scene-obj-meta">크기 ${Math.round(obj.size * 100)}% · ${obj.rot}°${obj.flip ? ' · 반전' : ''}${obj.locked ? ' · 잠금' : ''}</span>`
    : '<span class="scene-obj-meta">사물을 눌러 선택하면 조작 도구가 켜져요</span>';
  const lockBtn = refs.actionButtons.lock;
  if (lockBtn) lockBtn.innerHTML = obj?.locked ? '🔓 잠금 풀기' : '🔒 잠금';
  Object.entries(refs.actionButtons).forEach(([act, btn]) => {
    let disabled = !obj;
    if (obj) {
      if (act === 'lock') disabled = false;
      else if (act === 'delete') disabled = !can('delete');
      else if (act === 'duplicate') disabled = !can('duplicate');
      else if (['front', 'forward', 'backward', 'back'].includes(act)) disabled = !can('layer');
      else if (['size-up', 'size-down'].includes(act)) disabled = !can('size');
      else if (['flip', 'rot-left', 'rot-right'].includes(act)) disabled = !can('rotate');
      if (obj.locked && act !== 'lock') disabled = true;
    }
    btn.disabled = disabled;
  });

  // 상태별 그림 전환
  refs.states.innerHTML = '';
  const states = Object.keys(word?.images?.states || {});
  if (obj && word && states.length) {
    refs.states.append(el('span', { class: 'scene-states-label', html: '상태 그림' }));
    [{ key: '', label: '기본' }, ...states.map((st) => ({ key: st, label: stateLabel(word.word, st) }))].forEach(({ key, label }) => {
      const btn = el('button', {
        class: 'chip small scene-state' + ((obj.state || '') === key ? ' active' : ''),
        type: 'button',
        dataset: { state: key },
        'aria-pressed': String((obj.state || '') === key),
        disabled: !can('state') || obj.locked ? 'disabled' : null,
      }, [label]);
      btn.addEventListener('click', () => {
        if (!can('state')) return;
        pushHistory();
        obj.state = key;
        renderStage();
        // 상태 그림도 흰 배경이면 오려낸 뒤 다시 그린다.
        const base = rawImageFor(obj);
        if (!cutCache.has(base)) cutout(base).then(() => measureArtBox(imageFor(obj))).then(() => { if (state.mounted) renderStage(); });
        if (state.settings.tts) {
          const line = key ? stateLabel(word.word, key) : word.word;
          speakLine(line, { wordId: word.id, rate: state.settings.rate });
        }
      });
      refs.states.append(btn);
    });
  }
}

/* ------------------------------------------------------------------ */
/* 팔레트                                                              */
/* ------------------------------------------------------------------ */

function categoryOptions() {
  const source = state.filters.pos
    ? (store.categories[state.filters.pos] || [])
    : Array.from(new Set(Object.values(store.categories || {}).flat()));
  return source.slice();
}

function filteredWords() {
  const q = normalize(state.filters.q);
  return store.words.filter((word) => {
    if (state.filters.pos && word.pos !== state.filters.pos) return false;
    if (state.filters.category && (word.category || UNCATEGORIZED) !== state.filters.category) return false;
    if (state.filters.place && !(word.places || []).includes(state.filters.place)) return false;
    if (state.filters.onlyGoals && !state.goals.has(word.id)) return false;
    if (q && !normalize(word.word).includes(q)) return false;
    return true;
  });
}

function renderPalette() {
  const refs = state.refs;
  if (!refs?.grid) return;

  refs.posButtons.forEach((btn) => {
    const on = btn.dataset.pos === state.filters.pos;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });

  const cats = categoryOptions();
  if (state.filters.category && !cats.includes(state.filters.category)) state.filters.category = '';
  refs.catSelect.innerHTML = '';
  refs.catSelect.append(el('option', { value: '' }, ['의미 범주 전체']));
  cats.forEach((c) => {
    const n = store.words.filter((w) => w.category === c && (!state.filters.pos || w.pos === state.filters.pos)).length;
    refs.catSelect.append(el('option', { value: c }, [`${c} (${n})`]));
  });
  refs.catSelect.value = state.filters.category;
  refs.placeSelect.value = state.filters.place;
  // 한글 조합 중에는 값을 다시 넣지 않는다 (조합이 끊기는 것을 막는다).
  if (refs.search.value !== state.filters.q) refs.search.value = state.filters.q;

  const list = filteredWords();
  refs.paletteCount.innerHTML = `놓을 수 있는 사물 <b>${list.length}</b>개${list.length !== store.words.length ? ` <span class="learn-muted">/ 전체 ${store.words.length}개</span>` : ''}`;

  refs.grid.innerHTML = '';
  if (!list.length) {
    refs.grid.append(el('div', { class: 'empty', style: 'grid-column:1/-1; padding:28px 12px' }, [
      el('span', { class: 'empty-emoji', html: '🔍' }),
      el('div', { html: state.filters.onlyGoals && !state.goals.size
        ? '아직 목표 어휘가 없어요.<br/><b>목표 어휘만</b>을 끄고 카드의 ☆ 를 눌러 정해 주세요.'
        : '조건에 맞는 사물이 없습니다.<br/><b>필터 초기화</b>로 다시 찾아보세요.' }),
    ]));
    return;
  }

  const frag = document.createDocumentFragment();
  list.forEach((word) => frag.append(paletteCard(word)));
  refs.grid.append(frag);

  // 아동 모드에서 추가가 꺼져 있으면 팔레트를 잠근 느낌으로 보여 준다.
  refs.grid.classList.toggle('is-locked', !can('add'));
}

function paletteCard(word) {
  const img = defaultImageUrl(word) || placeholderArt(word.word);
  const isGoal = state.goals.has(word.id);
  const card = el('div', {
    class: 'scene-card' + (state.settings.showName ? '' : ' no-name'),
    role: 'button',
    tabindex: '0',
    dataset: { wordId: word.id, word: word.word },
    'aria-label': `${word.word} 놓기`,
    title: `${word.word} — 눌러서 장면에 놓기`,
  }, [
    el('div', { class: 'scene-card-thumb' }, [el('img', { src: img, alt: state.settings.showName ? `${word.word} 그림` : '', loading: 'lazy', draggable: 'false' })]),
    state.settings.showName ? el('div', { class: 'scene-card-name' }, [word.word]) : null,
    el('span', { class: 'scene-card-add', html: '＋', 'aria-hidden': 'true' }),
  ].filter(Boolean));

  const star = el('button', {
    class: 'learn-star scene-card-star' + (isGoal ? ' on' : ''),
    type: 'button',
    'aria-pressed': String(isGoal),
    'aria-label': `${word.word} 목표 어휘 ${isGoal ? '해제' : '지정'}`,
    title: isGoal ? '목표 어휘 해제' : '목표 어휘로 정하기',
  }, [isGoal ? '★' : '☆']);
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGoal(word.id);
  });
  card.append(star);

  const add = () => addObject(word);
  card.addEventListener('click', add);
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(); }
  });
  return card;
}

function toggleGoal(wordId) {
  if (state.goals.has(wordId)) state.goals.delete(wordId);
  else state.goals.add(wordId);
  writeGoals([...state.goals]);
  persistSettings();
  const word = wordById(wordId);
  toast(state.goals.has(wordId) ? `⭐ ${word?.word || '어휘'}를 목표 어휘로 정했어요` : `${word?.word || '어휘'} 목표 어휘를 풀었어요`, 'ok', 1800);
  renderPalette();
  renderSettings();
}

/* ------------------------------------------------------------------ */
/* 사물 추가 · 조작                                                     */
/* ------------------------------------------------------------------ */

function pushHistory() {
  state.undo.push({
    bgId: state.bgId,
    objects: state.objects.map((o) => ({ ...o })),
    selectedUid: state.selectedUid,
  });
  if (state.undo.length > 60) state.undo.shift();
  state.redo = [];
  renderHistoryButtons();
}

function applySnapshot(snap) {
  state.bgId = snap.bgId;
  state.objects = (snap.objects || []).map((o) => ({ ...o }));
  state.selectedUid = snap.selectedUid && state.objects.some((o) => o.uid === snap.selectedUid) ? snap.selectedUid : null;
  state.pendingUid = null;
  renderBackgrounds();
  renderStage();
}

function undo() {
  if (!state.undo.length) return;
  state.redo.push({
    bgId: state.bgId,
    objects: state.objects.map((o) => ({ ...o })),
    selectedUid: state.selectedUid,
  });
  applySnapshot(state.undo.pop());
  renderHistoryButtons();
  toast('되돌렸어요', 'ok', 1200);
}

function redo() {
  if (!state.redo.length) return;
  state.undo.push({
    bgId: state.bgId,
    objects: state.objects.map((o) => ({ ...o })),
    selectedUid: state.selectedUid,
  });
  applySnapshot(state.redo.pop());
  renderHistoryButtons();
  toast('다시 적용했어요', 'ok', 1200);
}

function addObject(word) {
  if (!can('add')) {
    toast('아동 모드에서 사물 추가가 꺼져 있어요', 'warn', 2200);
    return null;
  }
  // 흰 배경 그림은 먼저 오려내고 놓는다 (놓은 뒤 흰 사각형이 보이지 않게).
  const rawSrc = rawImageFor({ wordId: word.id, state: '' });
  if (!cutCache.has(rawSrc)) {
    cutout(rawSrc).then(() => measureArtBox(imageFor({ wordId: word.id, state: '' }))).then(() => renderStage());
  } else {
    measureArtBox(imageFor({ wordId: word.id, state: '' })).then(() => renderStage());
  }
  pushHistory();
  const size = SIZE_PRESETS[state.settings.defaultSize] || SIZE_PRESETS['중'];
  const [sx, sy] = SPOTS[state.objects.length % SPOTS.length];
  const obj = {
    uid: uid('obj'),
    wordId: word.id,
    state: '',
    x: clamp(sx + (Math.random() - 0.5) * 0.02, 0.08, 0.92),
    y: clamp(sy + (Math.random() - 0.5) * 0.02, 0.08, 0.92),
    size,
    rot: 0,
    flip: false,
    locked: false,
  };
  state.objects.push(obj);
  state.selectedUid = obj.uid;
  state.pendingUid = obj.uid;
  renderStage();
  if (state.settings.tts) speakLine(word.word, { wordId: word.id, rate: state.settings.rate });
  if (!state.hinted) {
    state.hinted = true;
    toast('화면의 원하는 곳을 누르면 그 자리에 놓여요', 'ok', 2400);
  }
  return obj;
}

function selectObject(uidValue) {
  if (state.selectedUid === uidValue) return;
  state.selectedUid = uidValue;
  if (uidValue) state.pendingUid = null;
  renderStage();
}

function deselect() {
  if (!state.selectedUid && !state.pendingUid) return;
  state.selectedUid = null;
  state.pendingUid = null;
  renderStage();
}

function runAction(act) {
  const obj = selectedObject();
  if (!obj) return;
  if (obj.locked && act !== 'lock') {
    toast('잠긴 사물이에요. 🔓 잠금 풀기로 먼저 풀어 주세요.', 'warn', 2200);
    return;
  }
  const index = state.objects.indexOf(obj);
  switch (act) {
    case 'size-up':
    case 'size-down': {
      if (!can('size')) return;
      pushHistory();
      const factor = act === 'size-up' ? 1.15 : 1 / 1.15;
      obj.size = clamp(obj.size * factor, 0.04, 0.9);
      break;
    }
    case 'flip':
      if (!can('rotate')) return;
      pushHistory();
      obj.flip = !obj.flip;
      break;
    case 'rot-left':
    case 'rot-right':
      if (!can('rotate')) return;
      pushHistory();
      obj.rot = ((obj.rot + (act === 'rot-left' ? -15 : 15)) % 360 + 360) % 360;
      break;
    case 'front':
    case 'back':
    case 'forward':
    case 'backward': {
      if (!can('layer')) return;
      pushHistory();
      state.objects.splice(index, 1);
      if (act === 'front') state.objects.push(obj);
      else if (act === 'back') state.objects.unshift(obj);
      else if (act === 'forward') state.objects.splice(Math.min(index + 1, state.objects.length), 0, obj);
      else state.objects.splice(Math.max(index - 1, 0), 0, obj);
      break;
    }
    case 'duplicate':
      if (!can('duplicate')) return;
      pushHistory();
      {
        const copy = { ...obj, uid: uid('obj'), x: clamp(obj.x + 0.04, 0.04, 0.96), y: clamp(obj.y + 0.04, 0.04, 0.96), locked: false };
        state.objects.push(copy);
        state.selectedUid = copy.uid;
        state.pendingUid = null;
      }
      break;
    case 'lock':
      pushHistory();
      obj.locked = !obj.locked;
      toast(obj.locked ? '사물을 잠갔어요 — 위치가 고정됩니다' : '잠금을 풀었어요', 'ok', 1800);
      break;
    case 'delete':
      if (!can('delete')) return;
      pushHistory();
      state.objects.splice(index, 1);
      state.selectedUid = null;
      break;
    default:
      return;
  }
  renderStage();
}

async function resetScene() {
  if (!state.objects.length && !state.bgId) return;
  const ok = await confirmDialog({
    title: '장면을 비울까요?',
    message: `지금 놓은 사물 ${state.objects.length}개가 모두 사라집니다. 저장하지 않은 장면은 되돌릴 수 없지만, 바로 <b>실행 취소</b>로 되돌릴 수 있어요.`,
    confirmText: '전체 초기화',
    danger: true,
  });
  if (!ok) return;
  pushHistory();
  state.objects = [];
  state.selectedUid = null;
  state.pendingUid = null;
  state.currentSceneId = null;
  state.currentSceneName = '';
  renderStage();
  toast('장면을 비웠어요 — 실행 취소로 되돌릴 수 있어요', 'ok', 2400);
}

/* ------------------------------------------------------------------ */
/* 캔버스 조작 (마우스 · 터치)                                          */
/* ------------------------------------------------------------------ */

function pointToNorm(event) {
  const rect = state.refs.stage.getBoundingClientRect();
  return {
    x: clamp((event.clientX - rect.left) / rect.width, 0.02, 0.98),
    y: clamp((event.clientY - rect.top) / rect.height, 0.02, 0.98),
  };
}

function updateObjectMeta() {
  const obj = selectedObject();
  const meta = state.refs?.objLabel?.querySelector('.scene-obj-meta');
  if (!obj || !meta) return;
  meta.textContent = `크기 ${Math.round(obj.size * 100)}% · ${obj.rot}°${obj.flip ? ' · 반전' : ''}${obj.locked ? ' · 잠금' : ''}`;
}

function wireStage() {
  const stage = state.refs.stage;

  stage.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button > 0) return;
    // × 삭제 버튼은 버튼이 직접 처리한다 (끌기 시작 금지)
    if (event.target.closest?.('.scene-obj-del')) return;

    // 모서리 핸들을 잡으면 이동이 아니라 크기 조절
    const handle = event.target.closest?.('.scene-handle');
    if (handle) {
      const host = handle.closest('.scene-obj');
      const target = host ? state.objects.find((o) => o.uid === host.dataset.uid) : null;
      if (!target || target.locked || !can('size')) return;
      const rect = stage.getBoundingClientRect();
      const centerX = rect.left + target.x * rect.width;
      const centerY = rect.top + target.y * rect.height;
      state.drag = null;
      state.resize = {
        uid: target.uid,
        startDist: Math.max(8, Math.hypot(event.clientX - centerX, event.clientY - centerY)),
        startSize: target.size,
        pushed: false,
      };
      try { stage.setPointerCapture(event.pointerId); } catch { /* 지원하지 않는 브라우저 */ }
      stage.classList.add('resizing');
      event.preventDefault();
      return;
    }

    const node = event.target.closest?.('.scene-obj');
    const point = pointToNorm(event);

    if (node) {
      const obj = state.objects.find((o) => o.uid === node.dataset.uid);
      if (!obj) return;
      const already = state.selectedUid === obj.uid;
      // 손으로 잡는 순간 '놓을 자리 고르기'는 끝난 것으로 본다.
      state.pendingUid = null;
      if (!already) selectObject(obj.uid);
      if (!can('move') || obj.locked) {
        if (obj.locked) toast('잠긴 사물이에요 — 🔓 잠금을 풀면 움직일 수 있어요', 'warn', 1900);
        return;
      }
      state.drag = {
        uid: obj.uid, startX: event.clientX, startY: event.clientY,
        originX: obj.x, originY: obj.y, moved: false, pushed: false,
        pointStart: point, tapped: already,
      };
      try { stage.setPointerCapture(event.pointerId); } catch { /* 지원하지 않는 브라우저 */ }
      stage.classList.add('dragging');
      event.preventDefault();
      return;
    }

    // 빈 곳 — 팔레트에서 막 놓은 사물이 있으면 그 자리로 옮긴다.
    if (state.pendingUid) {
      placePending(point);
      return;
    }
    deselect();
  });

  stage.addEventListener('pointermove', (event) => {
    const resize = state.resize;
    if (resize) {
      const rect = stage.getBoundingClientRect();
      const obj = state.objects.find((o) => o.uid === resize.uid);
      if (!obj) return;
      const centerX = rect.left + obj.x * rect.width;
      const centerY = rect.top + obj.y * rect.height;
      const dist = Math.hypot(event.clientX - centerX, event.clientY - centerY);
      // 가운데를 향해 다가가면 줄어들고, 멀어지면 커진다. 그림은 가운데를 기준으로 자란다.
      if (!resize.pushed && Math.abs(dist - resize.startDist) < 3) return;
      if (!resize.pushed) {
        pushHistory();
        resize.pushed = true;
      }
      obj.size = clamp(resize.startSize * (dist / resize.startDist), MIN_SIZE, MAX_SIZE);
      const node = state.refs.layer.querySelector(`.scene-obj[data-uid="${obj.uid}"]`);
      if (node) node.style.width = `${(obj.size * 100).toFixed(3)}%`;
      updateObjectMeta();
      return;
    }

    const drag = state.drag;
    if (!drag) return;
    const rect = stage.getBoundingClientRect();
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      state.pendingUid = null;
      if (!drag.pushed) { pushHistory(); drag.pushed = true; }
    }
    const obj = state.objects.find((o) => o.uid === drag.uid);
    if (!obj) return;
    obj.x = clamp(drag.originX + dx / rect.width, 0.02, 0.98);
    obj.y = clamp(drag.originY + dy / rect.height, 0.02, 0.98);
    const node = state.refs.layer.querySelector(`.scene-obj[data-uid="${drag.uid}"]`);
    if (node) {
      node.style.left = `${(obj.x * 100).toFixed(3)}%`;
      node.style.top = `${(obj.y * 100).toFixed(3)}%`;
    }
    updateStatusLine();
  });

  const endDrag = (event) => {
    const resize = state.resize;
    if (resize) {
      state.resize = null;
      stage.classList.remove('resizing');
      try { stage.releasePointerCapture(event.pointerId); } catch { /* 이미 해제됨 */ }
      if (resize.pushed) {
        updateStatusLine();
        renderObjectBar();
      }
      return;
    }
    const drag = state.drag;
    if (!drag) return;
    state.drag = null;
    stage.classList.remove('dragging');
    try { stage.releasePointerCapture(event.pointerId); } catch { /* 이미 해제됨 */ }
    const obj = state.objects.find((o) => o.uid === drag.uid);
    if (!drag.moved && obj) {
      // 누르기만 한 경우 — 이름을 들려주고 조작 바를 연다.
      if (state.settings.tts) {
        const word = wordById(obj.wordId);
        if (word) speakLine(labelFor(obj), { wordId: word.id, rate: state.settings.rate });
      }
    } else if (obj) {
      updateStatusLine();
      renderObjectBar();
    }
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener('keydown', (event) => {
    const obj = selectedObject();
    if (!obj) return;
    const step = event.shiftKey ? 0.05 : 0.01;
    let handled = true;
    if (event.key === 'ArrowLeft') obj.x = clamp(obj.x - step, 0.02, 0.98);
    else if (event.key === 'ArrowRight') obj.x = clamp(obj.x + step, 0.02, 0.98);
    else if (event.key === 'ArrowUp') obj.y = clamp(obj.y - step, 0.02, 0.98);
    else if (event.key === 'ArrowDown') obj.y = clamp(obj.y + step, 0.02, 0.98);
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (can('delete') && !obj.locked) runAction('delete');
      handled = true;
    } else handled = false;
    if (handled) {
      event.preventDefault();
      if (event.key.startsWith('Arrow')) {
        const node = state.refs.layer.querySelector(`.scene-obj[data-uid="${obj.uid}"]`);
        if (node) {
          node.style.left = `${(obj.x * 100).toFixed(3)}%`;
          node.style.top = `${(obj.y * 100).toFixed(3)}%`;
        }
        renderObjectBar();
      }
    }
  });

  // 키보드 실행 취소
  document.addEventListener('keydown', (event) => {
    if (!state.mounted) return;
    if (!document.querySelector('#view-scene.active')) return;
    const mod = event.metaKey || event.ctrlKey;
    if (!mod || event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
  });

}

function updateStatusLine() {
  const refs = state.refs;
  if (!refs) return;
  const bg = currentBackground();
  refs.stageStatus.innerHTML = `배경 <b>${esc(bg ? bg.name : '없음')}</b> · 사물 <b>${state.objects.length}</b>개`;
  refs.stage.dataset.objects = String(state.objects.length);
}

function placePending(point) {
  const obj = state.objects.find((o) => o.uid === state.pendingUid);
  if (!obj) { state.pendingUid = null; return; }
  obj.x = point.x;
  obj.y = point.y;
  state.pendingUid = null;
  state.selectedUid = obj.uid;
  renderStage();
  if (state.settings.tts) {
    const word = wordById(obj.wordId);
    if (word) speakLine(word.word, { wordId: word.id, rate: state.settings.rate });
  }
}

/* ------------------------------------------------------------------ */
/* 장면 합성 (PNG · 활동지)                                             */
/* ------------------------------------------------------------------ */

function drawCover(ctx, img, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

async function composeCanvas({ bgId = state.bgId, objects = state.objects, width = 1536 } = {}) {
  const height = Math.round(width / STAGE_RATIO);
  await warmImages(objects);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fdf9f3';
  ctx.fillRect(0, 0, width, height);

  const bg = store.backgrounds.find((b) => b.id === bgId) || store.backgrounds[0] || null;
  if (bg?.image?.dataUrl) {
    try {
      const img = await loadImage(bg.image.dataUrl);
      drawCover(ctx, img, width, height);
    } catch (err) {
      console.warn('배경을 합성하지 못했습니다', err);
    }
  }

  for (const obj of objects) {
    const word = wordById(obj.wordId);
    if (!word) continue;
    try {
      const img = await loadImage(imageFor(obj));
      const dw = obj.size * width;
      const ratio = (img.naturalHeight || 600) / (img.naturalWidth || 600);
      const dh = dw * ratio;
      ctx.save();
      ctx.translate(obj.x * width, obj.y * height);
      ctx.rotate((obj.rot * Math.PI) / 180);
      if (obj.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    } catch (err) {
      console.warn('사물을 합성하지 못했습니다', obj.wordId, err);
    }
  }
  return canvas;
}

async function sceneDataUrl(width = 1536) {
  const canvas = await composeCanvas({ width });
  return canvas.toDataURL('image/png');
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((blob) => resolve(blob), 'image/png');
    else resolve(null);
  });
}

async function exportPng(button) {
  const before = button.textContent;
  button.disabled = true;
  button.textContent = '만드는 중…';
  try {
    const canvas = await composeCanvas({ width: 1536 });
    const blob = await canvasToBlob(canvas);
    if (!blob) throw new Error('이미지를 만들 수 없습니다');
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: `어휘놀이터_장면_${stamp()}.png` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('장면을 PNG 이미지로 저장했어요 (1536 × 1024)', 'ok', 3000);
  } catch (err) {
    console.error(err);
    toast(`이미지를 만들지 못했습니다: ${err.message}`, 'error');
  } finally {
    button.disabled = false;
    button.textContent = before;
  }
}

/* ------------------------------------------------------------------ */
/* 저장 · 불러오기                                                      */
/* ------------------------------------------------------------------ */

function suggestName() {
  const bg = currentBackground();
  const base = bg ? bg.name.replace(/\s*\(.*?\)\s*/g, '').trim() : '장면';
  return `${base} 장면`;
}

function openSaveModal({ focusList = false } = {}) {
  const listHost = el('div', { class: 'scene-saved-list' });
  const nameInput = el('input', {
    class: 'input scene-save-name', type: 'text', maxlength: '40',
    value: state.currentSceneName || suggestName(),
    placeholder: '예: 과일 가게 놀이, 주방 정리하기',
  });
  const saveBtn = el('button', { class: 'btn primary scene-do-save', type: 'button' }, ['💾 이 장면 저장']);
  const overwriteBtn = el('button', { class: 'btn ghost scene-do-overwrite', type: 'button' }, ['↻ 덮어쓰기']);
  overwriteBtn.hidden = !state.currentSceneId;

  const footer = el('div', { class: 'modal-actions' }, [
    el('button', { class: 'btn ghost', type: 'button', onclick: () => api.close() }, ['닫기']),
    overwriteBtn,
    saveBtn,
  ]);

  const body = el('div', { class: 'scene-save-modal' }, [
    el('div', { class: 'scene-save-form' }, [
      el('label', { class: 'field-label', html: '장면 이름' }),
      el('div', { class: 'scene-save-row' }, [nameInput]),
      el('p', { class: 'field-hint', html: '수업 장면·활동 템플릿으로 저장해 두면 다음에 목록에서 바로 불러올 수 있어요. 저장한 장면은 이 기기와 JSON 백업에 함께 담깁니다.' }),
      state.currentSceneId ? el('p', { class: 'field-hint', html: `지금은 <b>${esc(state.currentSceneName)}</b> 장면을 이어서 고치는 중이에요.` }) : null,
    ].filter(Boolean)),
    el('div', { class: 'scene-save-list-head' }, [
      el('div', { class: 'panel-title', html: '📂 저장한 장면' }),
      el('span', { class: 'panel-note scene-saved-count', html: '' }),
    ]),
    listHost,
  ]);

  const api = openModal({
    title: '장면 저장 · 불러오기',
    subtitle: '이름을 붙여 저장하고, 목록에서 불러오거나 삭제할 수 있어요',
    body,
    footer,
    size: 'lg',
  });

  async function refreshList() {
    const scenes = await loadSavedScenes();
    const countHost = body.querySelector('.scene-saved-count');
    if (countHost) countHost.textContent = `${scenes.length}개`;
    listHost.innerHTML = '';
    if (!scenes.length) {
      listHost.append(el('div', { class: 'empty', style: 'padding:26px 16px' }, [
        el('span', { class: 'empty-emoji', html: '🗂️' }),
        el('div', { html: '저장한 장면이 아직 없어요.<br/>지금 장면을 이름 붙여 저장해 보세요.' }),
      ]));
      return;
    }
    scenes.forEach((scene) => {
      const bg = store.backgrounds.find((b) => b.id === scene.bgId);
      const item = el('div', { class: 'scene-saved-item' + (scene.id === state.currentSceneId ? ' current' : ''), dataset: { sceneId: scene.id } }, [
        el('div', { class: 'scene-saved-thumb' }, [el('img', { alt: '', src: '' })]),
        el('div', { class: 'scene-saved-body' }, [
          el('div', { class: 'scene-saved-name', html: esc(scene.name) }),
          el('div', { class: 'scene-saved-meta', html: `배경 ${esc(bg?.name || '없음')} · 사물 ${scene.objects.length}개 · ${formatDate(scene.updatedAt)}` }),
        ]),
        el('div', { class: 'scene-saved-actions' }, [
          el('button', { class: 'btn tiny primary scene-load-one', type: 'button' }, ['불러오기']),
          el('button', { class: 'btn tiny soft-danger scene-delete-one', type: 'button' }, ['삭제']),
        ]),
      ]);
      item.querySelector('.scene-load-one').addEventListener('click', () => loadScene(scene, api));
      item.querySelector('.scene-delete-one').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '저장한 장면을 삭제할까요?',
          message: `'${scene.name}' 장면이 목록에서 사라집니다. 되돌릴 수 없어요.`,
          confirmText: '삭제',
          danger: true,
        });
        if (!ok) return;
        await deleteSavedScene(scene.id);
        if (state.currentSceneId === scene.id) {
          state.currentSceneId = null;
          state.currentSceneName = '';
        }
        toast('저장한 장면을 삭제했어요', 'ok', 2000);
        await refreshList();
      });
      listHost.append(item);
      // 미리보기는 저장된 배경·사물로 작게 합성한다 (많아도 순서대로 하나씩).
      composeCanvas({ bgId: scene.bgId, objects: scene.objects, width: 300 })
        .then((canvas) => {
          const img = item.querySelector('.scene-saved-thumb img');
          if (img) img.src = canvas.toDataURL('image/png');
        })
        .catch(() => {});
    });
  }

  saveBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { toast('장면 이름을 먼저 적어 주세요', 'warn'); nameInput.focus(); return; }
    saveBtn.disabled = true;
    try {
      const record = await saveSavedScene({
        id: `scene_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name,
        bgId: state.bgId,
        objects: state.objects,
      });
      state.currentSceneId = record.id;
      state.currentSceneName = record.name;
      overwriteBtn.hidden = false;
      toast(`'${name}' 장면을 저장했어요`, 'ok', 2400);
      await refreshList();
    } catch (err) {
      console.error(err);
      toast(`장면을 저장하지 못했습니다: ${err.message}`, 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  overwriteBtn.addEventListener('click', async () => {
    if (!state.currentSceneId) return;
    const name = nameInput.value.trim() || state.currentSceneName;
    await saveSavedScene({
      id: state.currentSceneId,
      name,
      bgId: state.bgId,
      objects: state.objects,
    });
    state.currentSceneName = name;
    toast(`'${name}' 장면을 덮어썼어요`, 'ok', 2200);
    await refreshList();
  });

  refreshList();
  if (focusList) setTimeout(() => listHost.scrollIntoView({ block: 'nearest' }), 120);
  setTimeout(() => nameInput.focus({ preventScroll: true }), 80);
}

async function loadScene(scene, api) {
  pushHistory();
  state.bgId = scene.bgId || store.backgrounds[0]?.id || null;
  state.objects = scene.objects.map((o) => ({ ...o, uid: uid('obj') }));
  state.selectedUid = null;
  state.pendingUid = null;
  state.currentSceneId = scene.id;
  state.currentSceneName = scene.name;
  persistSettings();
  renderBackgrounds();
  await warmImages(state.objects);
  renderStage();
  api?.close();
  toast(`'${scene.name}' 장면을 불러왔어요`, 'ok', 2400);
}

/* ------------------------------------------------------------------ */
/* 활동지 인쇄                                                          */
/* ------------------------------------------------------------------ */

function uniqueSceneWords() {
  const seen = new Set();
  const out = [];
  state.objects.forEach((obj) => {
    if (seen.has(obj.wordId)) return;
    seen.add(obj.wordId);
    const word = wordById(obj.wordId);
    if (word) out.push(word);
  });
  return out;
}

function defaultQuestions() {
  const words = uniqueSceneWords();
  const people = words.filter((w) => w.category === '사람');
  const things = words.filter((w) => w.category !== '사람');
  const qs = ['장면에 무엇이 보이나요?'];
  if (things[0]) qs.push(`${things[0].word}은(는) 어디에 있나요?`);
  else qs.push('무엇이 어디에 있나요?');
  if (people[0]) qs.push(`${people[0].word}은(는) 무엇을 하고 있나요?`);
  else qs.push('누가 무엇을 하고 있나요?');
  qs.push('장면을 보고 문장으로 말해 보세요.');
  return qs;
}

function buildSheet(draft, sceneUrl, backgroundUrl) {
  const { type, title, showName, showDate, goalIds, questions, cutSize } = draft;
  const sheet = el('article', { class: `scene-sheet ${type === 1 ? 'sheet-landscape' : 'sheet-portrait'}`, dataset: { type: String(type) } });
  sheet.append(el('header', { class: 'scene-sheet-head' }, [
    el('h2', { class: 'scene-sheet-title', html: esc(title || '장면 꾸미기 활동') }),
    (showName || showDate) ? el('div', { class: 'scene-sheet-meta' }, [
      showName ? el('span', { class: 'sheet-name', html: '이름: <i></i>' }) : null,
      showDate ? el('span', { class: 'sheet-date', html: `날짜: ${new Date().toLocaleDateString('ko-KR')}` }) : null,
    ].filter(Boolean)) : null,
  ].filter(Boolean)));

  const body = el('div', { class: 'scene-sheet-body' });

  if (type === 1) {
    body.append(el('figure', { class: 'scene-sheet-figure' }, [
      el('img', { class: 'scene-sheet-scene', src: sceneUrl, alt: '완성한 장면' }),
    ]));
  } else if (type === 2) {
    body.append(el('figure', { class: 'scene-sheet-figure small' }, [
      el('img', { class: 'scene-sheet-scene', src: sceneUrl, alt: '완성한 장면' }),
    ]));
    const words = uniqueSceneWords().filter((w) => goalIds.has(w.id));
    body.append(el('div', { class: 'scene-sheet-sub', html: '⭐ 목표 어휘' }));
    if (words.length) {
      body.append(el('div', { class: 'scene-sheet-words' }, words.map((word) => el('div', { class: 'scene-sheet-word' }, [
        el('img', { src: defaultImageUrl(word) || placeholderArt(word.word), alt: '' }),
        el('span', { html: esc(word.word) }),
      ]))));
    } else {
      body.append(el('p', { class: 'scene-sheet-empty', html: '이 장면에서 고른 목표 어휘가 없습니다.' }));
    }
  } else if (type === 3) {
    body.append(el('figure', { class: 'scene-sheet-figure small' }, [
      el('img', { class: 'scene-sheet-scene', src: sceneUrl, alt: '완성한 장면' }),
    ]));
    body.append(el('div', { class: 'scene-sheet-sub', html: '💬 표현 질문' }));
    body.append(el('div', { class: 'scene-sheet-questions' }, questions.map((q, i) => el('div', { class: 'scene-sheet-q' }, [
      el('div', { class: 'sheet-q-text', html: `${i + 1}. ${esc(q)}` }),
      el('div', { class: 'sheet-q-lines' }, [el('span'), el('span')]),
    ]))));
  } else {
    body.append(el('div', { class: 'scene-sheet-sub', html: '🏞️ 배경' }));
    body.append(el('figure', { class: 'scene-sheet-figure small' }, [
      el('img', { class: 'scene-sheet-scene', src: backgroundUrl, alt: '배경' }),
    ]));
    body.append(el('div', { class: 'scene-sheet-sub', html: '✂️ 오려 붙일 그림' }));
    const words = uniqueSceneWords();
    body.append(el('div', { class: `scene-sheet-cut cut-${CUT_SIZES.indexOf(cutSize)}` }, words.length
      ? words.map((word) => el('div', { class: 'scene-cut-item' }, [
        el('img', { src: defaultImageUrl(word) || placeholderArt(word.word), alt: '' }),
        el('span', { html: esc(word.word) }),
      ]))
      : [el('p', { class: 'scene-sheet-empty', html: '장면에 놓은 사물이 없습니다.' })]));
  }

  sheet.append(body, el('footer', { class: 'scene-sheet-foot', html: '소통의 즐거움 LAB · 어휘 놀이터' }));
  return sheet;
}

function openSheetModal() {
  const words = uniqueSceneWords();
  if (!words.length) {
    toast('먼저 장면에 사물을 놓아 주세요', 'warn', 2400);
    return;
  }
  const goalsInScene = words.filter((w) => state.goals.has(w.id));
  const draft = {
    type: 1,
    title: `${currentBackground()?.name.replace(/\s*\(.*?\)\s*/g, '').trim() || '장면'} 꾸미기 활동`,
    showName: true,
    showDate: true,
    goalIds: new Set(goalsInScene.length ? goalsInScene.map((w) => w.id) : words.map((w) => w.id)),
    questions: defaultQuestions(),
    cutSize: '중',
  };

  const previewHost = el('div', { class: 'scene-sheet-preview' }, [
    el('div', { class: 'empty', style: 'padding:26px 16px' }, [
      el('span', { class: 'empty-emoji', html: '🖨️' }),
      el('div', { html: '활동지 미리보기를 만드는 중입니다…' }),
    ]),
  ]);
  const controls = el('div', { class: 'scene-sheet-controls' });
  let sceneUrl = '';
  let backgroundUrl = '';
  let current = null;

  const typeRow = el('div', { class: 'scene-sheet-types', role: 'tablist', 'aria-label': '활동지 유형' });
  const typeButtons = SHEET_TYPES.map((t) => {
    const btn = el('button', {
      class: 'scene-sheet-type' + (t.value === draft.type ? ' active' : ''), type: 'button',
      role: 'tab', dataset: { type: String(t.value) }, 'aria-pressed': String(t.value === draft.type),
    }, [
      el('span', { class: 'sst-ico', html: t.icon }),
      el('span', { class: 'sst-label', html: t.label }),
      el('span', { class: 'sst-sub', html: t.sub }),
    ]);
    btn.addEventListener('click', () => {
      draft.type = t.value;
      typeButtons.forEach((b) => {
        const on = Number(b.dataset.type) === draft.type;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      rebuildControls();
      renderPreview();
    });
    typeRow.append(btn);
    return btn;
  });

  const titleInput = el('input', { class: 'input scene-sheet-title-input', type: 'text', maxlength: '40', value: draft.title });
  titleInput.addEventListener('input', () => { draft.title = titleInput.value; renderPreview(); });

  const nameToggle = el('button', { class: 'btn tiny ghost scene-sheet-name-toggle', type: 'button', 'aria-pressed': 'true' }, ['이름 칸 ON']);
  nameToggle.addEventListener('click', () => {
    draft.showName = !draft.showName;
    nameToggle.setAttribute('aria-pressed', String(draft.showName));
    nameToggle.classList.toggle('is-on', draft.showName);
    nameToggle.textContent = `이름 칸 ${draft.showName ? 'ON' : 'OFF'}`;
    renderPreview();
  });
  nameToggle.classList.add('is-on');

  const dateToggle = el('button', { class: 'btn tiny ghost scene-sheet-date-toggle', type: 'button', 'aria-pressed': 'true' }, ['날짜 칸 ON']);
  dateToggle.addEventListener('click', () => {
    draft.showDate = !draft.showDate;
    dateToggle.setAttribute('aria-pressed', String(draft.showDate));
    dateToggle.classList.toggle('is-on', draft.showDate);
    dateToggle.textContent = `날짜 칸 ${draft.showDate ? 'ON' : 'OFF'}`;
    renderPreview();
  });
  dateToggle.classList.add('is-on');

  const typeHint = el('p', { class: 'field-hint scene-sheet-hint' });
  const extras = el('div', { class: 'scene-sheet-extras' });

  const TYPE_HINTS = {
    1: '완성한 장면을 A4 가로 한 장으로 인쇄합니다. 수업 뒤 게시하거나 다시 볼 때 써요.',
    2: '장면과 목표 어휘 그림을 함께 실어 이름 말하기·어휘 확인 활동에 씁니다.',
    3: '장면을 보고 답하는 표현 질문과 답을 쓰는 줄을 함께 인쇄합니다.',
    4: '배경과 사물 그림을 따로 인쇄해 아이가 직접 오려 붙이는 활동에 씁니다.',
  };

  function rebuildControls() {
    typeHint.textContent = TYPE_HINTS[draft.type] || '';
    extras.innerHTML = '';
    if (draft.type === 2) {
      extras.append(el('div', { class: 'scene-sheet-extra' }, [
        el('div', { class: 'field-label', html: '목표 어휘 선택' }),
        el('div', { class: 'scene-sheet-goals' }, words.map((word) => {
          const input = el('input', { type: 'checkbox' });
          input.checked = draft.goalIds.has(word.id);
          input.addEventListener('change', () => {
            if (input.checked) draft.goalIds.add(word.id);
            else draft.goalIds.delete(word.id);
            renderPreview();
          });
          const label = el('label', { class: 'scene-goal-choice' }, [
            input,
            el('img', { src: defaultImageUrl(word) || placeholderArt(word.word), alt: '' }),
            el('span', { html: esc(word.word) }),
          ]);
          label.dataset.wordId = word.id;
          return label;
        })),
        el('p', { class: 'field-hint', html: '장면에 놓은 사물 중 활동지에 실을 어휘를 골라요.' }),
      ]));
    } else if (draft.type === 3) {
      const textarea = el('textarea', { class: 'textarea scene-sheet-questions-input', rows: '6' });
      textarea.value = draft.questions.join('\n');
      textarea.addEventListener('input', () => {
        draft.questions = textarea.value.split('\n').map((s) => s.trim()).filter(Boolean);
        renderPreview();
      });
      extras.append(el('div', { class: 'scene-sheet-extra' }, [
        el('div', { class: 'field-label', html: '질문 직접 쓰기 (한 줄에 하나)' }),
        textarea,
        el('p', { class: 'field-hint', html: '질문마다 답을 쓸 두 줄이 함께 인쇄됩니다.' }),
      ]));
    } else if (draft.type === 4) {
      const sizeRow = el('div', { class: 'scene-size-row' }, CUT_SIZES.map((label) => {
        const btn = el('button', {
          class: 'learn-count scene-cut-size' + (label === draft.cutSize ? ' active' : ''), type: 'button',
          dataset: { size: label }, 'aria-pressed': String(label === draft.cutSize),
        }, [label]);
        btn.addEventListener('click', () => {
          draft.cutSize = label;
          sizeRow.querySelectorAll('.scene-cut-size').forEach((b) => {
            const on = b.dataset.size === label;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
          });
          renderPreview();
        });
        return btn;
      }));
      extras.append(el('div', { class: 'scene-sheet-extra' }, [
        el('div', { class: 'field-label', html: '오려 붙일 그림 크기' }),
        sizeRow,
        el('p', { class: 'field-hint', html: '배경 위에 붙일 수 있게 사물 그림을 점선 칸에 담았어요.' }),
      ]));
    }
  }

  function renderPreview() {
    if (!sceneUrl) return;
    current = buildSheet(draft, sceneUrl, backgroundUrl);
    previewHost.innerHTML = '';
    previewHost.append(current);
  }

  controls.append(
    el('div', { class: 'scene-sheet-controls-row' }, [titleInput]),
    el('div', { class: 'scene-sheet-controls-row' }, [nameToggle, dateToggle]),
    typeHint,
    extras,
  );

  const body = el('div', { class: 'scene-sheet-modal' }, [
    typeRow,
    el('div', { class: 'scene-sheet-layout' }, [controls, previewHost]),
  ]);

  const printBtn = el('button', { class: 'btn primary scene-do-print', type: 'button' }, ['🖨️ 인쇄하기']);
  const footer = el('div', { class: 'modal-actions' }, [
    el('button', { class: 'btn ghost', type: 'button', onclick: () => api.close() }, ['닫기']),
    printBtn,
  ]);

  const api = openModal({
    title: '활동지 인쇄',
    subtitle: '네 가지 유형 중에서 골라 A4 한 장으로 인쇄합니다',
    body,
    footer,
    size: 'xl',
    onClose: () => {},
  });

  rebuildControls();

  sceneDataUrl().then((url) => {
    sceneUrl = url;
    return composeCanvas({ objects: [], width: 900 });
  }).then((canvas) => {
    backgroundUrl = canvas.toDataURL('image/png');
    renderPreview();
  }).catch((err) => {
    console.error(err);
    previewHost.innerHTML = '';
    previewHost.append(el('p', { class: 'field-hint', html: '장면 그림을 만들지 못했습니다. 장면을 다시 확인해 주세요.' }));
    toast('장면 그림을 만들지 못했습니다', 'error');
  });

  printBtn.addEventListener('click', () => {
    if (!current) return;
    printSheet(current, draft.type === 1);
  });
}

function printSheet(sheet, landscape) {
  const root = el('div', { class: 'scene-print-root' });
  root.append(sheet.cloneNode(true));
  document.body.append(root);
  const style = el('style', { id: 'scene-print-page' });
  style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 9mm; }`;
  document.head.append(style);
  const cleanup = () => {
    root.remove();
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    // 인쇄 대화상자가 없는 환경에서도 화면이 남지 않도록 안전하게 정리한다.
    setTimeout(cleanup, 45000);
  }, 80);
}

/* ------------------------------------------------------------------ */
/* 바깥에서 쓰는 확인용                                                 */
/* ------------------------------------------------------------------ */

export const __sceneDebug = {
  state,
  mountScene,
  composeCanvas,
  addObject,
  pushHistory,
};
