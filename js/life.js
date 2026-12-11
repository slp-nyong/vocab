// 어휘 놀이터 · ③ 생활 속 어휘 (Phase 4)
// 주방 메인 화면에서 냉장고·싱크대·도마·가스레인지·전자레인지·식탁 여섯 활동을 연다.
// 그림은 ①·②와 같은 공통 DB(store)를 그대로 쓰고, 흰 배경 그림은 장면 꾸미기처럼 투명 처리한다.
// 모든 활동은 '자유 조작'과 '지시 수행' 두 모드에서 쓸 수 있고, 어려운 조작은 큰 대체 버튼으로도 한다.

import { $, el, esc, uid, toast, confirmDialog, loadImage } from './utils.js';
import { store, defaultImageUrl, stateImageUrl } from './db.js?v=16';
import { placeholderArt, backgroundDataUrl } from './art.js';
import { speakLine, stopSpeech } from './learn.js?v=16';

/* ------------------------------------------------------------------ */
/* 설정 · 상수                                                          */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = 'vocab-life-settings';
const DEFAULT_SETTINGS = { mode: 'free', tts: true, rate: 1.0 };
const RATE_OPTIONS = [
  { value: 0.75, label: '느리게 0.75x' },
  { value: 1, label: '보통 1.00x' },
  { value: 1.15, label: '빠르게 1.15x' },
];

const AREAS = [
  {
    key: 'fridge', name: '냉장고', icon: '🧊', art: '냉장고', x: 10, y: 26,
    goal: '열다 · 닫다 · 넣다 · 꺼내다 / 위·가운데·아래',
    note: '문을 열고 음식을 칸에 넣거나 꺼내요.',
  },
  {
    key: 'microwave', name: '전자레인지', icon: '📻', art: '전자레인지', x: 29.75, y: 36.23,
    goal: '데우다 · 기다리다 / 차갑다·따뜻하다·뜨겁다',
    note: '음식을 넣고 시간을 맞춰 데워요.',
  },
  {
    key: 'stove', name: '가스레인지', icon: '🔥', art: '가스레인지', x: 73, y: 36,
    goal: '끓이다 · 굽다 · 젓다 · 뒤집다',
    note: '냄비·프라이팬에 재료를 넣고 불을 켜요.',
  },
  {
    key: 'sink', name: '싱크대', icon: '🚰', art: '싱크대', x: 45, y: 34,
    goal: '씻다 · 헹구다 · 닦다 / 깨끗하다·더럽다',
    note: '물을 틀고 그릇을 씻어요.',
  },
  {
    key: 'board', name: '도마', icon: '🔪', art: '도마', x: 54, y: 47,
    goal: '자르다 · 담다 / 두 조각·네 조각·모두',
    note: '과일·채소를 잘라 접시에 담아요.',
  },
  {
    key: 'table', name: '식탁', icon: '🍽️', art: '식탁', x: 50, y: 82,
    goal: '먹다 · 마시다 · 나누다 / 앞·옆·가운데',
    note: '가족에게 음식을 차려 주고 먹어요.',
  },
];

const AREA_BY_KEY = Object.fromEntries(AREAS.map((a) => [a.key, a]));

const FOODS = ['사과', '우유', '주스', '당근', '양파', '감자', '오이', '계란', '고기', '김치', '물', '빵', '밥', '국', '바나나', '귤', '수박', '포도', '딸기', '김밥'];
const UTENSILS = ['접시', '그릇', '컵', '숟가락', '젓가락', '포크', '냄비', '프라이팬', '국자', '뒤집개', '칼', '도마', '수세미', '행주', '주방세제'];
const PEOPLE = ['엄마', '아빠', '남자아이', '여자아이'];

const AREA_WORDS = [...FOODS, ...UTENSILS, ...PEOPLE];

/* ------------------------------------------------------------------ */
/* 작은 도우미                                                          */
/* ------------------------------------------------------------------ */

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : parsed;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장이 막힌 창에서도 화면은 동작 */ }
}

function loadSettings() {
  const saved = readJson(SETTINGS_KEY, {}) || {};
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  merged.mode = merged.mode === 'direct' ? 'direct' : 'free';
  merged.tts = Boolean(merged.tts);
  if (!RATE_OPTIONS.some((o) => o.value === Number(merged.rate))) merged.rate = DEFAULT_SETTINGS.rate;
  merged.rate = Number(merged.rate);
  return merged;
}

function saveSettings() {
  writeJson(SETTINGS_KEY, { mode: S.mode, tts: S.tts, rate: S.rate });
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function wordByName(name) {
  return store.words.find((w) => w.word === name) || null;
}

function rawArt(name, state = null) {
  const word = wordByName(name);
  if (word) {
    const url = (state && stateImageUrl(word, state)) || defaultImageUrl(word);
    if (url) return url;
  }
  return placeholderArt(name);
}

/* 흰 배경을 지운 그림 — 장면 꾸미기(scene.js)와 같은 방식으로 가장자리에서 이어진 흰색만 지운다. */
const cutCache = new Map();
const cutPending = new Map();

async function cutImage(src) {
  if (!src) return src;
  if (cutCache.has(src)) return cutCache.get(src);
  if (cutPending.has(src)) return cutPending.get(src);
  const job = (async () => {
    let out = src;
    try {
      if (!/^data:image\/jpe?g/i.test(src) && !/^data:image\/svg/i.test(src)) out = await removeWhiteBackdrop(src);
      else if (/^data:image\/svg/i.test(src)) out = src;
    } catch (err) {
      console.warn('그림 배경을 지우지 못했습니다', err);
    }
    cutCache.set(src, out);
    return out;
  })();
  cutPending.set(src, job);
  return job;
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
  let image;
  try {
    image = ctx.getImageData(0, 0, w, h);
  } catch {
    return src;   // 다른 출처 그림은 픽셀을 읽을 수 없다 — 그대로 쓴다
  }
  const px = image.data;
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

function cutSrc(src) {
  return cutCache.get(src) || src;
}

/* 그림의 실제 잉크 영역(투명 여백 제외) — 조각을 자를 때 잘린 면만 보여 주기 위해 잰다. */
const boxCache = new Map();

async function measureBox(src) {
  if (!src) return null;
  if (boxCache.has(src)) return boxCache.get(src);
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
    if (maxX < 0) return null;
    const box = {
      x: minX / w, y: minY / h, w: (maxX - minX + 1) / w, h: (maxY - minY + 1) / h, nw, nh,
    };
    boxCache.set(src, box);
    return box;
  } catch {
    return null;
  }
}

async function warmImages() {
  const srcs = [...new Set(AREA_WORDS.map((n) => rawArt(n)).filter(Boolean))];
  await Promise.all(srcs.map((src) => cutImage(src)));
  const cuts = [...new Set(AREA_WORDS.map((n) => cutSrc(rawArt(n))).filter(Boolean))];
  await Promise.all(cuts.map((src) => measureBox(src)));
  if (typeof window !== 'undefined') window.__lifeBoxes = boxCache;
}

/* 잘린 조각을 '자른 면' 그대로 보여 주는 배경 스타일 — 반쪽은 세로로 긴 칸, 사분의 1은 작은 칸. */
function pieceView(piece, target = 84) {
  const src = cutSrc(rawArt(piece.word));
  const box = boxCache.get(src);
  if (!box) return null;
  const half = piece.part === 'left' || piece.part === 'right';
  const quad = ['q1', 'q2', 'q3', 'q4'].includes(piece.part);
  if (!half && !quad) return null;
  const cropW = box.w / 2;
  const cropH = quad ? box.h / 2 : box.h;
  if (!cropW || !cropH) return null;
  const k = target / box.h;            // 조각을 키우지 않고 통째 그림과 같은 크기로 보여 준다
  const w = Math.round(cropW * k);
  const h = Math.round(cropH * k);
  let ox = box.x;
  let oy = box.y;
  if (piece.part === 'right' || piece.part === 'q2' || piece.part === 'q4') ox += box.w / 2;
  if (piece.part === 'q3' || piece.part === 'q4') oy += box.h / 2;
  const kPx = Math.round(k);
  const oxPx = -Math.round(ox * k);
  const oyPx = -Math.round(oy * k);
  const style = [
    `width:${w}px`, `height:${h}px`,
    `background-image:url('${src}')`,
    `background-size:${kPx}px ${kPx}px`,
    `background-position:${oxPx}px ${oyPx}px`,
    'background-repeat:no-repeat',
  ].join(';');
  return { w, h, style, art: { src, kPx, oxPx, oyPx } };
}

function artImg(name, { state = null, cls = 'life-img', alt = null } = {}) {
  return el('img', {
    class: cls,
    src: cutSrc(rawArt(name, state)),
    alt: alt || name,
    draggable: 'false',
    loading: 'lazy',
  });
}

/* 음성 — 어휘는 자연 음성 파일, 문장은 브라우저 TTS (①·②와 같은 재생기) */
function sayWord(name) {
  if (!S.tts || !name) return;
  speakLine(name, { kind: 'word', rate: S.rate });
}

function sayLine(text) {
  if (!S.tts || !text) return false;
  return speakLine(text, { kind: 'sentence', rate: S.rate });
}

/* ------------------------------------------------------------------ */
/* 상태                                                                */
/* ------------------------------------------------------------------ */

function freshFridge() {
  return { open: false, slots: { top: [], mid: [], bot: [] }, bench: [], history: [] };
}

function freshSink() {
  return {
    water: false,
    soap: false,
    items: [
      { id: uid('wash'), word: '접시', foam: 0, dirt: 2, place: 'basin', contact: 0 },
      { id: uid('wash'), word: '사과', foam: 0, dirt: 2, place: 'basin', contact: 0 },
      { id: uid('wash'), word: '컵', foam: 0, dirt: 2, place: 'basin', contact: 0 },
    ],
    history: [],
  };
}

function freshBoard() {
  return { pieces: [], plate: [], history: [] };
}

function freshStove() {
  return { pan: null, items: [], fire: false, plate: [], history: [] };
}

function freshMicro() {
  return {
    open: false, food: null, container: null,
    pickFood: null, pickContainer: null,   // 넣기 전에 고른 음식·용기 (둘을 함께 고를 수 있게 따로 둔다)
    seconds: 0, remaining: 0, running: false, temp: 0, notice: '', history: [],
  };
}

function freshTable() {
  return {
    slots: { mom: null, dad: null, center: null, boy: null, girl: null },
    cleared: [],
    stain: false,
    started: false,
    focus: null,        // 먼저 눌러 둔 자리 — 이 자리에 다음 것이 놓인다
    history: [],
  };
}

const S = {
  mounted: false,
  refs: {},
  mode: 'free',
  tts: true,
  rate: 1.0,
  area: null,
  sel: {},
  fridge: freshFridge(),
  sink: freshSink(),
  board: freshBoard(),
  stove: freshStove(),
  microwave: freshMicro(),
  table: freshTable(),
  direct: { idx: 0, done: [], running: false, armed: true, armedFor: -1 },
  timer: null,
  lastDragEnd: 0,
  lastBlocked: '',
  hintSeen: new Set(),
};

/* ------------------------------------------------------------------ */
/* 실행 취소 · 초기화                                                   */
/* ------------------------------------------------------------------ */

function areaCopy(key) {
  const { history, ...rest } = S[key];
  return JSON.parse(JSON.stringify(rest));
}

function pushHistory(key) {
  const a = S[key];
  if (!a || !Array.isArray(a.history)) return;
  a.history.push(areaCopy(key));
  if (a.history.length > 60) a.history.shift();
}

function undoArea() {
  const key = S.area;
  if (!key) return;
  const a = S[key];
  const prev = a.history.pop();
  if (!prev) {
    toast('되돌릴 동작이 없어요', 'warn', 1800);
    return;
  }
  Object.assign(a, prev);
  render();
  toast('한 단계 되돌렸어요', 'ok', 1600);
}

function freshFor(key) {
  if (key === 'fridge') return freshFridge();
  if (key === 'sink') return freshSink();
  if (key === 'board') return freshBoard();
  if (key === 'stove') return freshStove();
  if (key === 'microwave') return freshMicro();
  if (key === 'table') return freshTable();
  return null;
}

/* 활동 하나를 말없이 처음 상태로 되돌린다 — 지시 수행을 깨끗한 무대에서 시작할 때 쓴다. */
function clearArea(key) {
  const fresh = freshFor(key);
  if (!fresh) return false;
  Object.keys(S[key]).forEach((k) => { delete S[key][k]; });
  Object.assign(S[key], fresh);
  S.sel = {};
  S.lastBlocked = '';
  return true;
}

function resetArea(key = S.area, { quiet = false } = {}) {
  if (!key || !clearArea(key)) return;
  if (S.mode === 'direct') {
    resetDirect();
    speakCurrent();
  }
  render();
  if (!quiet) toast('활동을 처음 상태로 돌렸어요', 'ok', 1800);
}

async function resetAll() {
  const ok = await confirmDialog({
    title: '전체 초기화',
    message: '여섯 활동을 모두 처음 상태로 돌릴까요? 지금 화면의 배치와 상태가 사라집니다.',
    confirmText: '전체 초기화',
    danger: true,
  });
  if (!ok) return;
  ['fridge', 'sink', 'board', 'stove', 'microwave', 'table'].forEach((k) => {
    const fresh = freshFor(k);
    Object.keys(S[k]).forEach((key) => { delete S[k][key]; });
    Object.assign(S[k], fresh);
  });
  S.area = null;
  S.sel = {};
  resetDirect();
  render();
  toast('주방을 처음 상태로 돌렸어요', 'ok', 2000);
}

/* ------------------------------------------------------------------ */
/* 화면 뼈대                                                            */
/* ------------------------------------------------------------------ */

export async function mountLife() {
  const host = $('#view-life');
  if (!host) return;
  if (typeof window !== 'undefined') window.__lifeDebug = __lifeDebug;
  if (!S.mounted) {
    S.mode = loadSettings().mode;
    S.tts = loadSettings().tts;
    S.rate = loadSettings().rate;
    buildUI(host);
    S.mounted = true;
    await warmImages();
  }
  if (!S.timer) S.timer = setInterval(tickLife, 500);
  render();
}

// 다른 탭으로 나가면 소리와 가상 시간 흐름을 멈춘다.
export function stopLifeSpeech() {
  stopSpeech();
  if (S.timer) {
    clearInterval(S.timer);
    S.timer = null;
  }
}

function buildUI(host) {
  host.innerHTML = '';
  const refs = {};

  const head = el('div', { class: 'page-head life-head' }, [
    el('div', {}, [
      el('h1', { class: 'page-title', html: '<span class="emoji">③</span> 생활 속 어휘' }),
      el('p', {
        class: 'page-sub',
        html: '주방의 냉장고·싱크대·도마·가스레인지·전자레인지·식탁에서 실제 생활 동작을 직접 해 보며 어휘와 상태 변화를 익힙니다. 그림과 음성은 ①·②와 같은 공통 DB를 그대로 씁니다.',
      }),
    ]),
    el('div', { class: 'page-head-actions' }, [
      el('button', {
        class: 'btn ghost', type: 'button',
        onclick: () => document.querySelector('#nav .tab[data-view="admin"]')?.click(),
      }, ['⚙️ 관리자에서 자료 고치기']),
    ]),
  ]);

  const modeFree = el('button', {
    class: 'life-mode active', type: 'button', dataset: { mode: 'free' }, 'aria-pressed': 'true',
  }, ['🙌 자유 조작']);
  const modeDirect = el('button', {
    class: 'life-mode', type: 'button', dataset: { mode: 'direct' }, 'aria-pressed': 'false',
  }, ['🗣️ 지시 수행']);
  modeFree.addEventListener('click', () => setMode('free'));
  modeDirect.addEventListener('click', () => setMode('direct'));
  refs.modeFree = modeFree;
  refs.modeDirect = modeDirect;

  const ttsBtn = el('button', { class: 'btn tiny life-tts', type: 'button', 'aria-pressed': 'true' }, ['🔊 음성 ON']);
  ttsBtn.addEventListener('click', () => {
    S.tts = !S.tts;
    saveSettings();
    if (!S.tts) stopSpeech();
    renderToolbar();
    toast(S.tts ? '지시·어휘 음성을 켰어요' : '음성을 껐어요 — 화면 글자로 함께 볼 수 있어요', 'ok', 2000);
  });
  refs.ttsBtn = ttsBtn;

  const rateSel = el('select', { class: 'select life-rate', 'aria-label': '음성 속도' });
  RATE_OPTIONS.forEach((o) => rateSel.append(el('option', { value: String(o.value) }, [o.label])));
  rateSel.addEventListener('change', () => {
    S.rate = Number(rateSel.value);
    saveSettings();
  });
  refs.rateSel = rateSel;

  const undoBtn = el('button', { class: 'btn tiny ghost life-undo', type: 'button', title: '실행 취소' }, ['↶ 실행 취소']);
  undoBtn.addEventListener('click', () => undoArea());
  const resetBtn = el('button', { class: 'btn tiny soft-danger life-reset', type: 'button' }, ['🧹 이 활동 초기화']);
  resetBtn.addEventListener('click', () => resetArea());
  const allBtn = el('button', { class: 'btn tiny ghost life-reset-all', type: 'button' }, ['주방 전체 초기화']);
  allBtn.addEventListener('click', () => resetAll());
  const homeBtn = el('button', { class: 'btn tiny primary life-home', type: 'button' }, ['← 주방으로']);
  homeBtn.addEventListener('click', () => goHome());
  refs.undoBtn = undoBtn;
  refs.resetBtn = resetBtn;
  refs.homeBtn = homeBtn;

  /* 실행 취소와 이 활동 초기화는 한 묶음으로 붙여 둔다 — 폰에서도 두 버튼이 떨어지지 않는다. */
  const editGroup = el('div', { class: 'life-edit-group', role: 'group', 'aria-label': '실행 취소 · 초기화' }, [undoBtn, resetBtn]);

  const toolbar = el('section', { class: 'panel life-toolbar', 'aria-label': '생활 속 어휘 도구' }, [
    el('div', { class: 'life-mode-group', role: 'group', 'aria-label': '조작 모드' }, [modeFree, modeDirect]),
    el('div', { class: 'life-tools' }, [ttsBtn, rateSel, editGroup, allBtn, homeBtn]),
  ]);

  const directCard = el('section', { class: 'panel life-direct', 'aria-label': '지시 수행' });
  directCard.hidden = true;

  const body = el('div', { class: 'life-body' });

  host.append(head, toolbar, directCard, body);
  state_refs({ modeFree, modeDirect, ttsBtn, rateSel, undoBtn, resetBtn, allBtn, homeBtn, toolbar, directCard, body, host });
}

function state_refs(refs) {
  S.refs = refs;
}

function renderToolbar() {
  const r = S.refs;
  if (!r.modeFree) return;
  r.modeFree.classList.toggle('active', S.mode === 'free');
  r.modeFree.setAttribute('aria-pressed', String(S.mode === 'free'));
  r.modeDirect.classList.toggle('active', S.mode === 'direct');
  r.modeDirect.setAttribute('aria-pressed', String(S.mode === 'direct'));
  r.ttsBtn.setAttribute('aria-pressed', String(S.tts));
  r.ttsBtn.textContent = S.tts ? '🔊 음성 ON' : '🔇 음성 OFF';
  r.rateSel.value = String(S.rate);
  r.undoBtn.disabled = !S.area;
  r.resetBtn.disabled = !S.area;
  r.homeBtn.hidden = !S.area;
}

function setMode(mode) {
  if (S.mode === mode) return;
  S.mode = mode;
  saveSettings();
  resetDirect();
  if (mode === 'direct') {
    S.sel = {};
    /* 자유 조작에서 남긴 음식·상태 때문에 지시가 이미 끝난 것으로 뜨지 않도록,
       지시 수행은 지금 활동을 빈 상태에서 시작한다. */
    if (S.area) {
      clearArea(S.area);
      toast('지시 수행은 빈 상태에서 시작해요 — 지시대로 직접 해 보세요', 'ok', 2600);
      speakCurrent();
    } else {
      toast('활동을 열면 목표 지시가 하나씩 나와요', 'ok', 2600);
    }
  }
  render();
}

function goHome() {
  S.area = null;
  S.sel = {};
  resetDirect();
  stopSpeech();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function enterArea(key) {
  if (!AREA_BY_KEY[key]) return;
  S.area = key;
  S.sel = {};
  resetDirect();
  /* 지시 수행 중에는 활동을 열 때마다 빈 상태에서 시작한다 (앞서 놀던 음식·상태가 남지 않게). */
  if (S.mode === 'direct') clearArea(key);
  render();
  if (S.mode === 'direct') {
    setTimeout(() => speakCurrent(), 250);
  } else if (!S.hintSeen.has(key)) {
    S.hintSeen.add(key);
    toast(AREA_BY_KEY[key].note, 'ok', 2400);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------------ */
/* 공통 조각                                                            */
/* ------------------------------------------------------------------ */

function panelTitle(text, sub = '') {
  return el('div', { class: 'life-panel-head' }, [
    el('div', { class: 'panel-title', html: text }),
    sub ? el('span', { class: 'panel-note', html: sub }) : null,
  ]);
}

/* 상태는 세로 표 대신 1~2줄짜리 요약 칩으로 압축한다 — 무대·버튼과 한 화면에 함께 보이게. */
function statusChips(rows) {
  return el('div', { class: 'life-chips-row', role: 'status', 'aria-label': '상태' },
    rows.filter(Boolean).map(([label, value, tone]) => el('span', {
      class: `life-chip${tone ? ` is-${tone}` : ''}`,
    }, [
      el('span', { class: 'life-chip-label', html: label }),
      el('b', { class: 'life-chip-value', html: value }),
    ])));
}

/* 핵심 조작 버튼 묶음 — 무대 바로 아래에 둔다 (재료 고르기 위). */
function actionBar(buttons, { extra = null, hint = '', label = '🔘 눌러서 해요' } = {}) {
  return el('section', { class: 'life-actions', 'aria-label': '조작 버튼' }, [
    el('div', { class: 'life-actions-head' }, [
      el('span', { class: 'life-actions-label', html: label }),
      extra,
    ]),
    bigButtons(buttons),
    hint ? el('p', { class: 'life-actions-hint', html: hint }) : null,
  ]);
}

/* 무대 → 조작 버튼 → (옆/아래) 재료·상태 — 세 기기에서 같은 순서로 읽힌다. */
function workspace(stage, actions, side) {
  return el('div', { class: 'life-workspace' }, [
    el('div', { class: 'life-stage-wrap' }, [stage, actions]),
    side,
  ]);
}

function bigButtons(list) {
  return el('div', { class: 'life-big', role: 'group', 'aria-label': '대체 버튼' }, list.filter(Boolean).map((b) => {
    const btn = el('button', {
      class: `btn life-big-btn${b.cls ? ` ${b.cls}` : ''}`, type: 'button', dataset: { act: b.act || '' },
    }, [b.label]);
    btn.addEventListener('click', () => areaAction(b.act));
    return btn;
  }));
}

function trayItem(name, { cls = '', extra = '', drag = true, act = '고르기' } = {}) {
  const node = el('button', {
    class: `life-tray-item ${cls}`.trim(), type: 'button', dataset: { word: name },
    'aria-label': `${name} ${act}`,
  }, [
    artImg(name, { cls: 'life-tray-img' }),
    el('span', { class: 'life-tray-name', html: esc(name) }),
    extra ? el('span', { class: 'life-tray-extra', html: extra }) : null,
  ]);
  if (drag) {
    node.dataset.drag = 'tray';
    node.dataset.kind = 'tray';
  }
  return node;
}

function isSelected(name) {
  return S.sel.kind === 'tray' && S.sel.word === name;
}

function markSelected(node, on) {
  node.classList.toggle('is-selected', on);
  node.setAttribute('aria-pressed', String(on));
  return node;
}

function placeTablet(name, { state = null, drag = null, label = null, badge = null, cls = '' } = {}) {
  const node = el('div', { class: `life-tablet ${cls}`.trim(), dataset: { word: name } }, [
    artImg(name, { state, cls: 'life-tablet-img' }),
    el('span', { class: 'life-tablet-name', html: esc(label || name) }),
    badge ? el('span', { class: 'life-tablet-badge', html: badge }) : null,
  ]);
  if (drag) {
    node.dataset.drag = drag.kind;
    node.dataset.kind = drag.kind;
    node.dataset.id = drag.id || '';
    node.dataset.word = name;
  }
  return node;
}

/* ------------------------------------------------------------------ */
/* 렌더                                                                */
/* ------------------------------------------------------------------ */

function render() {
  const r = S.refs;
  if (!r.body) return;
  r.body.innerHTML = '';
  if (!S.area) {
    r.body.append(renderKitchen());
  } else {
    const area = AREA_BY_KEY[S.area];
    const wrap = el('section', { class: 'life-area', dataset: { area: S.area } }, [areaHead(area)]);
    if (S.area === 'fridge') wrap.append(renderFridge());
    else if (S.area === 'sink') wrap.append(renderSink());
    else if (S.area === 'board') wrap.append(renderBoard());
    else if (S.area === 'stove') wrap.append(renderStove());
    else if (S.area === 'microwave') wrap.append(renderMicrowave());
    else if (S.area === 'table') wrap.append(renderTable());
    r.body.append(wrap);
  }
  wireDrag();
  renderToolbar();
  renderDirect();
  checkDirect();
}

function areaHead(area) {
  return el('div', { class: 'life-area-head' }, [
    el('button', { class: 'btn tiny ghost life-home-inline', type: 'button', onclick: () => goHome() }, ['← 주방']),
    el('div', { class: 'life-area-title-wrap' }, [
      el('h2', { class: 'life-area-title', html: `${area.icon} ${area.name}` }),
      el('p', { class: 'life-area-sub', html: area.goal }),
      el('p', { class: 'life-area-tap', html: '👆 그림을 톡 누르면 바로 돼요' }),
    ]),
    el('span', { class: 'badge pink life-area-phase', html: 'Phase 4' }),
  ]);
}

/* ------------------------------------------------------------------ */
/* 주방 메인 화면                                                       */
/* ------------------------------------------------------------------ */

function kitchenBackground() {
  const bg = store.backgrounds.find((b) => b.place === '주방' && b.type === '기본')
    || store.backgrounds.find((b) => b.place === '주방')
    || store.backgrounds[0];
  return bg?.image?.dataUrl || backgroundDataUrl('주방', '기본');
}

function renderKitchen() {
  const wrap = el('section', { class: 'life-home-wrap' });

  const spots = AREAS.map((a) => {
    const btn = el('button', {
      class: 'life-spot', type: 'button', dataset: { area: a.key },
      style: `left:${a.x}%; top:${a.y}%`,
      'aria-label': `${a.name} 활동 열기`,
    }, [
      el('span', { class: 'life-spot-ico', html: a.icon }),
      el('span', { class: 'life-spot-label', html: esc(a.name) }),
    ]);
    btn.addEventListener('click', () => enterArea(a.key));
    return btn;
  });

  const stage = el('div', { class: 'life-kitchen-stage' }, [
    el('img', { class: 'life-kitchen-bg', src: kitchenBackground(), alt: '주방 배경' }),
    el('div', { class: 'life-kitchen-scrim' }),
    ...spots,
    el('span', { class: 'life-kitchen-tip', html: '가전·가구를 눌러 활동을 열어요' }),
  ]);

  const cards = el('div', { class: 'life-cards' }, AREAS.map((a) => {
    const card = el('button', { class: 'life-card', type: 'button', dataset: { area: a.key } }, [
      el('div', { class: 'life-card-art' }, [artImg(a.art, { cls: 'life-card-img' })]),
      el('div', { class: 'life-card-text' }, [
        el('strong', { class: 'life-card-name', html: `${a.icon} ${esc(a.name)}` }),
        el('span', { class: 'life-card-goal', html: esc(a.goal) }),
      ]),
      el('span', { class: 'life-card-open', html: '열기 →' }),
    ]);
    card.addEventListener('click', () => enterArea(a.key));
    return card;
  }));

  const head = el('div', { class: 'life-home-head' }, [
    el('div', {}, [
      el('h2', { class: 'life-home-title', html: '🏠 주방 · 무엇을 해 볼까요?' }),
      el('p', { class: 'life-home-sub', html: '여섯 활동은 따로따로 쓸 수 있어요. 자유롭게 해 보거나, 위에서 <b>지시 수행</b>을 골라 목표 지시를 따라 해 보세요.' }),
    ]),
    el('div', { class: 'life-home-chips' }, [
      el('span', { class: 'chip small', html: '① 그림·음성 공통 DB' }),
      el('span', { class: 'chip small', html: '② 큰 대체 버튼' }),
      el('span', { class: 'chip small', html: '③ 실행 취소' }),
    ]),
  ]);

  wrap.append(head, stage, cards);
  return wrap;
}

/* ------------------------------------------------------------------ */
/* ① 냉장고                                                            */
/* ------------------------------------------------------------------ */

const FRIDGE_TRAY = ['사과', '우유', '주스', '당근', '양파', '감자', '오이', '계란', '고기', '김치', '물', '빵'];
const SLOT_LABEL = { top: '위칸', mid: '가운데칸', bot: '아래칸' };
const SLOT_KEYS = ['top', 'mid', 'bot'];

/* 냉장고 — 양문형 외형. 아래 조작 버튼 없이 문·칸을 톡 누르거나 끌어서만 움직인다. */
function renderFridge() {
  const f = S.fridge;
  const target = S.sel.kind === 'slot' ? S.sel.slot : null;

  const door = (side) => {
    const btn = el('button', {
      class: `life-fridge-door is-${side}`, type: 'button',
      dataset: { act: 'door', drop: 'door' },
      'aria-label': f.open ? '냉장고 문 닫기' : '냉장고 문 열기',
      'aria-pressed': String(f.open),
    }, [
      el('span', { class: 'life-fridge-handle', 'aria-hidden': 'true' }),
      el('span', { class: 'life-fridge-door-label', 'aria-hidden': 'true', html: '닫기' }),
    ]);
    btn.addEventListener('click', () => {
      if (Date.now() - S.lastDragEnd < 220) return;
      fridgeDoor();
    });
    return btn;
  };

  const shelves = SLOT_KEYS.map((key) => {
    const list = f.slots[key];
    const isTarget = target === key;
    const items = el('div', { class: 'life-shelf-items' }, list.map((name, i) => {
      const node = el('div', {
        class: 'life-fridge-item', dataset: { drop: key, word: name },
      }, [
        artImg(name, { cls: 'life-fridge-item-img' }),
        el('span', { class: 'life-fridge-item-name', html: esc(name) }),
      ]);
      node.dataset.drag = 'fridge-item';
      node.dataset.kind = 'fridge-item';
      node.dataset.id = `${key}:${i}`;
      node.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (Date.now() - S.lastDragEnd < 220) return;
        fridgeTakeAt(`${key}:${i}`);   // 톡 누르면 바로 꺼내진다
      });
      return node;
    }));

    const shelf = el('div', {
      class: `life-shelf life-shelf-${key}${isTarget ? ' is-target' : ''}`,
      dataset: { drop: key, slot: key },
      role: 'button',
      tabindex: '0',
      'aria-label': `${SLOT_LABEL[key]} — 톡 눌러 이 칸에 넣을 준비`,
      'aria-pressed': String(isTarget),
    }, [
      el('span', {
        class: 'life-shelf-label',
        html: `${SLOT_LABEL[key]} <b>${list.length}</b>`,
      }),
      isTarget
        ? el('span', { class: 'life-shelf-target', html: '여기에 넣어요' })
        : (list.length === 0 ? el('span', { class: 'life-shelf-tap', 'aria-hidden': 'true', html: '톡' }) : null),
      items,
    ]);
    const pick = () => selectSlot(key);
    shelf.addEventListener('click', (ev) => {
      if (ev.target.closest('.life-fridge-item')) return;
      if (Date.now() - S.lastDragEnd < 220) return;
      pick();
    });
    shelf.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      pick();
    });
    return shelf;
  });

  const body = el('div', { class: `life-fridge${f.open ? ' is-open' : ''}` }, [
    el('div', { class: 'life-fridge-shell' }, [
      el('div', { class: 'life-fridge-cavity' }, [
        el('div', { class: 'life-fridge-light' }),
        ...shelves,
      ]),
      door('left'),
      door('right'),
      f.open ? null : el('span', { class: 'life-fridge-tap', 'aria-hidden': 'true', html: '👆 문을 톡' }),
    ]),
    el('p', { class: 'life-fridge-hint' }, [
      el('span', { html: f.open ? '👆 문짝을 톡 누르면 닫혀요' : '👆 문을 톡 누르면 열려요' }),
      el('span', { class: 'life-fridge-hint-sep', 'aria-hidden': 'true', html: '·' }),
      el('span', { html: '칸을 먼저 톡 누르고 음식을 누르면 그 칸에 바로 들어가요' }),
    ]),
  ]);

  const bench = el('div', { class: 'life-bench', dataset: { drop: 'bench' } }, f.bench.length
    ? f.bench.map((name, i) => {
      const node = placeTablet(name, { cls: 'life-bench-item', badge: '꺼냄' });
      node.dataset.drag = 'fridge-item';
      node.dataset.kind = 'fridge-item';
      node.dataset.id = `bench:${i}`;
      node.dataset.word = name;
      node.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (Date.now() - S.lastDragEnd < 220) return;
        fridgeBenchBack(i);   // 꺼낸 음식을 톡 누르면 다시 들어간다
      });
      return node;
    })
    : [el('span', { class: 'life-empty', html: '꺼낸 음식이 여기 놓여요' })]);

  const benchBox = el('div', { class: 'life-under-stage' }, [
    el('span', { class: 'life-under-label', html: '🧺 꺼낸 음식' }),
    bench,
  ]);

  const tray = el('div', { class: 'life-tray life-tray-fridge', role: 'list', 'aria-label': '냉장고에 넣을 음식' },
    FRIDGE_TRAY.map((name) => {
      const node = trayItem(name, { act: '냉장고에 넣기' });
      node.addEventListener('click', () => {
        if (Date.now() - S.lastDragEnd < 220) return;
        fridgeTrayTap(name);   // 문이 닫혀 있어도 문이 열리고 바로 들어간다
      });
      return node;
    }));

  const pickBox = el('section', { class: `life-fridge-pick${target ? ' is-targeting' : ''}`, 'aria-label': '음식 고르기' }, [
    el('div', { class: 'life-panel-head' }, [
      el('div', {
        class: 'panel-title',
        html: `🥕 음식 고르기${target ? ` <span class="life-pick-slot">→ ${SLOT_LABEL[target]}</span>` : ''}`,
      }),
      target
        ? el('button', {
          class: 'life-pick-clear', type: 'button', 'aria-label': '칸 고르기 취소',
          onclick: () => selectSlot(null),
        }, ['✕ 칸 취소'])
        : el('span', { class: 'panel-note', html: '톡 누르거나 끌어다 넣어요' }),
    ]),
    el('p', {
      class: `life-selected${target ? '' : ' is-empty'}`,
      html: target
        ? `<b>${SLOT_LABEL[target]}</b>에 넣을 준비 — 음식을 톡 누르거나 칸으로 끌어다 놓으세요`
        : '음식을 톡 누르면 문이 열리고 첫 빈 칸에 들어가요',
    }),
    tray,
  ]);

  const side = el('aside', { class: 'life-side life-side-fridge' }, [
    pickBox,
    panelTitle('📋 상태'),
    statusChips([
      ['문', f.open ? '열림' : '닫힘', f.open ? 'ok' : 'muted'],
      ['위', `${f.slots.top.length}`],
      ['가운데', `${f.slots.mid.length}`],
      ['아래', `${f.slots.bot.length}`],
      ['꺼냄', `${f.bench.length}`],
    ]),
    panelTitle('👆 이렇게 해요'),
    el('ul', { class: 'life-tips' }, [
      el('li', { html: '문(문짝·손잡이)을 톡 누르면 열고 닫혀요.' }),
      el('li', { html: '칸을 먼저 톡 누르면 그 칸에 넣을 준비가 돼요.' }),
      el('li', { html: '음식을 칸으로 끌어다 놓아도 바로 들어가요.' }),
      el('li', { html: '냉장고 안 음식을 톡 누르면 꺼내져요.' }),
    ]),
  ]);

  const workspace = el('div', { class: 'life-workspace' }, [
    el('div', { class: 'life-stage-wrap' }, [body, benchBox]),
    side,
  ]);
  return workspace;
}

function fridgeDoor() {
  pushHistory('fridge');
  S.fridge.open = !S.fridge.open;
  sayWord(S.fridge.open ? '문 열어요' : '문 닫아요');
  S.lastBlocked = '';
  render();
}

/* 칸을 톡 눌러 '넣을 칸'으로 골라 둔다 — 다시 누르면 취소. */
function selectSlot(slot) {
  if (!slot || (S.sel.kind === 'slot' && S.sel.slot === slot)) {
    S.sel = {};
    render();
    if (slot) toast('칸 고르기를 취소했어요', 'ok', 1600);
    return;
  }
  S.sel = { kind: 'slot', slot };
  render();
  toast(`${SLOT_LABEL[slot]}을(를) 골랐어요 — 음식을 톡 누르거나 끌어다 놓으세요`, 'ok', 2200);
}

/* 위 → 가운데 → 아래 순서로 첫 번째 빈 칸 (다 찾으면 음식이 가장 적은 칸) */
function firstFreeSlot(f) {
  return SLOT_KEYS.find((k) => f.slots[k].length === 0)
    || [...SLOT_KEYS].sort((a, b) => f.slots[a].length - f.slots[b].length)[0];
}

/* 아래 음식을 톡 — 칸을 골라 두었으면 그 칸에, 아니면 문을 열고 첫 빈 칸에. */
function fridgeTrayTap(word) {
  if (!word) return;
  if (S.sel.kind === 'slot' && S.sel.slot) {
    fridgePut(S.sel.slot, word);
    return;
  }
  fridgeQuickPut(word);
}

function fridgeQuickPut(word) {
  const f = S.fridge;
  if (!word) return;
  pushHistory('fridge');
  const wasOpen = f.open;
  f.open = true;
  const slot = firstFreeSlot(f);
  f.slots[slot].push(word);
  sayWord(word);
  toast(`${word}을(를) ${SLOT_LABEL[slot]}에 넣었어요${wasOpen ? '' : ' — 문도 열었어요'}`, 'ok', 2000);
  render();
}

function fridgePut(slot, word, { silent = false } = {}) {
  if (!word) {
    toast('아래 음식을 먼저 톡 눌러 주세요', 'warn', 2000);
    return false;
  }
  pushHistory('fridge');
  S.fridge.open = true;   // 문이 닫혀 있어도 한 번에 열고 넣는다
  S.fridge.slots[slot].push(word);
  S.sel = {};             // 고른 칸은 한 번만 쓰고 풀린다 — 다음 음식이 엉뚱한 칸에 들어가지 않게
  S.lastBlocked = '';
  if (!silent) sayWord(word);
  toast(`${word}을(를) ${SLOT_LABEL[slot]}에 넣었어요`, 'ok', 1800);
  render();
  return true;
}

function fridgeMove(id, slot) {
  const [from, idxRaw] = String(id).split(':');
  const idx = Number(idxRaw);
  if (from === 'bench') {
    const [name] = S.fridge.bench.splice(idx, 1);
    if (name) {
      pushHistory('fridge');
      S.fridge.open = true;
      S.fridge.slots[slot].push(name);
      render();
    }
    return;
  }
  if (!S.fridge.slots[from]) return;
  const list = S.fridge.slots[from];
  if (idx < 0 || idx >= list.length) return;
  pushHistory('fridge');
  S.fridge.open = true;
  const [name] = list.splice(idx, 1);
  S.fridge.slots[slot].push(name);
  render();
}

/* 냉장고 안 음식을 톡 누르면 바로 꺼내진다. */
function fridgeTakeAt(id) {
  const f = S.fridge;
  const [from, idxRaw] = String(id).split(':');
  const idx = Number(idxRaw);
  if (!f.slots[from]) return;
  const list = f.slots[from];
  const name = list[idx];
  if (!name) return;
  pushHistory('fridge');
  list.splice(idx, 1);
  f.open = true;
  f.bench.push(name);
  S.sel = {};
  sayWord('꺼내다');
  toast(`${name}을(를) 꺼냈어요 — 칸을 톡 누르거나 끌어다 다시 넣을 수 있어요`, 'ok', 2000);
  render();
}

/* 꺼낸 음식을 톡 누르면 (골라 둔 칸이 있으면 그 칸으로) 다시 들어간다. */
function fridgeBenchBack(i) {
  const f = S.fridge;
  const name = f.bench[i];
  if (!name) return;
  pushHistory('fridge');
  f.bench.splice(i, 1);
  f.open = true;
  const slot = S.sel.kind === 'slot' && S.sel.slot ? S.sel.slot : firstFreeSlot(f);
  f.slots[slot].push(name);
  sayWord(name);
  toast(`${name}을(를) ${SLOT_LABEL[slot]}에 다시 넣었어요`, 'ok', 1800);
  render();
}

/* ------------------------------------------------------------------ */
/* 공통 액션 라우터                                                     */
/* ------------------------------------------------------------------ */
/* 공통 액션 라우터                                                     */
/* ------------------------------------------------------------------ */

function areaAction(act) {
  if (!S.area) return;
  if (S.area === 'fridge') {
    /* 냉장고는 아래 조작 버튼 없이 문·칸 톡(포인터)으로만 움직인다. door는 키보드 호환용. */
    if (act === 'door') fridgeDoor();
  } else if (S.area === 'sink') sinkAction(act);
  else if (S.area === 'board') boardAction(act);
  else if (S.area === 'stove') stoveAction(act);
  else if (S.area === 'microwave') microAction(act);
  else if (S.area === 'table') tableAction(act);
}

/* ------------------------------------------------------------------ */
/* ② 싱크대                                                            */
/* ------------------------------------------------------------------ */

const SINK_TRAY = ['그릇', '냄비', '숟가락', '프라이팬', '국자'];

function sinkBadge(item) {
  if (item.place === 'rack') return { text: '건조 중', tone: 'clean' };
  if (item.foam > 0) return { text: '거품', tone: 'foam' };
  if (item.dirt >= 2) return { text: '더러워요', tone: 'dirty' };
  if (item.dirt === 1) return { text: '헹구는 중', tone: 'foam' };
  return { text: '깨끗해요', tone: 'clean' };
}

/* 수도꼭지 그림 — 레버가 물 상태에 따라 돌아간다. 주둥이 끝은 가로 55%·세로 71% 지점.
   물을 틀면 주둥이에서 개수대 안으로 물줄기가 내려온다 (SVG 밖으로 넘쳐 그린다). */
function faucetSvg(on) {
  const lever = on ? 'rotate(0 96 116)' : 'rotate(-26 96 116)';
  const stream = on ? `
  <g class="life-water is-on">
    <rect x="105" y="91" width="10" height="150" rx="5" fill="url(#lifeWaterGrad)"/>
    <circle class="life-drop d1" cx="103" cy="112" r="3.4" fill="#c8ecf8"/>
    <circle class="life-drop d2" cx="117" cy="140" r="3" fill="#c8ecf8"/>
    <circle class="life-drop d3" cx="102" cy="168" r="3.6" fill="#c8ecf8"/>
    <ellipse class="life-splash" cx="110" cy="240" rx="26" ry="7" fill="#d6f0fa" opacity=".55"/>
    <ellipse class="life-splash s2" cx="110" cy="240" rx="15" ry="4" fill="#ffffff" opacity=".5"/>
  </g>` : '';
  return `
<svg class="life-faucet-svg" viewBox="0 18 200 114" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lifeChrome" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#8d99a0"/><stop offset=".26" stop-color="#f4f9fb"/>
      <stop offset=".55" stop-color="#c9d4da"/><stop offset="1" stop-color="#8f9ca3"/>
    </linearGradient>
    <linearGradient id="lifeChromeDark" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#7c888f"/><stop offset=".45" stop-color="#e2e9ec"/><stop offset="1" stop-color="#86939a"/>
    </linearGradient>
    <linearGradient id="lifeDeckGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f7fafb"/><stop offset=".55" stop-color="#cfd8dc"/><stop offset="1" stop-color="#a6b2b8"/>
    </linearGradient>
    <linearGradient id="lifeWaterGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#bfeaf9" stop-opacity=".95"/>
      <stop offset=".35" stop-color="#8ed6ee" stop-opacity=".9"/>
      <stop offset="1" stop-color="#7ecbe8" stop-opacity=".55"/>
    </linearGradient>
  </defs>
  <ellipse cx="100" cy="126" rx="62" ry="6" fill="#7f8d94" opacity=".16"/>
  <rect x="54" y="112" width="42" height="15" rx="7" fill="url(#lifeDeckGrad)"/>
  <rect x="56" y="112" width="38" height="3" rx="1.5" fill="#ffffff" opacity=".8"/>
  <rect x="64" y="72" width="20" height="44" rx="10" fill="url(#lifeChrome)"/>
  <path d="M74 78 C74 34 110 34 110 78" stroke="url(#lifeChrome)" stroke-width="18" fill="none"/>
  <path d="M70 96 C70 48 80 44 92 42" stroke="#ffffff" stroke-width="4" fill="none" opacity=".7" stroke-linecap="round"/>
  <rect x="100" y="64" width="20" height="28" rx="9" fill="url(#lifeChromeDark)"/>
  <rect x="103" y="84" width="14" height="11" rx="4" fill="#7f8c93"/>
  <ellipse cx="74" cy="115" rx="13" ry="4" fill="#aebac0"/>
  <circle cx="74" cy="112" r="6" fill="#b8c4ca"/>
  <g transform="${lever}">
    <rect x="94" y="111" width="46" height="10" rx="5" fill="url(#lifeChrome)"/>
    <rect x="94" y="111" width="46" height="3" rx="1.5" fill="#ffffff" opacity=".75"/>
    <circle cx="97" cy="116" r="7" fill="#9aa7ad"/>
  </g>${stream}
</svg>`;
}

function renderSink() {
  const sk = S.sink;
  const washer = (item) => {
    const badge = sinkBadge(item);
    const node = el('div', {
      class: `life-wash is-${badge.tone}${S.sel.kind === 'wash' && S.sel.id === item.id ? ' is-selected' : ''}`,
      dataset: { id: item.id, word: item.word, state: badge.tone },
    }, [
      artImg(item.word, { cls: 'life-wash-img' }),
      el('span', { class: 'life-wash-name', html: esc(item.word) }),
      el('span', { class: `life-badge is-${badge.tone}`, html: badge.text }),
      item.foam > 0 ? el('span', { class: 'life-foam', html: '🫧'.repeat(item.foam) }) : null,
      item.dirt >= 2 && item.foam === 0 ? el('span', { class: 'life-dirt', 'aria-hidden': 'true' }) : null,
    ]);
    node.dataset.drag = 'wash';
    node.dataset.kind = 'wash';
    node.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (Date.now() - S.lastDragEnd < 220) return;
      sinkTapItem(item);   // 톡 누를 때마다 한 단계씩 진행한다
    });
    return node;
  };

  const basinItems = sk.items.filter((i) => i.place === 'basin').map(washer);
  const rackItems = sk.items.filter((i) => i.place === 'rack').map((item) => {
    const node = el('div', { class: 'life-rack-item', dataset: { id: item.id, word: item.word } }, [
      artImg(item.word, { cls: 'life-rack-img' }),
      el('span', { class: 'life-rack-name', html: esc(item.word) }),
    ]);
    node.dataset.drag = 'wash';
    node.dataset.kind = 'wash';
    node.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (Date.now() - S.lastDragEnd < 220) return;
      S.sel = { kind: 'wash', id: item.id, word: item.word };
      toast(`${item.word}은(는) 이미 깨끗해요 — 건조대에서 말리고 있어요`, 'ok', 2000);
      render();
    });
    return node;
  });

  /* --- 진짜 싱크대 모양: 상판 · 수도꼭지 · 오목한 개수대 · 세제통/수세미 · 건조대 --- */
  const faucet = el('div', { class: `life-tap life-faucet${sk.water ? ' is-on' : ''}` }, [
    el('button', {
      class: 'life-faucet-btn', type: 'button', dataset: { act: 'water' },
      'aria-label': sk.water ? '물 잠그기' : '물 틀기',
      title: sk.water ? '수도꼭지 — 눌러서 물 잠그기' : '수도꼭지 — 눌러서 물 틀기',
      html: faucetSvg(sk.water),
    }),
    el('span', { class: 'life-faucet-tip', html: sk.water ? '💧 물 잠그기' : '🚰 물 틀기' }),
  ]);
  faucet.querySelector('.life-faucet-btn').addEventListener('click', () => {
    if (Date.now() - S.lastDragEnd < 220) return;
    sinkAction('water');
  });

  const soapBottle = el('button', {
    class: `life-soap${sk.soap ? ' is-used' : ''}`, type: 'button', dataset: { act: 'soap' },
    'aria-label': '수세미에 세제 묻히기',
  }, [
    el('span', { class: 'life-soap-pump', 'aria-hidden': 'true' }),
    el('span', { class: 'life-soap-body', 'aria-hidden': 'true' }, [el('b', { html: '세제' })]),
    el('span', { class: 'life-soap-name', html: sk.soap ? '묻혔어요' : '세제 묻히기' }),
  ]);
  soapBottle.addEventListener('click', () => {
    if (Date.now() - S.lastDragEnd < 220) return;
    sinkAction('soap');
  });

  const scrubber = el('div', {
    class: `life-scrubber${sk.soap ? ' is-soapy' : ''}${S.sel.kind === 'tool' && S.sel.tool === '수세미' ? ' is-selected' : ''}`,
    dataset: { drag: 'scrub', kind: 'scrub' }, title: '수세미',
  }, [
    artImg('수세미', { cls: 'life-scrubber-img' }),
    el('span', { class: 'life-scrubber-label', html: sk.soap ? '수세미 · 세제' : '수세미' }),
  ]);
  scrubber.addEventListener('click', () => {
    if (Date.now() - S.lastDragEnd < 220) return;
    if (!sk.soap) { sinkAction('soap'); return; }        // 세제가 없으면 먼저 묻히기
    sinkScrub();                                        // 고른 그릇이 없으면 개수대 첫 그릇을 문지른다
  });

  const basin = el('div', {
    class: `life-basin${sk.water ? ' is-filled' : ''}`, dataset: { drop: 'basin' }, 'aria-label': '싱크대 개수대',
  }, [
    el('span', { class: 'life-basin-label', html: '개수대' }),
    el('span', { class: 'life-basin-water', 'aria-hidden': 'true' }),
    el('span', { class: 'life-basin-drain', 'aria-hidden': 'true' }),
    el('div', { class: 'life-wash-grid' }, basinItems.length ? basinItems : [el('span', { class: 'life-empty', html: '씻을 그릇을 아래에서 골라 넣어요' })]),
  ]);
  basin.addEventListener('click', (ev) => {
    if (ev.target.closest('.life-wash')) return;
    if (Date.now() - S.lastDragEnd < 220) return;
    if (S.sel.kind === 'tray' && S.sel.word) sinkAdd(S.sel.word);
  });

  const rack = el('div', {
    class: 'life-rack', dataset: { drop: 'rack' }, 'aria-label': '식기 건조대',
  }, [
    el('span', { class: 'life-rack-slats', 'aria-hidden': 'true' }),
    el('span', { class: 'life-rack-label', html: '식기 건조대' }),
    el('div', { class: 'life-rack-grid' }, rackItems.length ? rackItems : [el('span', { class: 'life-empty', html: '씻은 그릇을 여기 올려요' })]),
    el('span', { class: 'life-rack-drip', 'aria-hidden': 'true' }),
  ]);
  rack.addEventListener('click', (ev) => {
    if (ev.target.closest('.life-rack-item')) return;
    if (Date.now() - S.lastDragEnd < 220) return;
    if (S.sel.kind === 'wash') sinkPlace('rack');
  });

  const sinkUnit = el('div', { class: `life-sink-unit${sk.water ? ' is-on' : ''}` }, [
    el('span', { class: 'life-sink-wall', 'aria-hidden': 'true' }),
    faucet,
    el('div', { class: 'life-sink-deck' }, [
      basin,
      el('div', { class: 'life-sink-caddy' }, [soapBottle, scrubber]),
    ]),
    rack,
  ]);

  const stage = el('div', { class: 'life-sink-stage' }, [
    el('div', { class: 'life-sink-hint', html: sk.water ? '💧 수돗물이 개수대 안으로 내려오고 물이 차오르고 있어요' : '🚰 위 수도꼭지를 누르면 물이 나와요' }),
    sinkUnit,
  ]);

  const tray = el('div', { class: 'life-tray' }, SINK_TRAY.map((name) => markSelected(trayItem(name, { act: '개수대에 넣기' }), isSelected(name))));
  tray.querySelectorAll('.life-tray-item').forEach((node) => {
    node.addEventListener('click', () => {
      if (Date.now() - S.lastDragEnd < 220) return;
      sinkAdd(node.dataset.word);   // 톡 누르면 바로 개수대에 들어간다
    });
  });

  const clean = sk.items.filter((i) => i.dirt === 0 && i.place === 'basin').length;
  const side = el('aside', { class: 'life-side' }, [
    panelTitle('🧺 씻을 그릇', '누르면 개수대에 바로 들어가요'),
    tray,
    panelTitle('📋 상태'),
    statusChips([
      ['물', sk.water ? '틀었어요' : '잠갔어요', sk.water ? 'ok' : 'muted'],
      ['수세미', sk.soap ? '세제 묻음' : '세제 없음', sk.soap ? 'ok' : 'muted'],
      ['거품', `${sk.items.filter((i) => i.foam > 0).length}개`],
      ['깨끗', `${clean}개`],
      ['건조대', `${sk.items.filter((i) => i.place === 'rack').length}개`],
    ]),
  ]);

  return workspace(stage, actionBar([
    { act: 'water', label: sk.water ? '🚰 물 잠그기' : '💧 물 틀기', cls: 'primary' },
    { act: 'soap', label: '🧴 세제 묻히기' },
    { act: 'scrub', label: '🫧 문지르기' },
    { act: 'rinse', label: '💦 헹구기' },
    { act: 'rack', label: '🧽 건조대에 놓기' },
  ], { label: '🚰 씻기', hint: '개수대 그릇을 톡 누를 때마다 거품 → 헹굼 → 깨끗(건조대)으로 한 단계씩 진행해요.' }), side);
}

function sinkAdd(word) {
  if (!word) return;
  pushHistory('sink');
  S.sink.items.push({ id: uid('wash'), word, foam: 0, dirt: 2, place: 'basin', contact: 0 });
  S.sel = {};
  sayWord(word);
  render();
}

function sinkSelected() {
  return S.sink.items.find((i) => i.id === S.sel.id && S.sel.kind === 'wash') || null;
}

/* 버튼을 눌렀을 때 적용할 그릇 — 골라 둔 그릇이 없으면 개수대의 첫 번째 그릇. */
function sinkTarget() {
  const selected = sinkSelected();
  if (selected && selected.place === 'basin') return selected;
  return S.sink.items.find((i) => i.place === 'basin') || null;
}

/* 개수대 그릇을 톡 누를 때마다 한 단계씩 — 더러움 → 거품(세제·물) → 헹굼 → 깨끗(건조대). */
function sinkTapItem(item) {
  if (item.place !== 'basin') {
    toast(`${item.word}은(는) 이미 깨끗해요 — 건조대에서 말리고 있어요`, 'ok', 2000);
    return;
  }
  pushHistory('sink');
  S.sel = { kind: 'wash', id: item.id, word: item.word };
  if (item.dirt >= 2 && item.foam === 0) {
    S.sink.water = true;
    S.sink.soap = true;
    item.foam = 2;
    item.dirt = 1;
    sayWord('씻다');
    toast(`${item.word}에 물과 세제로 거품을 냈어요 — 한 번 더 누르면 헹궈요`, 'ok', 2200);
  } else if (item.foam > 0) {
    S.sink.water = true;
    item.foam = 0;
    item.dirt = 1;
    sayWord('헹구다');
    toast(`${item.word}을(를) 깨끗한 물로 헹궜어요 — 한 번 더 누르면 깨끗해져요`, 'ok', 2200);
  } else {
    S.sink.water = true;
    item.foam = 0;
    item.dirt = 0;
    item.place = 'rack';
    sayWord('깨끗하다');
    toast(`${item.word}이(가) 깨끗해졌어요 — 건조대에 놓았어요`, 'ok', 2200);
  }
  render();
}

function sinkWater(force = null) {
  pushHistory('sink');
  S.sink.water = force === null ? !S.sink.water : Boolean(force);
  sayWord(S.sink.water ? '물' : '닫다');
  render();
}

function sinkSoap() {
  pushHistory('sink');
  S.sink.soap = true;
  sayWord('주방세제');
  toast('수세미에 세제를 묻혔어요 — 이제 그릇을 문질러요', 'ok', 2200);
  render();
}

function sinkScrub() {
  const item = sinkTarget();
  if (!item) {
    toast('개수대에 문지를 그릇이 없어요 — 아래에서 그릇을 눌러 넣어요', 'warn', 2200);
    return;
  }
  if (!S.sink.soap) {
    toast('수세미에 세제를 먼저 묻혀요', 'warn', 2200);
    return;
  }
  if (item.place !== 'basin') {
    toast('개수대에 있는 그릇을 골라요', 'warn', 2000);
    return;
  }
  pushHistory('sink');
  S.sel = { kind: 'wash', id: item.id, word: item.word };
  item.foam = clamp(item.foam + 1, 0, 2);
  item.dirt = item.foam > 0 ? 1 : item.dirt;
  item.contact = 0;
  sayWord('씻다');
  render();
}

function sinkRinse() {
  const item = sinkTarget();
  if (!item) {
    toast('개수대에 헹굴 그릇이 없어요 — 아래에서 그릇을 눌러 넣어요', 'warn', 2200);
    return;
  }
  if (!S.sink.water) {
    toast('물을 먼저 틀어야 헹굴 수 있어요', 'warn', 2200);
    return;
  }
  if (item.foam <= 0 && item.dirt >= 2) {
    toast('거품이 없어요 — 세제를 묻히고 문질러 보세요', 'warn', 2200);
    return;
  }
  pushHistory('sink');
  S.sel = { kind: 'wash', id: item.id, word: item.word };
  item.foam = clamp(item.foam - 1, 0, 2);
  item.contact = 0;
  if (item.foam === 0) {
    item.dirt = 0;
    sayWord('깨끗하다');
  }
  render();
}

function sinkPlace(where) {
  let item = sinkSelected();
  if (!item && where === 'rack') {
    item = S.sink.items.find((i) => i.place === 'basin' && i.dirt === 0) || null;
  }
  if (!item && where !== 'rack') item = sinkTarget();
  if (!item) {
    toast(where === 'rack' ? '건조대에 올릴 깨끗한 그릇이 없어요' : '옮길 그릇이 없어요', 'warn', 2200);
    return;
  }
  if (where === 'rack') {
    if (item.dirt !== 0) {
      toast('아직 깨끗하지 않아요 — 물로 헹군 뒤 올려요', 'warn', 2400);
      return;
    }
    pushHistory('sink');
    item.place = 'rack';
    S.sel = {};
    sayWord('놓다');
    render();
    return;
  }
  pushHistory('sink');
  item.place = 'basin';
  S.sel = {};
  render();
}

function sinkAction(act) {
  if (act === 'water') sinkWater();
  else if (act === 'soap') sinkSoap();
  else if (act === 'scrub') sinkScrub();
  else if (act === 'rinse') sinkRinse();
  else if (act === 'rack') sinkPlace('rack');
}

/* ------------------------------------------------------------------ */
/* ③ 도마                                                              */
/* ------------------------------------------------------------------ */

// 도마에서 자를 수 있는 재료는 다섯 가지로 줄인다 — 아이가 고르기 쉽고, 지시 수행 문장도 이 다섯 안에서 돈다.
const BOARD_TRAY = ['사과', '오이', '당근', '감자', '양파'];

/* 잘린 단면 — 속살 색과 씨·결 모양. 자른 면에 입체적으로 드러나게 한다. */
const CUT_STYLES = {
  사과: { flesh: '#fdf6e7', flesh2: '#f3e2c0', edge: '#d0625a', pattern: 'seed', seed: '#7b5330' },
  수박: { flesh: '#f45b62', flesh2: '#e8384a', edge: '#2f8b46', pattern: 'seed', seed: '#2f2622' },
  당근: { flesh: '#f7a441', flesh2: '#ef8b26', edge: '#dd6f14', pattern: 'core', seed: '#fbd08a' },
  오이: { flesh: '#dcefb2', flesh2: '#c7e494', edge: '#4f8b3b', pattern: 'seed', seed: '#f4fbe4' },
  감자: { flesh: '#f8eec8', flesh2: '#efdfa8', edge: '#d7b165', pattern: 'crumb', seed: '#e0c78d' },
  양파: { flesh: '#f8f0f8', flesh2: '#efe0ef', edge: '#c9a3cf', pattern: 'ring', seed: '#d9b6dd' },
  빵: { flesh: '#f8ebcc', flesh2: '#f0dcae', edge: '#c68a45', pattern: 'crumb', seed: '#d8a866' },
  귤: { flesh: '#f9b04a', flesh2: '#f2952d', edge: '#e07d16', pattern: 'pulp', seed: '#fdd79a' },
  딸기: { flesh: '#f8eeef', flesh2: '#f4dcd8', edge: '#d9223b', pattern: 'core', seed: '#f7cba7' },
  포도: { flesh: '#e7d8f3', flesh2: '#d9c4ea', edge: '#7c53a4', pattern: 'pulp', seed: '#f3e9fb' },
  바나나: { flesh: '#fdf7dd', flesh2: '#f7eebc', edge: '#e6c544', pattern: 'core', seed: '#fdf3c4' },
};

// 그림 조각에서 칼이 지나간 면 — left 조각은 오른쪽, q2는 왼쪽+아래 …
function cutEdgesOf(part) {
  if (part === 'left') return ['right'];
  if (part === 'right') return ['left'];
  if (part === 'q1') return ['right', 'bottom'];
  if (part === 'q2') return ['left', 'bottom'];
  if (part === 'q3') return ['right', 'top'];
  if (part === 'q4') return ['left', 'top'];
  return [];
}

function cutFace(word, edge, view, pc) {
  const st = CUT_STYLES[word] || { flesh: '#f7ecd8', flesh2: '#eddcc0', edge: '#c9a06a', pattern: 'none', seed: '#e2cba2' };
  const b = Math.max(4, Math.round(pc * 0.12));          // 자른 면 띠 두께
  const insetY = Math.round(view.h * 0.06);              // 과일 꼭지·잎을 덮지 않게 안쪽으로
  const insetX = Math.round(view.w * 0.04);
  let left = 0;
  let top = 0;
  let width = b;
  let height = view.h;
  if (edge === 'right') { left = view.w - b; top = insetY; height = view.h - insetY * 2; }
  else if (edge === 'left') { top = insetY; height = view.h - insetY * 2; }
  else if (edge === 'bottom') { left = insetX; top = view.h - b; width = view.w - insetX * 2; height = b; }
  else { left = insetX; width = view.w - insetX * 2; height = b; }
  const mask = view.art
    ? `-webkit-mask-image:url('${view.art.src}');mask-image:url('${view.art.src}');`
      + `-webkit-mask-size:${view.art.kPx}px ${view.art.kPx}px;mask-size:${view.art.kPx}px ${view.art.kPx}px;`
      + `-webkit-mask-position:${view.art.oxPx - left}px ${view.art.oyPx - top}px;mask-position:${view.art.oxPx - left}px ${view.art.oyPx - top}px;`
      + '-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;'
    : '';
  const style = [
    `--cut-flesh:${st.flesh}`, `--cut-flesh2:${st.flesh2}`, `--cut-edge:${st.edge}`, `--cut-seed:${st.seed}`,
    `left:${left}px`, `top:${top}px`, `width:${width}px`, `height:${height}px`, mask,
  ].join(';');
  return el('span', {
    class: `life-cut life-cut-${edge} is-${st.pattern}`, 'aria-hidden': 'true', style, dataset: { cut: word },
  });
}

function boardPiecesOf(word) {
  return S.board.pieces.filter((p) => p.word === word);
}

function renderBoard() {
  const b = S.board;

  const pieceEl = (piece, where) => {
    const view = pieceView(piece, where === 'plate' ? 58 : 84);
    const tapHint = where === 'plate' ? '톡 누르면 도마로 돌아가요'
      : piece.part === 'whole' ? '톡 누르면 두 조각으로 잘려요'
        : piece.part.startsWith('q') ? '톡 누르면 접시에 담겨요' : '톡 누르면 네 조각으로 잘려요';
    const node = el('div', {
      class: `life-piece${S.sel.kind === 'piece' && S.sel.id === piece.id ? ' is-selected' : ''} life-piece-${piece.part}${where === 'plate' ? ' is-on-plate' : ''}`,
      dataset: { id: piece.id, word: piece.word, part: piece.part },
      title: `${piece.word} 조각 — ${tapHint}`,
    }, view
      ? [el('div', { class: 'life-piece-art', style: view.style })]
      : [el('div', { class: 'life-piece-art' }, [artImg(piece.word, { cls: 'life-piece-img' })])]);
    // 자른 면에는 속살 단면을 덧그린다 — 반쪽은 한 면, 사분의 1은 두 면. 그림 모양대로 잘린다.
    if (view) {
      const pc = piece.part.startsWith('q') ? view.h * 2 : view.h;
      cutEdgesOf(piece.part).forEach((edge) => node.append(cutFace(piece.word, edge, view, pc)));
    }
    node.dataset.drag = 'piece';
    node.dataset.kind = 'piece';
    node.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (Date.now() - S.lastDragEnd < 260) return;
      boardTapPiece(piece.id, where);   // 톡 누르면 한 단계씩 — 자르기 또는 접시로
    });
    return node;
  };

  // 같은 재료의 조각이 흩어지지 않게 왼쪽·오른쪽 반, 사분의 1 순서로 늘어놓는다.
  const PART_ORDER = { whole: 0, left: 1, right: 2, q1: 3, q2: 4, q3: 5, q4: 6 };
  const wordOrder = new Map();
  b.pieces.forEach((p) => { if (!wordOrder.has(p.word)) wordOrder.set(p.word, wordOrder.size); });
  const ordered = [...b.pieces].sort((x, y) => (wordOrder.get(x.word) - wordOrder.get(y.word)) || (PART_ORDER[x.part] - PART_ORDER[y.part]));

  const board = el('div', {
    class: 'life-cuttingboard', dataset: { drop: 'board' }, 'aria-label': '도마',
  }, [
    el('span', { class: 'life-cuttingboard-label', html: '🔪 도마' }),
    el('div', { class: 'life-board-grid' }, b.pieces.length
      ? ordered.map((p) => pieceEl(p, 'board'))
      : [el('span', { class: 'life-empty', html: '자를 과일·채소를 아래에서 골라 도마에 놓아요' })]),
    b.pieces.length ? el('span', { class: 'life-board-count', html: `${b.pieces.length}조각` }) : null,
  ]);
  board.addEventListener('click', (ev) => {
    if (ev.target.closest('.life-piece')) return;
    if (Date.now() - S.lastDragEnd < 220) return;
    if (S.sel.kind === 'tray' && S.sel.word) boardAdd(S.sel.word);
  });

  const knife = el('div', {
    class: 'life-knife', dataset: { drag: 'knife', kind: 'knife' }, title: '칼 — 끌어서 자르기',
    'aria-label': '칼을 끌어 자르기',
  }, [
    artImg('칼', { cls: 'life-knife-img' }),
    el('span', { class: 'life-knife-label', html: '칼' }),
  ]);

  const plate = el('div', { class: 'life-plate-zone' }, [
    el('span', { class: 'life-plate-label', html: '🍽️ 접시' }),
    el('div', { class: 'life-plate' }, [
      artImg('접시', { cls: 'life-plate-img' }),
      el('div', { class: 'life-plate-items' }, b.plate.map((p) => pieceEl(p, 'plate'))),
      el('span', { class: 'life-plate-count', html: `${b.plate.length}조각` }),
    ]),
  ]);

  const stage = el('div', { class: 'life-board-stage' }, [
    el('div', { class: 'life-board-slot' }, [board, knife]),
    plate,
  ]);

  const tray = el('div', { class: 'life-tray' }, BOARD_TRAY.map((name) => trayItem(name, {
    act: '도마에 놓기',
    extra: `${boardPiecesOf(name).length ? `${boardPiecesOf(name).length}조각` : ''}`,
  })));
  tray.querySelectorAll('.life-tray-item').forEach((node) => {
    node.addEventListener('click', () => {
      if (Date.now() - S.lastDragEnd < 220) return;
      boardAdd(node.dataset.word);   // 도마는 누르면 바로 올려진다
    });
  });

  const selPiece = b.pieces.find((p) => p.id === S.sel.id) || b.plate.find((p) => p.id === S.sel.id) || null;
  const side = el('aside', { class: 'life-side' }, [
    panelTitle('🍎 자를 재료', '누르면 도마에 바로 올려져요'),
    tray,
    panelTitle('📋 상태'),
    statusChips([
      ['도마', `${b.pieces.length}조각`],
      ['접시', `${b.plate.length}조각`],
      ['고른 조각', selPiece ? `${selPiece.word} (${selPiece.part === 'whole' ? '통째' : selPiece.part.startsWith('q') ? '사분의 1' : '반'})` : '없음', selPiece ? 'ok' : 'muted'],
    ]),
  ]);

  return workspace(stage, actionBar([
    { act: 'cut', label: '🔪 칼로 자르기', cls: 'primary' },
    { act: 'plate', label: '🍽️ 접시에 담기' },
    { act: 'plate-all', label: '🍽️ 남은 조각 모두 담기' },
    { act: 'back', label: '↩ 도마로 되돌리기' },
  ], { label: '🔪 자르기 · 담기', hint: '도마의 조각을 톡 누르면 통째 → 두 조각 → 네 조각으로 한 번에 잘리고, 다 잘린 조각은 톡 누르면 접시에 담겨요.' }), side);
}

function boardAdd(word, part = 'whole') {
  if (!word) {
    toast('자를 재료를 먼저 골라요', 'warn', 2000);
    return;
  }
  pushHistory('board');
  S.board.pieces.push({ id: uid('pc'), word, part });
  S.sel = {};
  sayWord(word);
  render();
}

// 칼로 자르기 — 고른 조각(없으면 첫 조각)의 재료를 기준으로
// 통째 조각이 있으면 모두 두 조각으로, 반 조각만 남았으면 모두 네 조각으로 자른다.
// 조각마다 따로 표시·이동할 수 있고, 한 번 더 누르면 나머지 반도 함께 잘린다.
/* 도마의 조각을 톡 누르면 한 단계씩 잘리고, 다 잘린 조각은 접시로 담긴다.
   접시 위 조각을 톡 누르면 다시 도마로 돌아온다. */
function boardTapPiece(pieceId, where) {
  const b = S.board;
  if (where === 'plate') {
    const platePiece = b.plate.find((p) => p.id === pieceId);
    if (!platePiece) return;
    pushHistory('board');
    b.plate.splice(b.plate.indexOf(platePiece), 1);
    b.pieces.push(platePiece);
    S.sel = {};
    sayWord('놓다');
    toast(`${platePiece.word} 조각을 도마로 되돌렸어요`, 'ok', 1600);
    render();
    return;
  }
  const idx = b.pieces.findIndex((p) => p.id === pieceId);
  if (idx < 0) return;
  const piece = b.pieces[idx];
  const word = piece.word;
  pushHistory('board');
  if (piece.part === 'whole') {
    b.pieces.splice(idx, 1, { id: uid('pc'), word, part: 'left' }, { id: uid('pc'), word, part: 'right' });
    S.sel = {};
    sayWord('자르다');
    toast(`${word}를 두 조각으로 잘랐어요`, 'ok', 1600);
  } else if (piece.part === 'left' || piece.part === 'right') {
    const quads = (piece.part === 'left' ? ['q1', 'q3'] : ['q2', 'q4'])
      .map((part) => ({ id: uid('pc'), word, part }));
    b.pieces.splice(idx, 1, ...quads);
    S.sel = {};
    sayWord('자르다');
    toast(`${word}를 네 조각으로 잘랐어요`, 'ok', 1600);
  } else {
    b.pieces.splice(idx, 1);
    b.plate.push(piece);
    S.sel = {};
    sayWord('놓다');
    toast(`${word} 조각을 접시에 담았어요`, 'ok', 1600);
  }
  render();
}

function boardCut() {
  const b = S.board;
  if (!b.pieces.length) {
    toast('먼저 도마에 재료를 놓아요', 'warn', 2000);
    return;
  }
  // 고른 조각이 없어도 도마 위에서 아직 안 잘린 조각부터 바로 자른다.
  const pickCuttable = (p) => p.part === 'whole' || p.part === 'left' || p.part === 'right';
  const picked = b.pieces.find((p) => p.id === S.sel.id && pickCuttable(p))
    || b.pieces.find((p) => p.part === 'whole')
    || b.pieces.find(pickCuttable);
  if (!picked) {
    toast('도마의 조각은 이미 다 잘렸어요 — 톡 누르면 접시에 담겨요', 'warn', 2200);
    return;
  }
  const word = picked.word;
  const wholes = b.pieces.filter((p) => p.word === word && p.part === 'whole');
  const halves = b.pieces.filter((p) => p.word === word && (p.part === 'left' || p.part === 'right'));
  pushHistory('board');
  const nextSel = { kind: 'piece', id: '', word };
  if (wholes.length) {
    wholes.forEach((piece) => {
      const idx = b.pieces.findIndex((p) => p.id === piece.id);
      const left = { id: uid('pc'), word: piece.word, part: 'left' };
      const right = { id: uid('pc'), word: piece.word, part: 'right' };
      if (idx >= 0) b.pieces.splice(idx, 1, left, right);
      if (!nextSel.id) nextSel.id = left.id;
    });
    toast(`${word}를 두 조각으로 잘랐어요`, 'ok', 1800);
  } else {
    halves.forEach((piece) => {
      const idx = b.pieces.findIndex((p) => p.id === piece.id);
      const quads = (piece.part === 'left' ? ['q1', 'q3'] : ['q2', 'q4'])
        .map((part) => ({ id: uid('pc'), word: piece.word, part }));
      if (idx >= 0) b.pieces.splice(idx, 1, ...quads);
      if (!nextSel.id) nextSel.id = quads[0].id;
    });
    toast(`${word}를 네 조각으로 잘랐어요`, 'ok', 1800);
  }
  S.sel = nextSel;
  sayWord('자르다');
  render();
}

function boardToPlate(all = false) {
  const b = S.board;
  if (!b.pieces.length) {
    toast('도마에 조각이 없어요', 'warn', 1800);
    return;
  }
  if (all) {
    pushHistory('board');
    b.plate.push(...b.pieces.splice(0, b.pieces.length));
    S.sel = {};
    sayWord('놓다');
    toast('도마의 조각을 모두 접시에 담았어요', 'ok', 1800);
    render();
    return;
  }
  const piece = b.pieces.find((p) => p.id === S.sel.id) || b.pieces[0];
  if (!piece) {
    toast('담을 조각이 없어요', 'warn', 1800);
    return;
  }
  pushHistory('board');
  b.pieces.splice(b.pieces.indexOf(piece), 1);
  b.plate.push(piece);
  S.sel = {};
  sayWord('놓다');
  toast(`${piece.word} 조각을 접시에 담았어요`, 'ok', 1800);
  render();
}

function boardBack() {
  const piece = S.board.plate.find((p) => p.id === S.sel.id) || S.board.plate[0];
  if (!piece) {
    toast('도마로 되돌릴 조각이 접시에 없어요', 'warn', 2000);
    return;
  }
  pushHistory('board');
  S.board.plate.splice(S.board.plate.indexOf(piece), 1);
  S.board.pieces.push(piece);
  S.sel = {};
  render();
}

function boardAction(act) {
  if (act === 'cut') boardCut();
  else if (act === 'plate') boardToPlate(false);
  else if (act === 'plate-all') boardToPlate(true);
  else if (act === 'back') boardBack();
}

/* ------------------------------------------------------------------ */
/* ④ 가스레인지                                                        */
/* ------------------------------------------------------------------ */

const STOVE_PANS = ['냄비', '프라이팬'];
const STOVE_FOODS = ['물', '고기', '당근', '감자', '양파', '계란', '김치', '밥'];

function doneLabel(stage) {
  if (stage >= 2) return '완성';
  if (stage === 1) return '익는 중';
  return '생';
}

function stoveStageClass(item) {
  const active = item.side === 'front' ? item.front : item.back;
  if (active >= 2) return 'done';
  if (active === 1) return 'cooking';
  return 'raw';
}

function renderStove() {
  const st = S.stove;

  const panItems = st.items.map((item) => {
    const active = item.side === 'front' ? item.front : item.back;
    const badge = `${item.side === 'front' ? '앞면' : '뒷면'} ${doneLabel(active)}`;
    const node = el('div', {
      class: `life-pan-item is-${stoveStageClass(item)}${item.side === 'back' ? ' is-flipped' : ''}${S.sel.kind === 'pan-item' && S.sel.id === item.id ? ' is-selected' : ''}`,
      dataset: { id: item.id, word: item.word, side: item.side },
    }, [
      artImg(item.word, { cls: 'life-pan-item-img' }),
      el('span', { class: 'life-pan-item-name', html: esc(item.word) }),
      el('span', { class: 'life-pan-item-badge', html: badge }),
      item.word === '물' && active >= 1 ? el('span', { class: 'life-bubbles', html: '🫧' }) : null,
    ]);
    node.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (Date.now() - S.lastDragEnd < 220) return;
      stoveTapItem(item);   // 톡 누르면 불이 켜지고 익어요 — 다 익으면 그릇에 담겨요
    });
    return node;
  });

  const burner = el('div', {
    class: `life-burner${st.fire ? ' is-on' : ''}`, dataset: { drop: 'pan' }, 'aria-label': '가스레인지 화구',
  }, [
    el('div', { class: `life-flame${st.fire ? ' is-on' : ''}`, 'aria-hidden': 'true' }, [el('i'), el('i'), el('i'), el('i')]),
    st.pan ? el('div', { class: `life-pan is-${st.pan === '냄비' ? 'pot' : 'fryingpan'}`, dataset: { pan: st.pan } }, [
      el('span', { class: 'life-pan-name', html: `${st.pan === '냄비' ? '🍲' : '🍳'} ${esc(st.pan)}` }),
      el('div', { class: 'life-pan-items' }, panItems.length ? panItems : [el('span', { class: 'life-empty', html: '재료를 넣어요' })]),
      st.pan === '냄비' && st.items.some((i) => i.word === '물') && st.items.some((i) => i.word === '물' && (i.front >= 1 || i.back >= 1))
        ? el('span', { class: 'life-steam', html: '💨 끓고 있어요' }) : null,
    ]) : el('button', { class: 'life-pan-empty', type: 'button', dataset: { act: 'pan-hint' }, html: '＋ 냄비나 프라이팬을 올려요' }),
  ]);
  burner.querySelector('.life-pan-empty')?.addEventListener('click', () => toast('아래에서 냄비나 프라이팬을 골라요', 'ok', 2000));
  burner.addEventListener('click', (ev) => {
    if (ev.target.closest('.life-pan-item') || ev.target.closest('.life-pan-empty')) return;
    if (Date.now() - S.lastDragEnd < 220) return;
    if (S.sel.kind === 'tray' && S.sel.word) stoveAdd(S.sel.word);
  });

  const dish = el('div', { class: 'life-stove-plate', dataset: { drop: 'dish' } }, [
    el('span', { class: 'life-stove-plate-label', html: '🍽️ 그릇' }),
    artImg('그릇', { cls: 'life-stove-plate-img' }),
    el('div', { class: 'life-stove-plate-items' }, st.plate.length ? st.plate.map((it) => el('span', {
      class: `life-dish-chip is-${it.done >= 2 ? 'done' : 'cooking'}`,
    }, [artImg(it.word, { cls: 'life-dish-chip-img' }), el('span', { html: `${esc(it.word)} · ${doneLabel(it.done)}` })])) : [el('span', { class: 'life-empty', html: '조리한 음식을 담아요' })]),
  ]);

  const stage = el('div', { class: 'life-stove-stage' }, [
    el('div', { class: 'life-safety', role: 'note', html: '⚠️ <b>어른과 함께 조리해요</b> — 불은 꼭 어른과 함께 켜고 끄고, 뜨거운 냄비는 만지지 않아요.' }),
    el('div', { class: 'life-stove-hot' }, [burner, dish]),
    el('div', { class: 'life-stove-state' }, [
      el('span', { class: `life-fire-badge${st.fire ? ' is-on' : ''}`, html: st.fire ? '🔥 불이 켜졌어요' : '불이 꺼져 있어요' }),
      el('span', { class: 'life-stove-time', html: st.fire ? '가상 시간으로 익어요 · 1초에 한 단계' : '불을 켜면 익기 시작해요' }),
    ]),
  ]);

  const panTray = el('div', { class: 'life-tray life-tray-compact' }, STOVE_PANS.map((name) => markSelected(trayItem(name, { act: '화구에 올리기' }), isSelected(name))));
  const foodTray = el('div', { class: 'life-tray' }, STOVE_FOODS.map((name) => markSelected(trayItem(name, { act: '냄비에 넣기' }), isSelected(name))));
  [panTray, foodTray].forEach((trayHost) => {
    trayHost.querySelectorAll('.life-tray-item').forEach((node) => {
      node.addEventListener('click', () => {
        if (Date.now() - S.lastDragEnd < 220) return;
        stoveAdd(node.dataset.word);   // 조리 도구·재료 모두 누르면 바로 올라간다
      });
    });
  });

  const side = el('aside', { class: 'life-side' }, [
    panelTitle('🍳 조리 도구', '누르면 화구에 바로 올라가요'),
    panTray,
    panelTitle('🥩 재료', '누르면 냄비에 바로 들어가요'),
    foodTray,
    panelTitle('📋 상태'),
    statusChips([
      ['도구', st.pan || '없음', st.pan ? 'ok' : 'muted'],
      ['불', st.fire ? '켜짐' : '꺼짐', st.fire ? 'warn' : 'muted'],
      ['재료', `${st.items.length}개`],
      ['그릇', `${st.plate.length}개`],
    ]),
  ]);

  return workspace(stage, actionBar([
    { act: 'fire-on', label: '🔥 불 켜기', cls: 'primary' },
    { act: 'fire-off', label: '🚫 불 끄기' },
    { act: 'stir', label: '🥄 국자로 젓기' },
    { act: 'flip', label: '🍳 뒤집개로 뒤집기' },
    { act: 'flip-all', label: '🍳 모두 뒤집기' },
    { act: 'dish', label: '🍽️ 그릇에 담기' },
  ], { label: '🔥 불 · 조리', hint: '음식을 톡 누르면 불이 켜지고 익어요. 다 익은 음식을 톡 누르면 그릇에 담겨요. 불은 꼭 어른과 함께 다뤄요.' }), side);
}

function stoveAdd(word) {
  const st = S.stove;
  if (!word) return;
  if (STOVE_PANS.includes(word)) {
    pushHistory('stove');
    st.pan = word;
    st.items = [];
    st.plate = [];
    st.fire = false;
    S.sel = {};
    sayWord(word);
    toast(`${word}을(를) 화구에 올렸어요`, 'ok', 1600);
    render();
    return;
  }
  pushHistory('stove');
  let autoPan = false;
  if (!st.pan) {
    // 올라간 냄비가 없으면 기본 냄비를 바로 올리고 음식을 넣는다.
    st.pan = '냄비';
    st.items = [];
    st.plate = [];
    st.fire = false;
    autoPan = true;
  }
  st.items.push({ id: uid('pan'), word, front: 0, back: 0, side: 'front' });
  S.sel = {};
  sayWord(word);
  toast(autoPan ? `냄비를 올리고 ${word}을(를) 넣었어요` : `${word}을(를) 넣었어요`, 'ok', 1800);
  render();
}

/* 냄비·프라이팬 안 음식을 톡 누르면 — 안 익었으면 불을 켜고 익히고, 다 익었으면 그릇에 담는다. */
function stoveTapItem(item) {
  const st = S.stove;
  const active = item.side === 'front' ? item.front : item.back;
  pushHistory('stove');
  if (active >= 2) {
    const idx = st.items.indexOf(item);
    if (idx >= 0) st.items.splice(idx, 1);
    st.plate.push({ word: item.word, done: 2 });
    if (!st.items.length) st.fire = false;
    S.sel = {};
    sayWord('놓다');
    toast(`${item.word}이(가) 다 익어서 그릇에 담았어요`, 'ok', 2200);
    render();
    return;
  }
  if (!st.fire) {
    st.fire = true;
    sayWord('끓이다');
    toast(`${item.word}을(를) 익히기 시작해요 — 불을 켰어요`, 'ok', 2000);
  } else {
    if (item.side === 'front') item.front = clamp(item.front + 1, 0, 2);
    else item.back = clamp(item.back + 1, 0, 2);
    sayWord('젓다');
    toast('톡톡 — 골고루 익어 가요', 'ok', 1600);
  }
  S.sel = {};
  render();
}

function stoveFire(on) {
  const st = S.stove;
  if (on && !st.pan) {
    toast('먼저 냄비나 프라이팬을 올려요', 'warn', 2200);
    return;
  }
  pushHistory('stove');
  st.fire = on;
  sayWord(on ? '끓이다' : '닫다');
  render();
}

function stoveStir() {
  const st = S.stove;
  if (!st.pan) {
    toast('먼저 냄비나 프라이팬을 올려요', 'warn', 2000);
    return;
  }
  if (!st.items.length) {
    toast('젓을 재료가 없어요', 'warn', 2000);
    return;
  }
  pushHistory('stove');
  st.items.forEach((item) => {
    if (item.side === 'front') item.front = clamp(item.front + 1, 0, 2);
    else item.back = clamp(item.back + 1, 0, 2);
  });
  sayWord('젓다');
  toast('국자로 저었어요 — 골고루 익어요', 'ok', 1800);
  render();
}

function stoveFlip(all = false) {
  const st = S.stove;
  if (!st.items.length) {
    toast('뒤집을 재료가 없어요', 'warn', 2000);
    return;
  }
  const targets = all ? st.items
    : (st.items.filter((i) => i.id === S.sel.id).length ? st.items.filter((i) => i.id === S.sel.id) : [st.items[0]]);
  if (!targets.length) {
    toast('뒤집을 재료가 없어요', 'warn', 2200);
    return;
  }
  pushHistory('stove');
  targets.forEach((item) => { item.side = item.side === 'front' ? 'back' : 'front'; });
  sayWord('뒤집개');
  toast(all ? '재료를 모두 뒤집었어요' : '재료를 뒤집었어요', 'ok', 1800);
  render();
}

function stoveToDish() {
  const st = S.stove;
  if (!st.items.length) {
    toast('담을 음식이 없어요', 'warn', 2000);
    return;
  }
  pushHistory('stove');
  st.plate.push(...st.items.map((item) => ({
    word: item.word,
    done: Math.max(item.front, item.back),
  })));
  st.items = [];
  st.fire = false;
  S.sel = {};
  sayWord('놓다');
  toast('조리한 음식을 그릇에 담았어요', 'ok', 2200);
  render();
}

function stoveAction(act) {
  if (act === 'fire-on') stoveFire(true);
  else if (act === 'fire-off') stoveFire(false);
  else if (act === 'stir') stoveStir();
  else if (act === 'flip') stoveFlip(false);
  else if (act === 'flip-all') stoveFlip(true);
  else if (act === 'dish') stoveToDish();
}

/* ------------------------------------------------------------------ */
/* ⑤ 전자레인지                                                        */
/* ------------------------------------------------------------------ */

const MICRO_FOODS = ['밥', '우유', '국', '김밥', '빵', '김치', '고기'];
const CONTAINERS = [
  { key: '그릇', label: '그릇', safe: true, art: '그릇', note: '전자레인지에 넣을 수 있어요' },
  { key: '접시', label: '접시', safe: true, art: '접시', note: '전자레인지에 넣을 수 있어요' },
  { key: '금속', label: '금속 그릇', safe: false, art: null, note: '전자레인지에 넣을 수 없어요' },
  { key: '은박', label: '은박 접시', safe: false, art: null, note: '전자레인지에 넣을 수 없어요' },
];

function tempLabel(t) {
  return ['차갑다', '따뜻하다', '뜨겁다'][clamp(t, 0, 2)];
}

function microClockText(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `00:${String(s).padStart(2, '0')}`;
}

/* 용기 위에 음식이 담긴 한 덩어리 — 식탁의 그릇+음식처럼 보이게 한다. */
function microDish(container, food) {
  const c = CONTAINERS.find((x) => x.key === container);
  const node = el('div', {
    class: `life-micro-container life-micro-dish${c && !c.safe ? ' is-metal' : ''}${container === '은박' ? ' is-foil' : ''}`,
    dataset: { container, food: food || '' }, 'aria-label': food ? `${container}에 담긴 ${food}` : container,
  });
  if (c && c.art) node.append(artImg(c.art, { cls: 'life-micro-container-img' }));
  else node.append(el('span', { class: 'life-micro-container-draw', html: esc(container) }));
  if (food) {
    node.append(el('span', { class: 'life-micro-food' }, [
      artImg(food, { cls: 'life-micro-food-img' }),
      el('span', { class: 'life-micro-food-name', html: esc(food) }),
    ]));
  }
  return node;
}

function renderMicrowave() {
  const m = S.microwave;
  const running = m.running;

  const door = el('button', {
    class: 'life-micro-door', type: 'button', dataset: { act: 'door' },
    'aria-label': m.open ? '전자레인지 문 닫기' : '전자레인지 문 열기',
  }, [
    el('span', { class: 'life-micro-door-window', 'aria-hidden': 'true' }),
    el('span', { class: 'life-micro-door-text', html: m.open ? '문이 열려 있어요' : '문을 열어요' }),
    el('span', { class: 'life-micro-door-handle', 'aria-hidden': 'true' }),
  ]);
  door.addEventListener('click', () => microAction('door'));

  const cavityInner = [
    el('div', { class: `life-micro-turntable${running ? ' is-spinning' : ''}` }, [
      m.container
        ? microDish(m.container, m.food)
        : m.food
          ? el('span', { class: 'life-micro-food' }, [artImg(m.food, { cls: 'life-micro-food-img' }), el('span', { html: esc(m.food) })])
          : el('span', { class: 'life-empty', html: '문을 열고 음식과 용기를 넣어요' }),
    ]),
  ];

  const picked = [m.pickContainer ? `용기 ${m.pickContainer}` : '', m.pickFood ? `음식 ${m.pickFood}` : ''].filter(Boolean).join(' · ');
  const quick = el('div', { class: 'life-micro-quick' }, [
    el('span', { class: 'life-micro-pick', html: picked
      ? `고른 것: <b>${esc(picked)}</b> — 음식을 누르면 한 번에 들어가요`
      : '아래 음식을 톡 누르면 문이 열리고 접시에 담겨 들어가요' }),
    el('button', {
      class: 'btn primary life-micro-insert', type: 'button', dataset: { act: 'insert' },
      onclick: () => microAction('insert'),
    }, ['⬇️ 안에 넣기']),
  ]);

  const cavity = el('div', { class: `life-micro-cavity${m.open ? ' is-open' : ''}${running ? ' is-running' : ''}`, dataset: { drop: 'micro' } }, [
    el('div', { class: 'life-micro-light', 'aria-hidden': 'true' }),
    ...cavityInner,
  ]);
  cavity.addEventListener('click', (ev) => {
    if (Date.now() - S.lastDragEnd < 220) return;
    // 안에 든 음식을 톡 누르면 바로 꺼내진다 (데우는 중이면 먼저 멈춘다고 알려 준다)
    if (ev.target.closest('.life-micro-dish') || ev.target.closest('.life-micro-food')) {
      if (m.food) microTake();
      return;
    }
    if (S.sel.kind === 'tray' && S.sel.word) microInsert();
  });

  const bubble = el('div', { class: `life-micro-bubble${running ? ' is-on' : ''}` }, [
    el('span', { class: 'life-micro-clock', html: microClockText(m.remaining) }),
    el('span', { class: 'life-micro-bubble-label', html: running ? '데우는 중…' : m.remaining === 0 && m.temp > 0 ? '다 됐어요' : '준비됨' }),
  ]);

  const stage = el('div', { class: 'life-micro-stage' }, [
    el('div', { class: `life-micro${m.open ? ' is-open' : ''}${running ? ' is-running' : ''}` }, [cavity, door]),
    el('div', { class: 'life-micro-readout' }, [
      bubble,
      el('span', { class: 'life-temp-badge', dataset: { temp: String(m.temp) }, html: `🌡️ ${tempLabel(m.temp)}` }),
      el('span', { class: 'life-micro-note', html: '학습용 가상 시간이에요 · 실제 조리 시간과 달라요' }),
    ]),
    quick,
    m.notice ? el('div', { class: 'life-notice', role: 'status', html: m.notice }) : null,
  ]);

  const foodTray = el('div', { class: 'life-tray' }, MICRO_FOODS.map((name) => markSelected(trayItem(name), m.pickFood === name)));
  foodTray.querySelectorAll('.life-tray-item').forEach((node) => {
    node.addEventListener('click', () => {
      if (Date.now() - S.lastDragEnd < 220) return;
      microQuickInsert(node.dataset.word);   // 톡 누르면 문이 열리고 용기에 담겨 바로 들어간다
    });
  });

  const containerChips = el('div', { class: 'life-containers' }, CONTAINERS.map((c) => {
    const node = el('button', {
      class: `life-container-chip${c.safe ? ' is-safe' : ' is-unsafe'}${m.pickContainer === c.key ? ' is-selected' : ''}`,
      type: 'button', dataset: { container: c.key, safe: c.safe ? '1' : '0' },
    }, [
      c.art ? artImg(c.art, { cls: 'life-container-img' }) : el('span', { class: `life-container-draw is-metal${c.key === '은박' ? ' is-foil' : ''}`, 'aria-hidden': 'true' }),
      el('span', { class: 'life-container-name', html: esc(c.label) }),
      el('span', { class: 'life-container-note', html: c.safe ? '✅ 넣을 수 있어요' : '⛔ 넣을 수 없어요' }),
    ]);
    node.addEventListener('click', () => {
      S.microwave.pickContainer = c.key;
      S.sel = {};
      if (!c.safe) {
        toast(`${c.label}은(는) 전자레인지에 넣을 수 없어요 — 불이 날 수 있어요`, 'warn', 2800);
      } else {
        toast(`${c.label}을(를) 골랐어요 — 음식을 누르면 이 용기에 담겨 들어가요`, 'ok', 2000);
      }
      render();
    });
    return node;
  }));

  const timeRow = el('div', { class: 'life-time-row' }, [10, 30, 60].map((sec) => {
    const btn = el('button', {
      class: `btn tiny life-time${m.seconds === sec ? ' is-active' : ''}`, type: 'button', dataset: { sec: String(sec) },
    }, [`${sec}초`]);
    btn.addEventListener('click', () => microTime(sec));
    return btn;
  }));
  const timeExtra = el('div', { class: 'life-actions-extra' }, [
    el('span', { class: 'life-actions-extra-label', html: `⏱️ ${microClockText(m.remaining)}` }),
    timeRow,
  ]);

  const side = el('aside', { class: 'life-side' }, [
    panelTitle('🍚 데울 음식', '누르면 문이 열리고 바로 들어가요'),
    foodTray,
    panelTitle('🥣 용기 — 넣을 수 있는 것만', '안전을 먼저 확인해요'),
    containerChips,
    panelTitle('📋 상태'),
    statusChips([
      ['문', m.open ? '열림' : '닫힘', m.open ? 'ok' : 'muted'],
      ['안', m.food ? `${m.food} / ${m.container}` : (m.pickFood ? `${m.pickFood} (넣기 전)` : '비었어요'), m.food ? 'ok' : 'muted'],
      ['남은 시간', m.running || m.remaining ? microClockText(m.remaining) : '—'],
      ['온도', tempLabel(m.temp), m.temp >= 2 ? 'warn' : 'muted'],
    ]),
  ]);

  return workspace(stage, actionBar([
    { act: 'door', label: m.open ? '🚪 문 닫기' : '🚪 문 열기', cls: 'primary' },
    { act: 'insert', label: '⬇️ 안에 넣기' },
    { act: 'start', label: '▶️ 시작' },
    { act: 'stop', label: '⏸️ 정지' },
    { act: 'take', label: '🧺 꺼내기' },
  ], { label: '📻 문 · 데우기', extra: timeExtra, hint: '음식을 톡 누르면 문이 열리고 들어가요. 10·30·60초를 누르면 문이 닫히고 바로 데워져요.' }), side);
}

/* 아래 음식을 톡 누르면 문이 (닫혀 있으면) 열리고 기본 접시(또는 고른 용기)에 담겨 바로 들어간다. */
function microQuickInsert(word) {
  const m = S.microwave;
  if (!word) return;
  if (m.running) {
    toast('데우는 중이에요 — 끝나면 넣을 수 있어요', 'warn', 2200);
    return;
  }
  const container = m.pickContainer || '접시';
  const info = CONTAINERS.find((c) => c.key === container);
  if (info && !info.safe) {
    m.notice = `⛔ ${info.label}은(는) 넣을 수 없어요. 금속은 전자레인지 안에서 불꽃이 튈 수 있어요. 그릇이나 접시를 골라 주세요.`;
    sayLine('그릇이나 접시를 골라 주세요');
    toast('금속 용기는 넣을 수 없어요 — 그릇이나 접시를 골라요', 'warn', 3000);
    render();
    return;
  }
  pushHistory('microwave');
  m.open = true;
  m.food = word;
  m.container = container;
  m.seconds = 0;
  m.remaining = 0;
  m.temp = 0;
  m.pickFood = null;
  m.pickContainer = null;
  m.notice = `${word}을(를) ${container}에 담아 넣었어요. 10·30·60초를 누르면 바로 데워져요.`;
  S.sel = {};
  sayWord(word);
  toast(`${word}을(를) ${container}에 담아 넣었어요`, 'ok', 2000);
  render();
}

function microDoor(force = null) {
  const m = S.microwave;
  if (m.running) {
    toast('데우는 중에는 문을 열 수 없어요 — 먼저 정지해요', 'warn', 2400);
    return;
  }
  pushHistory('microwave');
  m.open = force === null ? !m.open : Boolean(force);
  sayWord(m.open ? '열다' : '닫다');
  render();
}

function microInsert() {
  const m = S.microwave;
  const word = m.pickFood || (S.sel.kind === 'tray' ? S.sel.word : null);
  const container = m.pickContainer || (S.sel.kind === 'container' ? S.sel.container : null);
  if (m.running) { toast('데우는 중이에요', 'warn', 1800); return; }
  if (!word && !m.food) {
    toast('데울 음식을 먼저 골라요', 'warn', 2000);
    return;
  }
  const chosen = container || m.container || '접시';   // 용기를 고르지 않으면 기본 접시
  const info = CONTAINERS.find((c) => c.key === chosen);
  if (info && !info.safe) {
    m.notice = `⛔ ${info.label}은(는) 넣을 수 없어요. 금속은 전자레인지 안에서 불꽃이 튈 수 있어요. 그릇이나 접시를 골라 주세요.`;
    sayLine('그릇이나 접시를 골라 주세요');
    toast('금속 용기는 넣을 수 없어요 — 그릇이나 접시를 골라요', 'warn', 3000);
    render();
    return;
  }
  pushHistory('microwave');
  m.open = true;   // 문이 닫혀 있어도 버튼 한 번이면 열고 넣는다
  if (word) m.food = word;
  m.container = chosen;   // 그릇만 따로 넣었다면 그 안에 음식이 담긴 한 덩어리로 보인다
  m.notice = m.food ? `${m.food}을(를) ${m.container}에 담아 넣었어요. 10·30·60초를 누르면 바로 데워져요.` : '';
  m.pickFood = null;
  m.pickContainer = null;
  S.sel = {};
  sayWord(word || m.food || '');
  render();
}

/* 10·30·60초를 누르면 문이 열려 있어도 문을 닫고 바로 데우기 시작한다. */
function microTime(sec) {
  const m = S.microwave;
  if (m.running) {
    toast('데우는 중에는 시간을 바꿀 수 없어요', 'warn', 2000);
    return;
  }
  pushHistory('microwave');
  m.seconds = sec;
  m.remaining = sec;
  if (m.food) {
    m.open = false;
    m.running = true;
    m.notice = '데우는 중이에요. 남은 시간을 기다려요.';
    sayLine('데우는 중이에요. 기다려 주세요');
    toast(`${sec}초로 맞추고 바로 데우기 시작했어요`, 'ok', 2200);
  } else {
    toast(`${sec}초를 맞췄어요 — 데울 음식을 눌러 넣어요`, 'ok', 2200);
  }
  render();
}

function microStart() {
  const m = S.microwave;
  if (m.running) return;
  if (!m.food) { toast('먼저 데울 음식을 눌러 넣어요', 'warn', 2200); return; }
  pushHistory('microwave');
  if (!m.seconds) m.seconds = 30;   // 시간을 고르지 않았으면 30초로 시작한다
  m.open = false;                   // 문이 열려 있어도 자동으로 닫고 시작한다
  m.running = true;
  m.remaining = m.seconds;
  m.notice = '데우는 중이에요. 남은 시간을 기다려요.';
  sayLine('데우는 중이에요. 기다려 주세요');
  render();
}

function microStop() {
  const m = S.microwave;
  if (!m.running) return;
  m.running = false;
  m.notice = '멈췄어요. 다시 시작하거나 꺼낼 수 있어요.';
  render();
}

function microTake() {
  const m = S.microwave;
  if (m.running) { toast('데우는 중이에요 — 끝난 뒤에 꺼내요', 'warn', 2200); return; }
  if (!m.food) { toast('안에 음식이 없어요', 'warn', 1800); return; }
  pushHistory('microwave');
  const wasHot = m.temp >= 2;
  m.open = true;    // 문이 닫혀 있어도 바로 열고 꺼낸다
  m.food = null;
  m.container = null;
  m.remaining = 0;
  m.seconds = 0;
  m.notice = wasHot ? '뜨거우니 어른에게 도와달라고 해요.' : '';
  sayWord('꺼내다');
  toast(wasHot ? '뜨거워요 — 어른에게 도와달라고 해요' : '음식을 꺼냈어요', wasHot ? 'warn' : 'ok', 2200);
  render();
}

function microAction(act) {
  if (act === 'door') microDoor();
  else if (act === 'insert') microInsert();
  else if (act === 'start') microStart();
  else if (act === 'stop') microStop();
  else if (act === 'take') microTake();
}

/* ------------------------------------------------------------------ */
/* ⑥ 식탁                                                              */
/* ------------------------------------------------------------------ */

const TABLE_SLOTS = [
  { key: 'mom', label: '엄마 앞', person: '엄마' },
  { key: 'dad', label: '아빠 앞 (왼쪽)', person: '아빠' },
  { key: 'center', label: '가운데', person: null },
  { key: 'boy', label: '남자아이 앞 (오른쪽)', person: '남자아이' },
  { key: 'girl', label: '여자아이 앞', person: '여자아이' },
];
const TABLE_DISHES = ['접시', '그릇', '컵'];
const TABLE_FOODS = ['밥', '국', '사과', '빵', '김치', '고기', '우유', '주스'];
const DRINKS = ['우유', '주스', '물'];

function tableDishView(dish, slotKey) {
  if (!dish) return null;
  const isCup = dish.kind === '컵';
  const node = el('div', {
    class: `life-dish${S.sel.kind === 'dish' && S.sel.slot === slotKey ? ' is-selected' : ''}`,
    dataset: { slot: slotKey, kind: dish.kind, id: dish.id },
  }, [
    artImg(dish.kind, { cls: 'life-dish-img' }),
    el('div', { class: 'life-dish-foods' }, dish.foods.length ? dish.foods.map((food) => el('button', {
      class: `life-food-chip${S.sel.kind === 'food' && S.sel.slot === slotKey && S.sel.name === food.name ? ' is-selected' : ''}`,
      type: 'button', dataset: { slot: slotKey, name: food.name, qty: String(food.qty) },
    }, [
      artImg(food.name, { cls: 'life-food-chip-img' }),
      el('span', { html: `${esc(food.name)} ${food.qty > 0 ? `×${food.qty}` : '· 비었어요'}` }),
    ])) : [el('span', { class: 'life-empty', html: '음식을 담아요' })]),
  ]);
  node.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (Date.now() - S.lastDragEnd < 220) return;
    const chip = ev.target.closest('.life-food-chip');
    if (chip) {
      // 담긴 음식을 톡 누르면 바로 먹기 — 다 먹은 음식은 빈 그릇째 치운다
      S.sel = { kind: 'food', slot: slotKey, name: chip.dataset.name };
      const food = tableSelectedFood();
      if (food && food.qty > 0) tableEat(false, { tap: true });
      else tableClear({ tap: true });
      return;
    }
    if (S.sel.kind === 'tray' && S.sel.word) {
      // 음식을 고른 채 그릇을 누르면 그 그릇에 담긴다
      tablePlace(slotKey);
      return;
    }
    S.sel = { kind: 'dish', slot: slotKey };
    render();
  });
  node.dataset.drop = 'dish-food';
  node.dataset.slot = slotKey;
  return node;
}

function renderTable() {
  const t = S.table;
  const slotEl = (key) => {
    const info = TABLE_SLOTS.find((s) => s.key === key);
    const dish = t.slots[key];
    const node = el('div', {
      class: `life-mat life-mat-${key}${dish ? ' has-dish' : ''}`, dataset: { slot: key, drop: key },
      'aria-label': info.label,
    }, [
      el('span', { class: 'life-mat-label', html: esc(info.label) }),
      dish ? tableDishView(dish, key) : el('span', { class: 'life-mat-empty', html: '＋' }),
    ]);
    node.addEventListener('click', (ev) => {
      if (ev.target.closest('.life-dish')) return;
      if (Date.now() - S.lastDragEnd < 220) return;
      if (S.sel.kind === 'tray' && S.sel.word) { tablePlace(key); return; }
      // 자리를 먼저 눌러 두면 다음에 누르는 식기·음식이 그 자리에 놓인다 (안 눌러도 빈 자리 순서대로 놓인다)
      S.table.focus = S.table.focus === key ? null : key;
      toast(S.table.focus
        ? `${info.label}에 놓을 것을 아래에서 눌러요`
        : '자리 고르기를 풀었어요 — 빈 자리 순서대로 놓여요', 'ok', 2000);
      render();
    });
    node.classList.toggle('is-focus', S.table.focus === key);
    return node;
  };

  const tableTop = el('div', { class: 'life-tabletop' }, [
    el('div', { class: 'life-tabletop-inner' }, [slotEl('mom'), slotEl('dad'), slotEl('center'), slotEl('boy'), slotEl('girl')]),
    el('div', { class: 'life-person life-person-mom' }, [artImg('엄마', { cls: 'life-person-img' })]),
    el('div', { class: 'life-person life-person-dad' }, [artImg('아빠', { cls: 'life-person-img' })]),
    el('div', { class: 'life-person life-person-boy' }, [artImg('남자아이', { cls: 'life-person-img' })]),
    el('div', { class: 'life-person life-person-girl' }, [artImg('여자아이', { cls: 'life-person-img' })]),
    t.stain ? el('button', { class: 'life-stain', type: 'button', dataset: { act: 'wipe' }, 'aria-label': '식탁 얼룩 닦기' }, ['얼룩']) : null,
  ]);
  tableTop.querySelector('.life-stain')?.addEventListener('click', () => tableAction('wipe'));

  const cleared = el('div', { class: 'life-cleared' }, t.cleared.length
    ? t.cleared.map((name) => el('span', { class: 'life-cleared-item', html: esc(name) }))
    : [el('span', { class: 'life-empty', html: '치운 그릇이 여기 쌓여요' })]);

  const stage = el('div', { class: 'life-table-stage' }, [
    tableTop,
    el('div', { class: 'life-under-stage' }, [
      el('span', { class: 'life-under-label', html: '🧺 치울 곳' }), cleared,
    ]),
  ]);

  const dishTray = el('div', { class: 'life-tray life-tray-compact' }, TABLE_DISHES.map((name) => markSelected(trayItem(name, { act: '자리에 놓기' }), isSelected(name))));
  const foodTray = el('div', { class: 'life-tray' }, TABLE_FOODS.map((name) => markSelected(trayItem(name, { act: '그릇에 담기' }), isSelected(name))));
  [dishTray, foodTray].forEach((host) => {
    host.querySelectorAll('.life-tray-item').forEach((node) => {
      node.addEventListener('click', () => {
        if (Date.now() - S.lastDragEnd < 220) return;
        tableQuickPlace(node.dataset.word);   // 톡 누르면 빈 자리 순서대로 바로 놓인다
      });
    });
  });

  const selFood = tableSelectedFood();
  const side = el('aside', { class: 'life-side' }, [
    panelTitle('🍽️ 식기', '누르면 빈 자리에 바로 놓여요'),
    dishTray,
    panelTitle('🍎 음식', '누르면 그릇에 바로 담겨요'),
    foodTray,
    panelTitle('📋 상태', selFood ? `${selFood.name} ×${selFood.qty}` : (S.sel.slot ? TABLE_SLOTS.find((s) => s.key === S.sel.slot)?.label : '고른 것이 없어요')),
    statusChips([
      ['식기', `${Object.values(t.slots).filter(Boolean).length}개`],
      ['먹은', `${Object.values(t.slots).filter(Boolean).reduce((n, d) => n + d.foods.filter((f) => f.qty === 0).length, 0)}개`],
      ['치운', `${t.cleared.length}개`],
      ['얼룩', t.stain ? '있어요' : '없어요', t.stain ? 'warn' : 'muted'],
    ]),
  ]);

  return workspace(stage, actionBar([
    { act: 'eat', label: '🥄 먹기', cls: 'primary' },
    { act: 'drink', label: '🥤 마시기' },
    { act: 'share', label: '🍽️ 음식 나누기' },
    { act: 'clear', label: '🧺 빈 그릇 치우기' },
    { act: 'cloth', label: '🧽 행주 들기' },
    { act: 'wipe', label: '🧽 식탁 닦기' },
    { act: 'new', label: '🍽️ 새 식사 시작' },
  ], { label: '🥄 먹기 · 치우기', hint: '식기·음식을 톡 누르면 빈 자리 순서대로 놓여요. 담긴 음식을 톡 누르면 냠냠 먹고, 다 먹으면 한 번 더 눌러 치워요.' }), side);
}

/* 아래 식기·음식을 톡 누르면 자리를 일일이 찍지 않아도 빈 자리 순서대로 바로 놓인다.
   자리를 먼저 눌러 두었으면 그 자리에 놓는다. */
function tableQuickPlace(word) {
  const t = S.table;
  if (!word) return;
  const order = TABLE_SLOTS.map((s) => s.key);
  const labelOf = (k) => TABLE_SLOTS.find((s) => s.key === k)?.label || '';
  const focus = t.focus && order.includes(t.focus) ? t.focus : null;

  if (TABLE_DISHES.includes(word)) {
    const slot = focus && !t.slots[focus] ? focus : order.find((k) => !t.slots[k]);
    if (!slot) {
      toast('자리가 다 찼어요 — 빈 그릇을 먼저 치워요', 'warn', 2400);
      return;
    }
    pushHistory('table');
    t.slots[slot] = { id: uid('dish'), kind: word, foods: [] };
    t.started = true;
    t.focus = null;
    S.sel = {};
    sayWord(word);
    toast(`${labelOf(slot)}에 ${word}을(를) 놓았어요`, 'ok', 1800);
    render();
    return;
  }

  if (!TABLE_FOODS.includes(word)) {
    toast('식탁에는 식기와 음식만 올려요', 'warn', 2000);
    return;
  }

  const drink = DRINKS.includes(word);
  const fits = (k) => { const d = t.slots[k]; return Boolean(d) && (drink ? d.kind === '컵' : d.kind !== '컵'); };
  let slot = focus && fits(focus) ? focus : null;
  if (!slot) slot = order.find((k) => fits(k) && !t.slots[k].foods.some((f) => f.name === word)) || order.find(fits);
  let autoDish = null;
  if (!slot) {
    const empty = focus && !t.slots[focus] ? focus : order.find((k) => !t.slots[k]);
    if (!empty) {
      toast('자리가 다 찼어요 — 빈 그릇을 먼저 치워요', 'warn', 2400);
      return;
    }
    slot = empty;
    autoDish = drink ? '컵' : '그릇';   // 담을 그릇이 없으면 알맞은 그릇을 바로 놓고 담는다
  }
  pushHistory('table');
  if (autoDish) t.slots[slot] = { id: uid('dish'), kind: autoDish, foods: [] };
  const dish = t.slots[slot];
  const food = dish.foods.find((f) => f.name === word);
  if (food) food.qty = clamp(food.qty + 2, 0, 6);
  else dish.foods.push({ name: word, qty: 2 });
  t.started = true;
  t.focus = null;
  S.sel = { kind: 'food', slot, name: word };
  sayWord(word);
  toast(`${labelOf(slot)} ${dish.kind}에 ${word}을(를) 담았어요`, 'ok', 1800);
  render();
}

function tableSelectedFood() {
  if (S.sel.kind !== 'food') return null;
  const dish = S.table.slots[S.sel.slot];
  if (!dish) return null;
  return dish.foods.find((f) => f.name === S.sel.name) || null;
}

function tablePlace(slotKey) {
  const t = S.table;
  const word = S.sel.kind === 'tray' ? S.sel.word : null;
  const dish = t.slots[slotKey];
  if (!word) {
    toast('식기나 음식을 먼저 골라요', 'warn', 2000);
    return;
  }
  if (TABLE_DISHES.includes(word)) {
    if (dish) {
      toast('이미 식기가 있어요 — 빈 곳을 골라요', 'warn', 2200);
      return;
    }
    pushHistory('table');
    t.slots[slotKey] = { id: uid('dish'), kind: word, foods: [] };
    t.started = true;
    S.sel = {};
    sayWord(word);
    render();
    return;
  }
  if (TABLE_FOODS.includes(word)) {
    if (!dish) {
      toast('먼저 접시나 그릇을 놓아요', 'warn', 2200);
      return;
    }
    if (dish.kind === '컵' && !DRINKS.includes(word)) {
      toast('컵에는 마실 것만 따라요', 'warn', 2200);
      return;
    }
    if (dish.kind !== '컵' && DRINKS.includes(word)) {
      toast('음료는 컵에 따라요', 'warn', 2200);
      return;
    }
    pushHistory('table');
    const food = dish.foods.find((f) => f.name === word);
    if (food) food.qty = clamp(food.qty + 2, 0, 6);
    else dish.foods.push({ name: word, qty: 2 });
    t.started = true;
    S.sel = { kind: 'food', slot: slotKey, name: word };
    sayWord(word);
    render();
    return;
  }
  toast('식탁에는 식기와 음식만 올려요', 'warn', 2000);
}

function tableEat(drink = false, { tap = false } = {}) {
  const food = tableSelectedFood();
  if (!food) {
    toast('먹을 음식을 먼저 골라요', 'warn', 2200);
    return;
  }
  if (food.qty <= 0) {
    toast('이미 다 먹었어요', 'warn', 1800);
    return;
  }
  pushHistory('table');
  food.qty -= 1;
  sayWord(drink ? '마시다' : '먹다');
  const yum = tap ? '냠냠! ' : '';
  if (food.qty === 0) {
    S.table.stain = true;
    toast(`${yum}${food.name}을(를) 다 먹었어요 — 빈 그릇이에요`, 'ok', 2200);
  } else {
    toast(`${yum}${food.name} 한 번 ${drink ? '마셨어요' : '먹었어요'} — ${food.qty} 남았어요`, 'ok', 1800);
  }
  render();
}

function tableShare() {
  const t = S.table;
  const food = tableSelectedFood();
  if (!food || food.qty <= 0) {
    toast('나눌 음식을 먼저 골라요', 'warn', 2200);
    return;
  }
  const targets = Object.entries(t.slots).filter(([key, dish]) => dish && key !== S.sel.slot && dish.kind !== '컵');
  if (!targets.length) {
    toast('나눠 줄 다른 그릇을 먼저 놓아요', 'warn', 2400);
    return;
  }
  const [key, dish] = targets[0];
  pushHistory('table');
  food.qty -= 1;
  const other = dish.foods.find((f) => f.name === food.name);
  if (other) other.qty += 1;
  else dish.foods.push({ name: food.name, qty: 1 });
  sayWord('놓다');
  toast(`${food.name}을(를) ${TABLE_SLOTS.find((s) => s.key === key).label} 그릇으로 나눴어요`, 'ok', 2400);
  render();
}

function tableClear({ tap = false } = {}) {
  const t = S.table;
  const slot = S.sel.slot;
  const dish = slot ? t.slots[slot] : null;
  if (!dish) {
    toast('치울 그릇을 먼저 골라요', 'warn', 2200);
    return;
  }
  const empty = dish.foods.every((f) => f.qty === 0) || dish.foods.length === 0;
  if (!empty) {
    toast('아직 음식이 남아 있어요 — 다 먹은 뒤에 치워요', 'warn', 2400);
    return;
  }
  pushHistory('table');
  t.cleared.push(dish.kind);
  t.slots[slot] = null;
  S.sel = {};
  sayWord('닦다');
  toast(tap ? '다 먹어서 빈 그릇을 치웠어요' : '빈 그릇을 치웠어요', 'ok', 1800);
  render();
}

function tableCloth() {
  S.sel = { kind: 'tool', tool: '행주' };
  toast('행주를 들었어요 — 식탁 얼룩을 눌러 닦아요', 'ok', 2200);
  render();
}

function tableWipe() {
  const t = S.table;
  if (!t.stain) {
    toast('식탁이 깨끗해요 — 닦을 얼룩이 없어요', 'ok', 2000);
    return;
  }
  pushHistory('table');
  t.stain = false;
  sayWord('닦다');
  toast('행주로 식탁을 닦았어요 — 깨끗해졌어요', 'ok', 2200);
  render();
}

function tableNew() {
  const fresh = freshTable();
  Object.assign(S.table, fresh);
  S.sel = {};
  sayLine('새 식사를 시작해요');
  toast('새 식사를 시작해요', 'ok', 2000);
  render();
}

function tableAction(act) {
  if (act === 'eat') tableEat(false);
  else if (act === 'drink') tableEat(true);
  else if (act === 'share') tableShare();
  else if (act === 'clear') tableClear();
  else if (act === 'cloth') tableCloth();
  else if (act === 'wipe') tableWipe();
  else if (act === 'new') tableNew();
}

/* ------------------------------------------------------------------ */
/* 지시 수행 모드                                                       */
/* ------------------------------------------------------------------ */

const INSTRUCTIONS = {
  fridge: [
    { text: '냉장고 문을 열어 보세요.', check: () => S.fridge.open },
    { text: '사과를 위칸에 넣어 보세요.', check: () => S.fridge.slots.top.includes('사과') },
    { text: '우유를 가운데칸에 넣어 보세요.', check: () => S.fridge.slots.mid.includes('우유') },
    { text: '냉장고 문을 닫아 보세요.', check: () => !S.fridge.open },
  ],
  sink: [
    { text: '수도꼭지를 틀어 물을 틀어 보세요.', check: () => S.sink.water },
    { text: '수세미에 세제를 묻혀 보세요.', check: () => S.sink.soap },
    { text: '접시를 문질러 거품을 내 보세요.', check: () => S.sink.items.some((i) => i.word === '접시' && i.foam > 0) },
    { text: '접시를 물로 헹궈 보세요.', check: () => S.sink.items.some((i) => i.word === '접시' && i.dirt === 0) },
    { text: '깨끗한 접시를 건조대에 놓아 보세요.', check: () => S.sink.items.some((i) => i.word === '접시' && i.place === 'rack') },
  ],
  board: [
    { text: '사과를 도마 위에 놓아 보세요.', check: () => S.board.pieces.some((p) => p.word === '사과') },
    { text: '사과를 두 조각으로 잘라 보세요.', check: () => boardPiecesOf('사과').length >= 2 },
    { text: '사과를 네 조각으로 잘라 보세요.', check: () => boardPiecesOf('사과').length >= 4 },
    { text: '자른 사과 두 조각을 접시에 담아 보세요.', check: () => S.board.plate.filter((p) => p.word === '사과').length >= 2 },
    { text: '남은 사과 조각을 모두 접시에 담아 보세요.', check: () => S.board.pieces.length === 0 && S.board.plate.length >= 4 },
  ],
  stove: [
    { text: '냄비를 가스레인지에 올려 보세요.', check: () => S.stove.pan === '냄비' },
    { text: '고기를 냄비에 넣어 보세요.', check: () => S.stove.items.some((i) => i.word === '고기') },
    { text: '불을 켜 보세요.', check: () => S.stove.fire },
    { text: '고기를 뒤집개로 뒤집어 보세요.', check: () => S.stove.items.some((i) => i.word === '고기' && i.side === 'back') },
    { text: '불을 끄고 그릇에 담아 보세요.', check: () => !S.stove.fire && S.stove.plate.length > 0 },
  ],
  microwave: [
    { text: '전자레인지 문을 열어 보세요.', check: () => S.microwave.open },
    { text: '밥을 그릇에 담아 넣어 보세요.', check: () => S.microwave.food === '밥' && Boolean(S.microwave.container) },
    { text: '문을 닫아 보세요.', check: () => !S.microwave.open },
    { text: '30초를 맞춰 보세요.', check: () => S.microwave.seconds === 30 },
    { text: '시작을 눌러 데워 보세요.', check: () => S.microwave.running || (S.microwave.remaining === 0 && S.microwave.temp > 0) },
  ],
  table: [
    { text: '엄마 앞에 접시를 놓아 보세요.', check: () => S.table.slots.mom?.kind === '접시' },
    { text: '엄마 접시에 밥을 담아 보세요.', check: () => S.table.slots.mom?.foods.some((f) => f.name === '밥') },
    { text: '남자아이 앞에 컵을 놓아 보세요.', check: () => S.table.slots.boy?.kind === '컵' },
    { text: '남자아이 컵에 우유를 따라 보세요.', check: () => S.table.slots.boy?.foods.some((f) => f.name === '우유') },
    { text: '엄마의 밥을 한 번 먹어 보세요.', check: () => { const f = S.table.slots.mom?.foods.find((x) => x.name === '밥'); return Boolean(f) && f.qty < 2; } },
    { text: '엄마의 빈 그릇을 치워 보세요.', check: () => S.table.cleared.length > 0 },
  ],
};

function directList() {
  return INSTRUCTIONS[S.area] || [];
}

function directIndex() {
  return S.direct.idx;
}

function resetDirect() {
  S.direct = { idx: 0, done: [], running: false, armed: true, armedFor: -1 };
}

function safeCheck(ins) {
  try { return Boolean(ins.check()); } catch { return false; }
}

/* 지시를 내놓는 순간의 상태를 기준으로 삼는다 — 이미 되어 있던 일은 그 지시로 치지 않는다. */
function armDirect() {
  const list = directList();
  const ins = list[S.direct.idx];
  S.direct.armedFor = S.direct.idx;
  S.direct.armed = !ins || !safeCheck(ins);
}

function speakCurrent() {
  const list = directList();
  const ins = list[S.direct.idx];
  if (!ins) return;
  sayLine(ins.text);
}

function advanceDirect() {
  const list = directList();
  const idx = S.direct.idx;
  if (idx >= list.length) return;
  const nextIdx = idx + 1;
  S.direct.idx = nextIdx < list.length ? nextIdx : list.length;
  armDirect();
  renderDirect();
  if (nextIdx < list.length) speakCurrent();
  else sayLine('지시를 모두 해냈어요. 잘했어요');
}

function renderDirect() {
  const card = S.refs.directCard;
  if (!card) return;
  if (S.mode !== 'direct') {
    card.hidden = true;
    card.innerHTML = '';
    return;
  }
  card.hidden = false;
  card.innerHTML = '';

  if (!S.area) {
    card.append(el('div', { class: 'life-direct-empty' }, [
      el('span', { class: 'life-direct-emoji', html: '🗣️' }),
      el('div', {}, [
        el('b', { html: '지시 수행 모드' }),
        el('p', { html: '아래 주방에서 활동을 열면 목표 지시가 하나씩 나와요. 치료사가 지시를 골라 음성으로 들려주고, 아동이 해내면 칭찬하고 다음 지시로 이어져요.' }),
      ]),
    ]));
    return;
  }

  const list = directList();
  const idx = S.direct.idx;
  const done = S.direct.done;
  const finished = idx >= list.length;

  if (finished) {
    card.append(el('div', { class: 'life-direct-done' }, [
      el('span', { class: 'life-direct-emoji', html: '🎉' }),
      el('div', {}, [
        el('b', { html: '지시를 모두 해냈어요!' }),
        el('p', { html: `${AREA_BY_KEY[S.area].name} 활동의 목표 지시 ${list.length}개를 끝냈어요.` }),
      ]),
      el('button', {
        class: 'btn tiny primary life-direct-restart', type: 'button',
        onclick: () => { resetDirect(); armDirect(); renderDirect(); speakCurrent(); },
      }, ['↺ 처음부터']),
    ]));
    return;
  }

  const ins = list[idx];
  const isDone = done.includes(idx);
  const isLast = idx === list.length - 1;
  const dots = el('div', { class: 'life-direct-dots' }, list.map((_, i) => el('span', {
    class: `life-direct-dot${done.includes(i) ? ' is-done' : ''}${i === idx ? ' is-current' : ''}`,
  })));

  const pick = el('select', { class: 'select life-direct-pick', 'aria-label': '목표 지시 고르기' });
  list.forEach((item, i) => pick.append(el('option', { value: String(i) }, [`${i + 1}. ${item.text}`])));
  pick.value = String(idx);
  pick.addEventListener('change', () => {
    S.direct.idx = Number(pick.value);
    armDirect();
    renderDirect();
    speakCurrent();
  });

  /* 지시를 내놓을 때 이미 그렇게 되어 있었다면, 한 번 다르게 만든 뒤 해야 완료로 인정한다. */
  const waiting = !isDone && !S.direct.armed && safeCheck(ins);
  const waitNote = waiting
    ? el('p', { class: 'life-direct-wait', html: '👀 이미 그렇게 되어 있어요 — 한 번 다르게 해 본 뒤 다시 해 보면 완료돼요' })
    : null;

  /* 지시를 해내면 스스로 넘어가지 않고, 큰 [다음 지시 →] 버튼을 눌렀을 때만 넘어간다. */
  const doneBox = isDone ? el('div', { class: 'life-direct-done-row' }, [
    el('span', { class: 'life-direct-praise-badge', html: '👏 잘했어요!' }),
    el('button', {
      class: 'btn primary life-direct-next', type: 'button',
      onclick: () => advanceDirect(),
    }, [isLast ? '🎉 완료 →' : '다음 지시 →']),
  ]) : null;

  const row = el('div', { class: 'life-direct-body' }, [
    el('div', { class: 'life-direct-top' }, [
      el('span', { class: 'life-direct-step', html: `지시 ${idx + 1} / ${list.length}` }),
      dots,
    ]),
    el('p', { class: `life-direct-text${isDone ? ' is-done' : ''}`, html: esc(ins.text) }),
    waitNote,
    doneBox,
    el('div', { class: 'life-direct-actions' }, [
      el('button', { class: 'btn tiny ghost life-direct-say', type: 'button', onclick: () => speakCurrent() }, ['🔊 다시 듣기']),
      isDone ? null : el('button', {
        class: 'btn tiny ghost life-direct-skip', type: 'button',
        onclick: () => advanceDirect(),
      }, ['건너뛰기 →']),
      pick,
    ]),
  ]);
  card.append(row);
}

function checkDirect() {
  if (S.mode !== 'direct' || !S.area) return;
  const list = directList();
  const idx = S.direct.idx;
  if (idx >= list.length || S.direct.done.includes(idx)) return;
  const ins = list[idx];
  if (S.direct.armedFor !== idx) armDirect();   // 지시가 새로 나왔으면 그때 상태를 기준으로 다시 잠근다
  const ok = safeCheck(ins);
  if (!S.direct.armed) {
    /* 지시가 나온 순간 이미 되어 있었다 — ‘안 된 상태’를 한 번 거친 뒤에만 완료로 친다. */
    if (!ok) { S.direct.armed = true; renderDirect(); }
    return;
  }
  if (!ok) return;
  S.direct.done.push(idx);
  renderDirect();
  toast('잘했어요! 👏', 'ok', 1600);
  sayLine('잘했어요');
}

/* ------------------------------------------------------------------ */
/* 가상 시간 (익힘 · 데우기)                                            */
/* ------------------------------------------------------------------ */

function tickLife() {
  if (!S.area) return;
  if (S.area === 'stove') tickStove();
  else if (S.area === 'microwave') tickMicro();
}

function tickStove() {
  const st = S.stove;
  if (!st.fire || !st.items.length) return;
  let changed = false;
  st.items.forEach((item) => {
    if (item.side === 'front' && item.front < 2) { item.front += 1; changed = true; }
    else if (item.side === 'back' && item.back < 2) { item.back += 1; changed = true; }
  });
  if (!changed) return;
  patchStove();
}

function tickMicro() {
  const m = S.microwave;
  if (!m.running) return;
  m.remaining = Math.max(0, m.remaining - 4);   // 가상 시간 — 0.5초에 4초
  if (m.remaining === 0) {
    m.running = false;
    m.open = true;   // 다 되면 문이 열려서, 아이가 안의 음식을 톡 눌러 바로 꺼낼 수 있다
    m.temp = clamp(m.temp + 1, 0, 2);
    m.notice = m.temp >= 2
      ? '🔥 뜨겁다! 어른에게 도와달라고 해요. 맨손으로 만지지 않아요.'
      : `${m.food || '음식'}이(가) ${tempLabel(m.temp)}해졌어요. 음식을 톡 눌러 꺼내요.`;
    toast(`다 됐어요! ${tempLabel(m.temp)}`, 'ok', 2600);
    sayLine('다 됐어요');
    render();   // 문이 열린 모습까지 한 번에 다시 그린다
    checkDirect();
    return;
  }
  patchMicro();
  checkDirect();
}

/* 화면을 통째로 다시 그리지 않고 숫자·배지만 갱신한다 (애니메이션 유지) */
function patchStove() {
  const st = S.stove;
  document.querySelectorAll('#view-life .life-pan-item').forEach((node) => {
    const item = st.items.find((i) => i.id === node.dataset.id);
    if (!item) return;
    const active = item.side === 'front' ? item.front : item.back;
    node.classList.remove('is-raw', 'is-cooking', 'is-done');
    node.classList.add(`is-${stoveStageClass(item)}`);
    const badge = node.querySelector('.life-pan-item-badge');
    if (badge) badge.textContent = `${item.side === 'front' ? '앞면' : '뒷면'} ${doneLabel(active)}`;
    if (item.word === '물' && active >= 1 && !node.querySelector('.life-bubbles')) {
      node.append(el('span', { class: 'life-bubbles', html: '🫧' }));
    }
  });
  const steam = document.querySelector('#view-life .life-steam');
  const water = st.items.find((i) => i.word === '물');
  const boiling = water && Math.max(water.front, water.back) >= 1;
  if (boiling && !steam) {
    document.querySelector('#view-life .life-pan')?.append(el('span', { class: 'life-steam', html: '💨 끓고 있어요' }));
  } else if (!boiling && steam) {
    steam.remove();
  }
  checkDirect();
}

function patchMicro() {
  const m = S.microwave;
  const clock = document.querySelector('#view-life .life-micro-clock');
  if (clock) clock.textContent = microClockText(m.remaining);
  const label = document.querySelector('#view-life .life-micro-bubble-label');
  if (label) label.textContent = m.running ? '데우는 중…' : m.temp > 0 && m.remaining === 0 ? '다 됐어요' : '준비됨';
  const btn = document.querySelector('#view-life .life-micro-bubble');
  if (btn) btn.classList.toggle('is-on', m.running);
  const microEl = document.querySelector('#view-life .life-micro');
  if (microEl) {
    microEl.classList.toggle('is-running', m.running);
    microEl.classList.toggle('is-open', m.open);
  }
  const turntable = document.querySelector('#view-life .life-micro-turntable');
  if (turntable) turntable.classList.toggle('is-spinning', m.running);
  const cav = document.querySelector('#view-life .life-micro-cavity');
  if (cav) {
    cav.classList.toggle('is-running', m.running);
    cav.classList.toggle('is-open', m.open);
  }
  const temp = document.querySelector('#view-life .life-temp-badge');
  if (temp) {
    temp.dataset.temp = String(m.temp);
    temp.textContent = `🌡️ ${tempLabel(m.temp)}`;
  }
  const notice = document.querySelector('#view-life .life-notice');
  if (notice) notice.innerHTML = esc(m.notice);
  else if (m.notice) document.querySelector('#view-life .life-micro-readout')?.append(el('div', { class: 'life-notice', role: 'status', html: m.notice }));
}

function patchSink() {
  const sk = S.sink;
  document.querySelectorAll('#view-life .life-wash').forEach((node) => {
    const item = sk.items.find((i) => i.id === node.dataset.id);
    if (!item) return;
    const badge = sinkBadge(item);
    node.dataset.state = badge.tone;
    node.classList.remove('is-dirty', 'is-foam', 'is-clean');
    node.classList.add(`is-${badge.tone}`);
    const b = node.querySelector('.life-badge');
    if (b) { b.textContent = badge.text; b.className = `life-badge is-${badge.tone}`; }
    node.querySelector('.life-foam')?.remove();
    if (item.foam > 0) node.append(el('span', { class: 'life-foam', html: '🫧'.repeat(item.foam) }));
    node.querySelector('.life-dirt')?.remove();
    if (item.dirt >= 2 && item.foam === 0) node.append(el('span', { class: 'life-dirt', 'aria-hidden': 'true' }));
  });
}

/* ------------------------------------------------------------------ */
/* 끌기 · 놓기 (터치와 마우스 공통)                                     */
/* ------------------------------------------------------------------ */

let drag = null;

function wireDrag() {
  const host = S.refs.host;
  if (!host || host.dataset.dragWired === '1') return;
  host.dataset.dragWired = '1';

  host.addEventListener('pointerdown', (ev) => {
    const src = ev.target.closest('[data-drag]');
    if (!src || ev.button === 2) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches && src.dataset.kind === 'knife') return;
    const ghost = el('div', { class: 'life-ghost' }, [src.dataset.word || src.dataset.kind || '옮기기']);
    document.body.append(ghost);
    drag = {
      src, ghost,
      kind: src.dataset.kind || 'drag',
      id: src.dataset.id || '',
      word: src.dataset.word || '',
      startX: ev.clientX, startY: ev.clientY, moved: false,
    };
    moveGhost(ev.clientX, ev.clientY);
    try { src.setPointerCapture?.(ev.pointerId); } catch { /* 무시 */ }
  });

  host.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const dist = Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY);
    if (dist > 8) drag.moved = true;
    if (drag.moved) {
      ev.preventDefault();
      moveGhost(ev.clientX, ev.clientY);
      drag.src.classList.add('is-dragging');
    }
  });

  host.addEventListener('pointerup', (ev) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    d.ghost.remove();
    d.src.classList.remove('is-dragging');
    if (!d.moved) return;
    S.lastDragEnd = Date.now();
    const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-drop]');
    if (target) handleDrop(d, target);
  });

  host.addEventListener('pointercancel', () => {
    if (!drag) return;
    drag.ghost.remove();
    drag.src.classList.remove('is-dragging');
    drag = null;
  });
}

function moveGhost(x, y) {
  if (!drag) return;
  drag.ghost.style.left = `${x}px`;
  drag.ghost.style.top = `${y}px`;
}

function handleDrop(d, target) {
  const drop = target.dataset.drop;
  const area = S.area;
  if (area === 'fridge') {
    if (drop === 'top' || drop === 'mid' || drop === 'bot') {
      if (d.kind === 'tray') fridgePut(drop, d.word);
      else if (d.kind === 'fridge-item') fridgeMove(d.id, drop);
    } else if (drop === 'door' && d.kind === 'tray') {
      fridgeQuickPut(d.word);   // 문이 닫혀 있어도 문에 끌어다 놓으면 열리며 들어간다
    } else if (drop === 'bench' && d.kind === 'fridge-item' && !String(d.id).startsWith('bench:')) {
      fridgeTakeAt(d.id);       // 냉장고 안 음식을 꺼낸 음식 자리로 끌어내기
    }
    return;
  }
  if (area === 'sink') {
    if (d.kind === 'tray' && (drop === 'basin' || drop === 'rack')) {
      S.sel = { kind: 'tray', word: d.word };
      sinkAdd(d.word);
    } else if (d.kind === 'wash' && drop === 'rack') {
      S.sel = { kind: 'wash', id: d.id, word: d.word };
      sinkPlace('rack');
    } else if (d.kind === 'scrub' && target.closest('.life-wash')) {
      S.sel = { kind: 'wash', id: target.dataset.id, word: target.dataset.word };
      sinkScrub();
    }
    return;
  }
  if (area === 'board') {
    if (drop === 'board' && d.kind === 'tray') boardAdd(d.word);
    else if (drop === 'board' && d.kind === 'piece') {
      const piece = S.board.plate.find((p) => p.id === d.id);
      if (piece) { S.sel = { kind: 'piece', id: piece.id, word: piece.word }; boardBack(); }
    } else if (d.kind === 'knife' && target.closest('.life-cuttingboard')) {
      boardCut();
    }
    return;
  }
  if (area === 'stove') {
    if (d.kind === 'tray') stoveAdd(d.word);
    return;
  }
  if (area === 'microwave') {
    if (drop === 'micro') {
      if (d.kind === 'tray') { S.sel = { kind: 'tray', word: d.word }; microInsert(); }
    }
    return;
  }
  if (area === 'table') {
    if (d.kind === 'tray' && drop) {
      S.sel = { kind: 'tray', word: d.word };
      tablePlace(drop);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 디버그                                                              */
/* ------------------------------------------------------------------ */

export const __lifeDebug = {
  state: S,
  instructions: INSTRUCTIONS,
  areas: AREAS,
  resetAll: () => resetArea(null),
};

