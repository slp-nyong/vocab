// 어휘 놀이터 · ① 어휘 배움터 (Phase 2)
// 품사·의미 범주·장소·검색으로 어휘를 찾아 그림 카드로 제시하고,
// 카드를 눌러 큰 그림·상태별 그림·관련 어휘·예문을 보고 듣는 중재 화면.
// 모든 자료는 공통 DB(store.words / defaultImageUrl / assetsOfWord / stateLabel)를 그대로 쓴다.

import { $, el, esc, toast, openModal } from './utils.js';
import { store, defaultImageUrl, stateImageUrl } from './db.js?v=16';
import { POS_LIST, PLACES, UNCATEGORIZED, stateLabel } from './config.js';
import { placeholderArt } from './art.js';

/* ------------------------------------------------------------------ */
/* 저장 키 · 기본값                                                     */
/* ------------------------------------------------------------------ */

const SETTINGS_KEY = 'vocab-learn-settings';
const GOALS_KEY = 'vocab-learn-goals';

const DEFAULT_SETTINGS = {
  showName: true,   // 어휘명 표시
  tts: true,        // 이름·문장 음성
  rate: 1.0,        // 음성 속도 (0.75 느리게 / 1.00 보통 / 1.15 빠르게)
  count: 'all',     // 제시 개수 all | 1 | 2 | 4 | 6 | 8
  shuffle: false,   // 고정 순서 / 무작위 섞기
  onlyGoals: false, // 전체 어휘 / 목표 어휘만
  barCollapsed: false, // 치료사 설정 바 접힘
};

const COUNT_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: '1', label: '1개' },
  { value: '2', label: '2개' },
  { value: '4', label: '4개' },
  { value: '6', label: '6개' },
  { value: '8', label: '8개' },
];

const RATE_OPTIONS = [
  { value: 0.75, label: '느리게 0.75x' },
  { value: 1, label: '보통 1.00x' },
  { value: 1.15, label: '빠르게 1.15x' },
];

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
  let saved = {};
  let hadSaved = false;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') { saved = parsed; hadSaved = true; }
    }
  } catch {
    saved = {};
  }
  const merged = { ...DEFAULT_SETTINGS, ...saved };
  // 처음 여는 화면이 좁은 기기면 설정 바를 접어 두고, 카드가 먼저 보이게 한다.
  if (!hadSaved) merged.barCollapsed = typeof window !== 'undefined' && window.innerWidth < 720;
  if (!RATE_OPTIONS.some((o) => o.value === Number(merged.rate))) merged.rate = DEFAULT_SETTINGS.rate;
  if (!COUNT_OPTIONS.some((o) => o.value === String(merged.count))) merged.count = DEFAULT_SETTINGS.count;
  merged.showName = Boolean(merged.showName);
  merged.tts = Boolean(merged.tts);
  merged.shuffle = Boolean(merged.shuffle);
  merged.onlyGoals = Boolean(merged.onlyGoals);
  merged.barCollapsed = Boolean(merged.barCollapsed);
  return merged;
}

function loadGoals() {
  const saved = readJson(GOALS_KEY, []);
  return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []);
}

/* ------------------------------------------------------------------ */
/* 모듈 상태                                                           */
/* ------------------------------------------------------------------ */

const state = {
  q: '',
  pos: '',
  category: '',
  place: '',
  settings: loadSettings(),
  goals: loadGoals(),
  order: [],        // 무작위 섞기 순서 (어휘 id 배열)
  page: 1,
  mounted: false,
  refs: null,       // 화면 요소 참조
  modal: null,      // { api, ids, idx, viewState, peek }
  opening: false,
};

function saveSettings() {
  writeJson(SETTINGS_KEY, state.settings);
}

function saveGoals() {
  writeJson(GOALS_KEY, [...state.goals]);
}

/* ------------------------------------------------------------------ */
/* 음성 — 시드 83어휘는 자연 음성 MP3, 그 밖의 어휘는 브라우저 TTS         */
/* ------------------------------------------------------------------ */

const AUDIO_BASE = 'assets/audio/';

// 시드 83어휘의 자연 음성 파일 (edge-tts ko-KR-SunHiNeural · 이름 83 + 예문 83 = 166개).
// 파일 이름은 시드 어휘 id를 쓰고, 찾을 때는 어휘명으로 연결한다.
// (js/seed.js SEED_TABLE 순서, 예문은 아래 EXAMPLES)
const AUDIO_WORDS = {
  '냉장고': 'voc_seed_20612_1', '가스레인지': 'voc_seed_11884_2', '인덕션': 'voc_seed_45179_3', '전자레인지': 'voc_seed_41156_4',
  '밥솥': 'voc_seed_42688_5', '식탁': 'voc_seed_99876_6', '의자': 'voc_seed_33080_7', '싱크대': 'voc_seed_58565_8',
  '숟가락': 'voc_seed_68860_9', '젓가락': 'voc_seed_33424_10', '포크': 'voc_seed_35168_11', '컵': 'voc_seed_52981_12',
  '접시': 'voc_seed_37611_13', '그릇': 'voc_seed_28111_14', '냄비': 'voc_seed_51520_15', '프라이팬': 'voc_seed_39824_16',
  '국자': 'voc_seed_27395_17', '칼': 'voc_seed_52860_18', '도마': 'voc_seed_74180_19', '뒤집개': 'voc_seed_86159_20',
  '밥': 'voc_seed_48165_21', '빵': 'voc_seed_48757_22', '계란': 'voc_seed_18044_23', '김밥': 'voc_seed_31013_24',
  '국': 'voc_seed_44397_25', '김치': 'voc_seed_35672_26', '고기': 'voc_seed_16528_27', '물': 'voc_seed_47932_28',
  '우유': 'voc_seed_27760_29', '주스': 'voc_seed_44840_30', '사과': 'voc_seed_73328_31', '바나나': 'voc_seed_16884_32',
  '포도': 'voc_seed_27832_33', '딸기': 'voc_seed_82744_34', '귤': 'voc_seed_44516_35', '수박': 'voc_seed_88477_36',
  '당근': 'voc_seed_64867_37', '양파': 'voc_seed_21915_38', '감자': 'voc_seed_16576_39', '오이': 'voc_seed_23504_40',
  '수세미': 'voc_seed_31672_41', '행주': 'voc_seed_46067_42', '주방세제': 'voc_seed_81553_43', '엄마': 'voc_seed_17028_44',
  '아빠': 'voc_seed_14236_45', '남자아이': 'voc_seed_80312_46', '여자아이': 'voc_seed_62516_47', '할아버지': 'voc_seed_81792_48',
  '할머니': 'voc_seed_17264_49', '아기': 'voc_seed_10092_50', '먹다': 'voc_seed_23659_51', '마시다': 'voc_seed_97360_52',
  '씻다': 'voc_seed_11017_53', '자르다': 'voc_seed_13120_54', '요리하다': 'voc_seed_72420_55', '닦다': 'voc_seed_65534_56',
  '설거지하다': 'voc_seed_38848_57', '열다': 'voc_seed_16752_58', '닫다': 'voc_seed_65689_59', '넣다': 'voc_seed_51553_60',
  '꺼내다': 'voc_seed_35564_61', '놓다': 'voc_seed_55025_62', '굽다': 'voc_seed_22599_63', '끓이다': 'voc_seed_07235_64',
  '크다': 'voc_seed_99832_65', '작다': 'voc_seed_29555_66', '깨끗하다': 'voc_seed_29883_67', '더럽다': 'voc_seed_23515_68',
  '위': 'voc_seed_50948_69', '아래': 'voc_seed_12500_70', '안': 'voc_seed_50504_71', '밖': 'voc_seed_48150_72',
  '물병': 'voc_seed_34229_73', '주전자': 'voc_seed_83784_74', '가위': 'voc_seed_15940_75', '쓰레기통': 'voc_seed_53725_76',
  '키친타월': 'voc_seed_72140_77', '앞치마': 'voc_seed_40590_78', '따르다': 'voc_seed_92576_79', '까다': 'voc_seed_29016_80',
  '앉다': 'voc_seed_11451_81', '섞다': 'voc_seed_78374_82', '젓다': 'voc_seed_33585_83',
};

const AUDIO_IDS = new Set(Object.values(AUDIO_WORDS));

// ③ 생활 속 어휘의 지시 30문장 + 안내·칭찬 6문장 (같은 edge-tts ko-KR-SunHiNeural 음성).
// 파일 이름 l_01 … l_36 — 문장을 그대로 열쇠로 쓴다. 지시 문장을 고치면 이 표도 함께 고친다.
const AUDIO_LINES = {
  '냉장고 문을 열어 보세요.': 'l_01',
  '사과를 위칸에 넣어 보세요.': 'l_02',
  '우유를 가운데칸에 넣어 보세요.': 'l_03',
  '냉장고 문을 닫아 보세요.': 'l_04',
  '수도꼭지를 틀어 물을 틀어 보세요.': 'l_05',
  '수세미에 세제를 묻혀 보세요.': 'l_06',
  '접시를 문질러 거품을 내 보세요.': 'l_07',
  '접시를 물로 헹궈 보세요.': 'l_08',
  '깨끗한 접시를 건조대에 놓아 보세요.': 'l_09',
  '사과를 도마 위에 놓아 보세요.': 'l_10',
  '사과를 두 조각으로 잘라 보세요.': 'l_11',
  '사과를 네 조각으로 잘라 보세요.': 'l_12',
  '자른 사과 두 조각을 접시에 담아 보세요.': 'l_13',
  '남은 사과 조각을 모두 접시에 담아 보세요.': 'l_14',
  '냄비를 가스레인지에 올려 보세요.': 'l_15',
  '고기를 냄비에 넣어 보세요.': 'l_16',
  '불을 켜 보세요.': 'l_17',
  '고기를 뒤집개로 뒤집어 보세요.': 'l_18',
  '불을 끄고 그릇에 담아 보세요.': 'l_19',
  '전자레인지 문을 열어 보세요.': 'l_20',
  '밥을 그릇에 담아 넣어 보세요.': 'l_21',
  '문을 닫아 보세요.': 'l_22',
  '30초를 맞춰 보세요.': 'l_23',
  '시작을 눌러 데워 보세요.': 'l_24',
  '엄마 앞에 접시를 놓아 보세요.': 'l_25',
  '엄마 접시에 밥을 담아 보세요.': 'l_26',
  '남자아이 앞에 컵을 놓아 보세요.': 'l_27',
  '남자아이 컵에 우유를 따라 보세요.': 'l_28',
  '엄마의 밥을 한 번 먹어 보세요.': 'l_29',
  '엄마의 빈 그릇을 치워 보세요.': 'l_30',
  '잘했어요': 'l_31',
  '지시를 모두 해냈어요. 잘했어요': 'l_32',
  '그릇이나 접시를 골라 주세요': 'l_33',
  '데우는 중이에요. 기다려 주세요': 'l_34',
  '다 됐어요': 'l_35',
  '새 식사를 시작해요': 'l_36',
  // 냉장고 문 — 어휘 '열다·닫다' 대신 생활 문장으로 들려준다 (전자레인지 문은 그대로 '열다·닫다')
  '문 열어요': 'l_37',
  '문 닫아요': 'l_38',
};

let speechWarned = false;

/* 브라우저 TTS 폴백 (관리자에서 새로 등록한 어휘·문장) ------------------ */

function ttsSupported() {
  return typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance === 'function';
}

// 기기에 깔린 한국어 음성 중 듣기 편한 것을 고른다 (Sora·Yuna·Google 우선).
const NATURAL_VOICE_HINTS = [/sora/i, /yuna/i, /google/i, /heami/i, /kyuri/i, /yuri/i];

function koreanVoice() {
  if (!ttsSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices?.() || [];
    const korean = voices.filter((v) => /^ko/i.test(v.lang));
    for (const hint of NATURAL_VOICE_HINTS) {
      const found = korean.find((v) => hint.test(v.name || ''));
      if (found) return found;
    }
    return korean.find((v) => /^ko[-_]KR/i.test(v.lang)) || korean[0] || null;
  } catch {
    return null;
  }
}

/* 재생기 — iOS Safari에서도 소리가 나도록 Audio 한 개를 돌려 쓴다 -------- */

let audioPlayer = null;
let speechToken = 0;          // 이전 요청의 지연 폴백이 새 재생을 끊지 않게 하는 세대 번호
const speechLog = [];         // 검증·디버그용 재생 기록 (최근 30개)
if (typeof window !== 'undefined') window.__vocabSpeech = speechLog;

function logSpeech(entry) {
  speechLog.push({ at: Date.now(), ...entry });
  if (speechLog.length > 30) speechLog.shift();
}

function audioPlayerEl() {
  if (!audioPlayer) {
    audioPlayer = new Audio();
    audioPlayer.preload = 'auto';
  }
  return audioPlayer;
}

// 지금 나는 소리를 모두 멈춘다 — 연속 클릭·모달 이동·닫기에서 겹치지 않게 한다.
export function stopSpeech() {
  speechToken += 1;
  try {
    if (audioPlayer) {
      audioPlayer.pause();
      audioPlayer.currentTime = 0;
    }
  } catch { /* 아직 재생 전이면 넘어간다 */ }
  try {
    if (ttsSupported()) window.speechSynthesis.cancel();
  } catch { /* 무시 */ }
}

function speakWithSynth(line, rate) {
  if (!ttsSupported()) {
    if (!speechWarned) {
      speechWarned = true;
      toast('이 브라우저에서는 음성을 지원하지 않아요. 화면 문장으로 함께 볼 수 있어요.', 'warn', 3400);
    }
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(line);
    utterance.lang = 'ko-KR';
    const voice = koreanVoice();
    if (voice) utterance.voice = voice;
    utterance.rate = rate;
    utterance.pitch = 1;
    synth.speak(utterance);
    logSpeech({ via: 'tts', text: line, rate });
    return true;
  } catch (err) {
    console.warn('음성 재생 실패', err);
    return false;
  }
}

// 어휘 id(또는 어휘명)로 음성 파일 주소를 찾는다. 없으면 null → TTS 폴백.
function audioSource(text, kind, wordId) {
  const key = String(text || '').trim();
  let id = null;
  if (wordId && AUDIO_IDS.has(wordId)) {
    id = wordId;
  } else if (Object.prototype.hasOwnProperty.call(AUDIO_WORDS, key)) {
    id = AUDIO_WORDS[key];
  } else if (Object.prototype.hasOwnProperty.call(AUDIO_LINES, key)) {
    return `${AUDIO_BASE}${AUDIO_LINES[key]}.mp3`;
  }
  if (!id) return null;
  return `${AUDIO_BASE}${kind === 'sentence' ? 's' : 'w'}_${id}.mp3`;
}

function playAudioFile(url, line, rate) {
  stopSpeech();                 // 이전 소리 정지 (여기서 세대 번호가 하나 올라간다)
  const token = speechToken;
  const audio = audioPlayerEl();
  audio.onerror = () => {
    // 파일이 없거나 깨졌으면 브라우저 음성으로 대신 읽어 준다.
    if (token === speechToken) speakWithSynth(line, rate);
  };
  try {
    audio.pause();
    audio.src = url;
    audio.currentTime = 0;
    audio.playbackRate = rate;        // 치료사 설정 속도(0.75 / 1.00 / 1.15)
    audio.defaultPlaybackRate = rate;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    audio.webkitPreservesPitch = true;
    const played = audio.play();
    if (played && typeof played.catch === 'function') {
      played.catch((err) => {
        // 자동 재생 차단·디코딩 실패 등 — 이 요청이 아직 최신일 때만 폴백한다.
        if (token === speechToken) {
          console.warn('음성 파일 재생 실패, 브라우저 음성으로 대체', err);
          speakWithSynth(line, rate);
        }
      });
    }
    logSpeech({ via: 'audio', text: line, rate, url });
    return true;
  } catch (err) {
    console.warn('음성 파일 재생 실패', err);
    return speakWithSynth(line, rate);
  }
}

// kind: 'word'(이름) | 'sentence'(예문) — 시드 어휘는 자연 음성, 그 밖은 브라우저 TTS
// 장면 꾸미기(scene.js)도 이 함수를 그대로 써서 같은 음성 파일·같은 재생기를 함께 쓴다.
export function speakLine(text, { kind = 'word', wordId = null, rate = null } = {}) {
  const line = String(text || '').trim();
  if (!line) return false;
  const chosen = Number(rate) || Number(state.settings.rate) || DEFAULT_SETTINGS.rate;
  const url = audioSource(line, kind, wordId);
  if (url) return playAudioFile(url, line, chosen);
  return speakWithSynth(line, chosen);
}

function speak(text, kind = 'word', wordId = null) {
  return speakLine(text, { kind, wordId });
}

// 일부 브라우저는 음성 목록을 늦게 채운다 — 준비되면 다시 읽어 둔다.
if (ttsSupported() && typeof window.speechSynthesis.addEventListener === 'function') {
  window.speechSynthesis.addEventListener('voiceschanged', () => { koreanVoice(); });
}

/* ------------------------------------------------------------------ */
/* 예문 — 시드 83어휘는 직접 쓴 자연스러운 문장, 그 밖은 품사·범주 규칙  */
/* ------------------------------------------------------------------ */

const EXAMPLES = {
  // 명사 · 주방 가전
  냉장고: '냉장고에 우유를 넣어요.',
  가스레인지: '가스레인지에 냄비를 올려요.',
  인덕션: '인덕션 위에 프라이팬을 놓아요.',
  전자레인지: '전자레인지에 밥을 데워요.',
  밥솥: '밥솥에 쌀을 넣고 밥을 지어요.',
  // 명사 · 가구·시설
  식탁: '식탁에 접시를 놓아요.',
  의자: '의자에 앉아요.',
  싱크대: '싱크대에서 컵을 씻어요.',
  // 명사 · 주방용품
  숟가락: '숟가락으로 밥을 떠요.',
  젓가락: '젓가락으로 김치를 집어요.',
  포크: '포크로 고기를 찍어요.',
  컵: '컵에 물을 따라요.',
  접시: '접시에 사과를 담아요.',
  그릇: '그릇에 국을 담아요.',
  냄비: '냄비에 물을 끓여요.',
  프라이팬: '프라이팬에 계란을 부쳐요.',
  국자: '국자로 국을 떠요.',
  칼: '칼로 사과를 잘라요.',
  도마: '도마 위에서 당근을 썰어요.',
  뒤집개: '뒤집개로 계란을 뒤집어요.',
  // 명사 · 음식
  밥: '밥을 맛있게 먹어요.',
  빵: '빵을 반으로 잘라요.',
  계란: '계란을 깨서 그릇에 담아요.',
  김밥: '김밥을 한 줄 먹어요.',
  국: '뜨거운 국을 불어서 먹어요.',
  김치: '김치를 냉장고에 넣어요.',
  고기: '고기를 구워서 먹어요.',
  // 명사 · 음료
  물: '물을 한 컵 마셔요.',
  우유: '우유를 따뜻하게 데워요.',
  주스: '주스를 컵에 따라요.',
  // 명사 · 과일
  사과: '사과를 씻어서 깨물어요.',
  바나나: '바나나를 까서 먹어요.',
  포도: '포도를 한 알씩 먹어요.',
  딸기: '딸기가 빨갛고 달아요.',
  귤: '귤 껍질을 까요.',
  수박: '수박을 시원하게 잘라요.',
  // 명사 · 채소
  당근: '당근을 동글동글 썰어요.',
  양파: '양파를 썰면 눈물이 나요.',
  감자: '감자를 삶아서 으깨요.',
  오이: '오이를 도마 위에서 썰어요.',
  // 명사 · 생활용품
  수세미: '수세미로 그릇을 닦아요.',
  행주: '행주로 식탁을 닦아요.',
  주방세제: '주방세제를 조금 짜서 설거지해요.',
  // 명사 · 사람
  엄마: '엄마가 밥을 해 주세요.',
  아빠: '아빠가 같이 놀아 주세요.',
  남자아이: '남자아이가 공을 차요.',
  여자아이: '여자아이가 웃고 있어요.',
  할아버지: '할아버지가 신문을 읽어요.',
  할머니: '할머니가 맛있는 국을 끓여 주세요.',
  아기: '아기가 방긋 웃어요.',
  // 명사 · 2026-12-06 추가
  물병: '물병에 물을 채워요.',
  주전자: '주전자에 물을 끓여요.',
  가위: '가위로 종이를 잘라요.',
  쓰레기통: '쓰레기는 쓰레기통에 버려요.',
  키친타월: '키친타월로 물기를 닦아요.',
  앞치마: '요리하기 전에 앞치마를 입어요.',
  // 동사
  먹다: '밥을 맛있게 먹어요.',
  마시다: '물을 시원하게 마셔요.',
  씻다: '손을 깨끗이 씻어요.',
  자르다: '사과를 먹기 좋게 잘라요.',
  요리하다: '엄마와 함께 요리해요.',
  닦다: '식탁을 행주로 닦아요.',
  설거지하다: '밥을 먹고 설거지해요.',
  열다: '냉장고 문을 열어요.',
  닫다: '냉장고 문을 닫아요.',
  넣다: '냉장고에 우유를 넣어요.',
  꺼내다: '냉장고에서 사과를 꺼내요.',
  놓다: '식탁 위에 접시를 놓아요.',
  굽다: '고기를 노릇노릇하게 구워요.',
  끓이다: '냄비에 국을 끓여요.',
  따르다: '컵에 주스를 따라요.',
  까다: '귤 껍질을 까요.',
  앉다: '의자에 바르게 앉아요.',
  섞다: '그릇에 재료를 넣고 섞어요.',
  젓다: '냄비를 국자로 저어요.',
  // 형용사
  크다: '수박이 아주 커요.',
  작다: '포도알이 작아요.',
  깨끗하다: '접시가 깨끗해요.',
  더럽다: '행주가 더러워요.',
  // 개념어
  위: '접시가 식탁 위에 있어요.',
  아래: '공이 의자 아래에 있어요.',
  안: '사과가 냉장고 안에 있어요.',
  밖: '아이가 밖에서 놀아요.',
};

// 관리자에서 새로 등록한 어휘의 예문 — 품사·의미 범주에 맞춰 만든다.
function fallbackExample(word) {
  const name = word.word;
  const pos = word.pos;
  const place = (word.places || [])[0];
  if (pos === '동사' && /다$/.test(name)) {
    return `나는 ${name.slice(0, -1)}고 싶어요.`;
  }
  if (pos === '형용사') {
    return `이것은 정말 ${name}.`;
  }
  if (pos === '개념어' || pos === '추상어') {
    return `그림에서 ${name}를 찾아봐요.`;
  }
  const category = word.category || '';
  if (['과일', '채소', '음식', '간식'].includes(category)) return `맛있는 ${name}를 먹어요.`;
  if (category === '음료') return `${name}를 마셔요.`;
  if (category === '사람') return `${name}가 웃고 있어요.`;
  if (category === '동물') return `${name}가 걸어가요.`;
  if (place) return `${name}는 ${place}에 있어요.`;
  return `${name}가 여기 있어요.`;
}

export function exampleSentence(word) {
  if (!word) return '';
  return EXAMPLES[word.word] || fallbackExample(word);
}

/* ------------------------------------------------------------------ */
/* 목록 계산                                                           */
/* ------------------------------------------------------------------ */

function normalize(text) {
  return String(text || '').replace(/\s+/g, '').toLowerCase();
}

function categoryOptions() {
  const source = state.pos
    ? (store.categories[state.pos] || [])
    : Array.from(new Set(Object.values(store.categories || {}).flat()));
  return source.slice();
}

function filteredWords() {
  const q = normalize(state.q);
  return store.words.filter((word) => {
    if (state.pos && word.pos !== state.pos) return false;
    if (state.category && (word.category || UNCATEGORIZED) !== state.category) return false;
    if (state.place && !(word.places || []).includes(state.place)) return false;
    if (state.settings.onlyGoals && !state.goals.has(word.id)) return false;
    if (q && !normalize(word.word).includes(q)) return false;
    return true;
  });
}

function shuffled(ids) {
  const out = ids.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 무작위 섞기 순서를 현재 목록에 맞춘다 (새 어휘는 끝에 붙인다).
function orderedWords() {
  const list = filteredWords();
  if (!state.settings.shuffle) return list;
  const ids = new Set(list.map((w) => w.id));
  state.order = state.order.filter((id) => ids.has(id));
  const known = new Set(state.order);
  const missing = list.filter((w) => !known.has(w.id)).map((w) => w.id);
  if (missing.length) state.order.push(...shuffled(missing));
  const rank = new Map(state.order.map((id, i) => [id, i]));
  return list.slice().sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
}

function perPage() {
  return state.settings.count === 'all' ? 0 : Number(state.settings.count) || 0;
}

function pageCount(total) {
  const per = perPage();
  return per ? Math.max(1, Math.ceil(total / per)) : 1;
}

function visibleWords() {
  const list = orderedWords();
  const per = perPage();
  const pages = pageCount(list.length);
  state.page = Math.min(Math.max(1, state.page), pages);
  if (!per) return list;
  const start = (state.page - 1) * per;
  return list.slice(start, start + per);
}

function toggleGoal(wordId) {
  if (state.goals.has(wordId)) state.goals.delete(wordId);
  else state.goals.add(wordId);
  saveGoals();
  const word = store.words.find((w) => w.id === wordId);
  toast(state.goals.has(wordId) ? `⭐ ${word?.word || '어휘'}를 목표 어휘로 정했어요` : `${word?.word || '어휘'} 목표 어휘를 풀었어요`, 'ok', 1800);
  render();
}

/* ------------------------------------------------------------------ */
/* 화면 뼈대                                                           */
/* ------------------------------------------------------------------ */

export function mountLearn() {
  const host = $('#view-learn');
  if (!host) return;
  if (!state.mounted) buildUI(host);
  render();
}

function buildUI(host) {
  host.innerHTML = '';
  const refs = {};

  const search = el('input', { class: 'input', type: 'search', placeholder: '어휘 이름으로 찾기 (예: 사과)', 'aria-label': '어휘 검색' });
  search.addEventListener('input', () => {
    state.q = search.value;
    state.page = 1;
    render();
  });
  refs.search = search;

  const posRow = el('div', { class: 'learn-pos-row', role: 'group', 'aria-label': '품사 선택' });
  const posButtons = [{ value: '', label: '전체' }, ...POS_LIST.map((p) => ({ value: p, label: p }))].map((opt) => {
    const btn = el('button', {
      class: 'learn-pos' + (state.pos === opt.value ? ' active' : ''),
      type: 'button',
      dataset: { pos: opt.value },
      'aria-pressed': String(state.pos === opt.value),
    }, [opt.label]);
    btn.addEventListener('click', () => {
      state.pos = opt.value;
      state.category = '';
      state.page = 1;
      render();
    });
    posRow.append(btn);
    return btn;
  });
  refs.posButtons = posButtons;

  const catSelect = el('select', { class: 'select', 'aria-label': '의미 범주 선택' });
  catSelect.addEventListener('change', () => {
    state.category = catSelect.value;
    state.page = 1;
    render();
  });
  refs.catSelect = catSelect;

  const placeSelect = el('select', { class: 'select', 'aria-label': '장소 선택' });
  placeSelect.append(el('option', { value: '' }, ['장소 전체']));
  PLACES.forEach((p) => placeSelect.append(el('option', { value: p }, [p])));
  placeSelect.value = state.place;
  placeSelect.addEventListener('change', () => {
    state.place = placeSelect.value;
    state.page = 1;
    render();
  });
  refs.placeSelect = placeSelect;

  const resetBtn = el('button', { class: 'btn ghost tiny learn-reset', type: 'button' }, ['필터 초기화']);
  resetBtn.addEventListener('click', () => {
    state.q = ''; state.pos = ''; state.category = ''; state.place = '';
    state.page = 1;
    search.value = '';
    render();
  });

  const resultLine = el('div', { class: 'learn-result' });
  refs.resultLine = resultLine;

  const grid = el('div', { class: 'learn-grid', role: 'list', 'aria-label': '어휘 그림 카드' });
  refs.grid = grid;

  const pager = el('div', { class: 'learn-pager' });
  refs.pager = pager;

  // 치료사 설정 바 -----------------------------------------------------
  const barBody = el('div', { class: 'learn-bar-body' });
  const bar = el('section', { class: 'learn-bar panel', 'aria-label': '치료사 중재 설정' }, [
    el('button', {
      class: 'learn-bar-head', type: 'button', 'aria-expanded': 'true',
      onclick: () => {
        state.settings.barCollapsed = !state.settings.barCollapsed;
        saveSettings();
        applyBarState();
      },
    }, [
      el('span', { class: 'learn-bar-title', html: '🧑‍🏫 치료사 중재 설정' }),
      el('span', { class: 'learn-bar-hint', html: '어휘명·음성·개수·순서·목표 어휘' }),
      el('span', { class: 'learn-bar-caret', html: '▾', 'aria-hidden': 'true' }),
    ]),
    barBody,
  ]);
  refs.bar = bar;
  refs.barBody = barBody;

  // 1) 어휘명 표시
  const nameToggle = el('button', { class: 'btn tiny learn-toggle-name', type: 'button', 'aria-pressed': 'true' }, ['ON']);
  nameToggle.addEventListener('click', () => {
    state.settings.showName = !state.settings.showName;
    saveSettings();
    render();
    toast(state.settings.showName ? '어휘명을 보여 줍니다' : '어휘명을 숨겼어요 — 이름대기 평가에 좋아요', 'ok', 1900);
  });
  refs.nameToggle = nameToggle;

  // 2) 음성 ON/OFF + 속도
  const ttsToggle = el('button', { class: 'btn tiny learn-toggle-tts', type: 'button', 'aria-pressed': 'true' }, ['ON']);
  ttsToggle.addEventListener('click', () => {
    state.settings.tts = !state.settings.tts;
    saveSettings();
    render();
  });
  refs.ttsToggle = ttsToggle;

  const rateSelect = el('select', { class: 'select learn-rate', 'aria-label': '음성 속도' });
  RATE_OPTIONS.forEach((o) => rateSelect.append(el('option', { value: String(o.value) }, [o.label])));
  rateSelect.value = String(state.settings.rate);
  rateSelect.addEventListener('change', () => {
    state.settings.rate = Number(rateSelect.value);
    saveSettings();
  });
  refs.rateSelect = rateSelect;

  // 3) 제시 개수
  const countRow = el('div', { class: 'learn-count-row', role: 'group', 'aria-label': '제시 개수' });
  const countButtons = COUNT_OPTIONS.map((opt) => {
    const btn = el('button', {
      class: 'learn-count' + (String(state.settings.count) === opt.value ? ' active' : ''),
      type: 'button',
      dataset: { count: opt.value },
      'aria-pressed': String(String(state.settings.count) === opt.value),
    }, [opt.label]);
    btn.addEventListener('click', () => {
      state.settings.count = opt.value;
      state.page = 1;
      saveSettings();
      render();
    });
    countRow.append(btn);
    return btn;
  });
  refs.countButtons = countButtons;

  // 4) 순서
  const shuffleBtn = el('button', { class: 'btn tiny ghost learn-shuffle', type: 'button', 'aria-pressed': 'false' }, ['🔀 무작위 섞기']);
  shuffleBtn.addEventListener('click', () => {
    if (state.settings.shuffle) {
      // 다시 누르면 새 순서로 한 번 더 섞는다
      state.order = shuffled(filteredWords().map((w) => w.id));
    } else {
      state.settings.shuffle = true;
      state.order = shuffled(filteredWords().map((w) => w.id));
    }
    state.page = 1;
    saveSettings();
    render();
    toast('카드 순서를 무작위로 섞었어요', 'ok', 1600);
  });
  refs.shuffleBtn = shuffleBtn;

  const fixedBtn = el('button', { class: 'btn tiny ghost learn-fixed', type: 'button' }, ['↩︎ 고정 순서']);
  fixedBtn.addEventListener('click', () => {
    state.settings.shuffle = false;
    state.page = 1;
    saveSettings();
    render();
  });
  refs.fixedBtn = fixedBtn;

  // 5) 목표 어휘
  const goalOnlyBtn = el('button', { class: 'btn tiny ghost learn-goal-only', type: 'button', 'aria-pressed': 'false' }, ['목표 어휘만']);
  goalOnlyBtn.addEventListener('click', () => {
    state.settings.onlyGoals = !state.settings.onlyGoals;
    state.page = 1;
    saveSettings();
    render();
    if (state.settings.onlyGoals && !state.goals.size) toast('아직 목표 어휘가 없어요. 카드의 ⭐ 를 눌러 정해 주세요.', 'warn', 3200);
  });
  refs.goalOnlyBtn = goalOnlyBtn;

  const goalCount = el('span', { class: 'learn-goal-count' });
  refs.goalCount = goalCount;

  const goalClear = el('button', { class: 'btn tiny soft-danger learn-goal-clear', type: 'button' }, ['목표 비우기']);
  goalClear.addEventListener('click', () => {
    if (!state.goals.size) return;
    state.goals.clear();
    saveGoals();
    state.settings.onlyGoals = false;
    saveSettings();
    render();
    toast('목표 어휘를 모두 풀었어요', 'ok', 1800);
  });
  refs.goalClear = goalClear;

  barBody.append(
    el('div', { class: 'learn-bar-grid' }, [
      el('div', { class: 'learn-field' }, [
        el('span', { class: 'field-label', html: '어휘명 표시' }),
        nameToggle,
        el('span', { class: 'field-hint', html: 'OFF = 이름대기 평가' }),
      ]),
      el('div', { class: 'learn-field' }, [
        el('span', { class: 'field-label', html: '🔊 음성' }),
        el('div', { class: 'learn-inline' }, [ttsToggle, rateSelect]),
      ]),
      el('div', { class: 'learn-field' }, [
        el('span', { class: 'field-label', html: '제시 개수' }),
        countRow,
      ]),
      el('div', { class: 'learn-field' }, [
        el('span', { class: 'field-label', html: '순서' }),
        el('div', { class: 'learn-inline' }, [shuffleBtn, fixedBtn]),
      ]),
      el('div', { class: 'learn-field learn-field-goal' }, [
        el('span', { class: 'field-label', html: '⭐ 목표 어휘' }),
        el('div', { class: 'learn-inline' }, [goalOnlyBtn, goalCount, goalClear]),
      ]),
    ]),
  );

  host.append(
    el('div', { class: 'page-head learn-head' }, [
      el('div', {}, [
        el('h1', { class: 'page-title', html: '<span class="emoji">①</span> 어휘 배움터' }),
        el('p', { class: 'page-sub', html: '품사·의미 범주·장소로 어휘를 찾아 그림 카드로 보여 주고, 이름과 문장을 듣고, 상태별 그림과 관련 어휘를 비교하는 중재 화면입니다.' }),
      ]),
      el('div', { class: 'page-head-actions' }, [
        el('button', { class: 'btn ghost', type: 'button', onclick: () => document.querySelector('#nav .tab[data-view="admin"]')?.click() }, ['⚙️ 관리자에서 어휘 고치기']),
      ]),
    ]),
    el('div', { class: 'learn-controls panel panel-pad' }, [
      el('div', { class: 'learn-search-row' }, [
        el('div', { class: 'search-box' }, [el('span', { class: 'ico', html: '🔎' }), search]),
      ]),
      posRow,
      el('div', { class: 'learn-filters' }, [catSelect, placeSelect, resetBtn]),
    ]),
    bar,
    resultLine,
    grid,
    pager,
  );

  state.refs = refs;
  state.mounted = true;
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

/* ------------------------------------------------------------------ */
/* 렌더                                                                */
/* ------------------------------------------------------------------ */

function render() {
  const refs = state.refs;
  if (!refs) return;

  // 삭제된 어휘의 목표 표시 정리
  const existing = new Set(store.words.map((w) => w.id));
  let pruned = false;
  for (const id of [...state.goals]) {
    if (!existing.has(id)) { state.goals.delete(id); pruned = true; }
  }
  if (pruned) saveGoals();

  // 품사 칩
  refs.posButtons.forEach((btn) => {
    const on = btn.dataset.pos === state.pos;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });

  // 의미 범주 (품사 연동)
  const cats = categoryOptions();
  if (state.category && !cats.includes(state.category)) state.category = '';
  refs.catSelect.innerHTML = '';
  refs.catSelect.append(el('option', { value: '' }, ['의미 범주 전체']));
  cats.forEach((c) => {
    const n = store.words.filter((w) => w.category === c && (!state.pos || w.pos === state.pos)).length;
    refs.catSelect.append(el('option', { value: c }, [`${c} (${n})`]));
  });
  refs.catSelect.value = state.category;
  refs.placeSelect.value = state.place;

  // 설정 컨트롤 상태
  const s = state.settings;
  refs.nameToggle.textContent = s.showName ? 'ON' : 'OFF';
  refs.nameToggle.setAttribute('aria-pressed', String(s.showName));
  refs.nameToggle.classList.toggle('is-on', s.showName);
  refs.ttsToggle.textContent = s.tts ? 'ON' : 'OFF';
  refs.ttsToggle.setAttribute('aria-pressed', String(s.tts));
  refs.ttsToggle.classList.toggle('is-on', s.tts);
  refs.rateSelect.value = String(s.rate);
  refs.rateSelect.disabled = !s.tts;
  refs.countButtons.forEach((btn) => {
    const on = btn.dataset.count === String(s.count);
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  });
  refs.shuffleBtn.setAttribute('aria-pressed', String(s.shuffle));
  refs.shuffleBtn.classList.toggle('is-on', s.shuffle);
  refs.fixedBtn.disabled = !s.shuffle;
  refs.goalOnlyBtn.setAttribute('aria-pressed', String(s.onlyGoals));
  refs.goalOnlyBtn.classList.toggle('is-on', s.onlyGoals);
  refs.goalCount.textContent = `목표 ${state.goals.size}개`;
  refs.goalClear.disabled = !state.goals.size;

  const all = filteredWords();
  const items = visibleWords();
  const pages = pageCount(all.length);

  refs.resultLine.innerHTML = '';
  refs.resultLine.append(
    el('span', { html: `조건에 맞는 어휘 <b>${all.length}</b>개${all.length !== store.words.length ? ` <span class="learn-muted">/ 전체 ${store.words.length}개</span>` : ''}` }),
    el('span', { class: 'learn-muted', html: s.showName ? '카드를 누르면 크게 보고 들을 수 있어요' : '어휘명을 숨긴 채 그림만 보여 주고 있어요' }),
  );

  // 카드
  refs.grid.innerHTML = '';
  refs.grid.classList.toggle('focus', s.count === '1');
  if (!items.length) {
    refs.grid.append(el('div', { class: 'empty', style: 'grid-column: 1 / -1' }, [
      el('span', { class: 'empty-emoji', html: '🔍' }),
      el('div', { html: s.onlyGoals && !state.goals.size
        ? '아직 목표 어휘가 없어요.<br><b>목표 어휘만</b>을 끄고 카드의 ⭐ 를 눌러 정해 주세요.'
        : '조건에 맞는 어휘가 없습니다.<br><b>필터 초기화</b>로 다시 찾아보세요.' }),
    ]));
  } else {
    const frag = document.createDocumentFragment();
    items.forEach((word) => frag.append(learnCard(word)));
    refs.grid.append(frag);
  }

  // 페이지 이동
  refs.pager.innerHTML = '';
  if (perPage()) {
    const prev = el('button', { class: 'btn ghost learn-prev', type: 'button', disabled: state.page <= 1 ? 'disabled' : null }, ['⬅️ 이전']);
    const next = el('button', { class: 'btn ghost learn-next', type: 'button', disabled: state.page >= pages ? 'disabled' : null }, ['다음 ➡️']);
    prev.addEventListener('click', () => { if (state.page > 1) { state.page -= 1; render(); } });
    next.addEventListener('click', () => { if (state.page < pages) { state.page += 1; render(); } });
    refs.pager.append(prev, el('span', { class: 'learn-page-info', html: `<b>${state.page}</b> / ${pages} 쪽` }), next);
  }
  applyBarState();
}

function learnCard(word) {
  const s = state.settings;
  const img = defaultImageUrl(word) || placeholderArt(word.word);
  const states = Object.keys(word.images?.states || {});
  const isGoal = state.goals.has(word.id);
  const focus = s.count === '1';

  const card = el('div', {
    class: 'learn-card' + (focus ? ' focus' : '') + (s.showName ? '' : ' no-name'),
    role: 'button',
    tabindex: '0',
    dataset: { wordId: word.id, word: word.word },
    'aria-label': s.showName ? `${word.word} 그림 카드` : '그림 카드',
  });

  const star = el('button', {
    class: 'learn-star' + (isGoal ? ' on' : ''),
    type: 'button',
    'aria-pressed': String(isGoal),
    'aria-label': `${word.word} 목표 어휘 ${isGoal ? '해제' : '지정'}`,
    title: isGoal ? '목표 어휘 해제' : '목표 어휘로 정하기',
  }, [isGoal ? '★' : '☆']);
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleGoal(word.id);
  });

  const parts = [
    star,
    el('div', { class: 'learn-thumb' }, [el('img', { src: img, alt: s.showName ? `${word.word} 그림` : '', loading: 'lazy', draggable: 'false' })]),
    s.showName ? el('div', { class: 'learn-name' }, [word.word]) : null,
    el('div', { class: 'learn-meta' }, [
      el('span', { class: 'badge pink', html: esc(word.pos) }),
      el('span', { class: 'learn-cat', html: esc(word.category || UNCATEGORIZED) }),
      states.length ? el('span', { class: 'badge sun', html: `상태 ${states.length}` }) : null,
    ]),
  ].filter(Boolean);
  card.append(...parts);

  const open = () => {
    if (state.opening) return;
    if (s.tts) {
      speak(word.word, 'word', word.id);
      state.opening = true;
      setTimeout(() => {
        state.opening = false;
        if (!state.modal) openWord(word.id);
      }, 240);
    } else {
      openWord(word.id);
    }
  };
  card.addEventListener('click', open);
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
  return card;
}

/* ------------------------------------------------------------------ */
/* 확대 학습 모달                                                      */
/* ------------------------------------------------------------------ */

const OPPOSITE = { 크다: '작다', 작다: '크다', 깨끗하다: '더럽다', 더럽다: '깨끗하다', 위: '아래', 아래: '위', 안: '밖', 밖: '안' };

function relatedWords(word) {
  const names = [
    ...(word.relatedObjects || []),
    ...(word.relatedVerbs || []),
    ...(word.relatedConcepts || []),
    OPPOSITE[word.word] ? [OPPOSITE[word.word]] : [],
  ];
  const out = [];
  const used = new Set([word.id]);
  for (const name of names) {
    const target = findWordByName(name);
    if (target && !used.has(target.id)) {
      used.add(target.id);
      out.push(target);
    }
  }
  if (out.length < 6) {
    for (const other of store.words) {
      if (out.length >= 6) break;
      if (used.has(other.id)) continue;
      if (other.category === word.category && other.pos === word.pos) {
        used.add(other.id);
        out.push(other);
      }
    }
  }
  return out.slice(0, 6);
}

function findWordByName(name) {
  const key = normalize(name);
  return store.words.find((w) => normalize(w.word) === key) || null;
}

function openWord(wordId) {
  if (state.modal) {
    showInModal(wordId);
    return;
  }
  const ids = orderedWords().map((w) => w.id);
  let idx = ids.indexOf(wordId);
  if (idx < 0) { ids.unshift(wordId); idx = 0; }

  const body = el('div', { class: 'learn-modal' });
  const foot = el('div', { class: 'learn-modal-foot' });
  state.modal = { ids, idx, viewState: '', peek: false, body, foot, api: null };

  const api = openModal({
    title: '그림 카드',
    subtitle: '상태 그림과 관련 어휘를 함께 볼 수 있어요',
    body,
    footer: foot,
    size: 'lg',
    onClose: () => { state.modal = null; stopSpeech(); },
  });
  state.modal.api = api;
  renderModal();
}

function showInModal(wordId) {
  const m = state.modal;
  if (!m) return;
  let idx = m.ids.indexOf(wordId);
  if (idx < 0) {
    m.ids.splice(m.idx + 1, 0, wordId);
    idx = m.idx + 1;
  }
  m.idx = idx;
  m.viewState = '';
  m.peek = false;
  renderModal();
  const word = currentModalWord();
  if (word && state.settings.tts) speak(word.word, 'word', word.id);
}

function currentModalWord() {
  const m = state.modal;
  if (!m) return null;
  const id = m.ids[m.idx];
  return store.words.find((w) => w.id === id) || null;
}

function renderModal() {
  const m = state.modal;
  if (!m) return;
  const word = currentModalWord();
  if (!word) { m.api?.close(); return; }

  const s = state.settings;
  const states = Object.keys(word.images?.states || {});
  const currentState = states.includes(m.viewState) ? m.viewState : '';
  const img = currentState ? (stateImageUrl(word, currentState) || defaultImageUrl(word)) : (defaultImageUrl(word) || placeholderArt(word.word));
  // 이름을 가린 평가 모드에서는 상태 이름("열린 냉장고")도 글자로 드러내지 않고 '그림 1·2'로 부른다.
  const stateCaption = (st) => (s.showName
    ? (st ? stateLabel(word.word, st) : '기본 그림')
    : `그림 ${st ? states.indexOf(st) + 2 : 1}`);

  m.body.innerHTML = '';
  m.body.append(
    el('div', { class: 'learn-stage' }, [
      el('img', { class: 'learn-modal-img', src: img, alt: s.showName ? `${word.word} 그림` : '그림', draggable: 'false' }),
      states.length ? el('span', { class: 'learn-stage-tag', html: esc(stateCaption(currentState)) }) : null,
    ]),
    el('div', { class: 'learn-info' }, [
      el('div', { class: 'learn-name-row' }, [
        s.showName
          ? el('h4', { class: 'learn-modal-name', html: esc(word.word) })
          : (m.peek
            ? el('h4', { class: 'learn-modal-name', html: esc(word.word) })
            : el('h4', { class: 'learn-modal-name is-masked', html: '❓ 이게 뭐예요?' })),
        el('span', { class: 'badge pink', html: esc(word.pos) }),
        el('span', { class: 'badge' , html: esc(word.category || UNCATEGORIZED) }),
        !s.showName && !m.peek
          ? el('button', {
            class: 'btn tiny ghost learn-peek', type: 'button',
            onclick: () => { m.peek = true; renderModal(); },
          }, ['👀 글자 잠깐 보기'])
          : null,
      ]),
      el('div', { class: 'learn-actions' }, [
        el('button', {
          class: 'btn primary learn-say-word', type: 'button',
          onclick: () => { speak(word.word, 'word', word.id); },
        }, ['🔊 이름 듣기']),
        el('button', {
          class: 'btn ghost learn-say-sentence', type: 'button',
          onclick: () => {
            const sentence = exampleSentence(word);
            if (sentence) {
              m.body.querySelector('.learn-sentence')?.classList.remove('is-hidden');
              speak(sentence, 'sentence', word.id);
            }
          },
        }, ['💬 관련 문장 듣기']),
      ]),
      el('p', { class: 'learn-sentence is-hidden', html: esc(exampleSentence(word)) }),
      states.length ? el('div', { class: 'learn-section' }, [
        el('div', { class: 'learn-section-title', html: '🖼️ 상태별 그림' }),
        el('div', { class: 'learn-states' }, [
          stateChip(word, '', currentState, m),
          ...states.map((st) => stateChip(word, st, currentState, m)),
        ]),
      ]) : null,
      el('div', { class: 'learn-section' }, [
        el('div', { class: 'learn-section-title', html: '🔗 관련 어휘' }),
        el('div', { class: 'learn-related' }, relatedWords(word).map((other) => el('button', {
          class: 'chip small learn-related-chip',
          type: 'button',
          dataset: { wordId: other.id, word: other.word },
          onclick: () => showInModal(other.id),
        }, [other.word]))),
      ]),
    ]),
  );

  // 이전 / 다음
  m.foot.innerHTML = '';
  const prev = el('button', {
    class: 'btn ghost learn-prev', type: 'button',
    disabled: m.idx <= 0 ? 'disabled' : null,
    onclick: () => { if (m.idx > 0) { m.idx -= 1; m.viewState = ''; m.peek = false; renderModal(); } },
  }, ['⬅️ 이전']);
  const next = el('button', {
    class: 'btn ghost learn-next', type: 'button',
    disabled: m.idx >= m.ids.length - 1 ? 'disabled' : null,
    onclick: () => { if (m.idx < m.ids.length - 1) { m.idx += 1; m.viewState = ''; m.peek = false; renderModal(); } },
  }, ['다음 ➡️']);
  m.foot.append(
    el('div', { class: 'learn-modal-nav' }, [prev, el('span', { class: 'learn-modal-count', html: `${m.idx + 1} / ${m.ids.length}` }), next]),
    el('button', { class: 'btn primary learn-modal-close', type: 'button', onclick: () => m.api?.close() }, ['닫기']),
  );
}

function stateChip(word, st, currentState, m) {
  const src = st ? (stateImageUrl(word, st) || placeholderArt(stateLabel(word.word, st))) : (defaultImageUrl(word) || placeholderArt(word.word));
  const full = st ? stateLabel(word.word, st) : '기본';
  const label = state.settings.showName ? full : (st ? `그림 ${Object.keys(word.images.states).indexOf(st) + 2}` : '그림 1');
  const btn = el('button', {
    class: 'learn-state-chip' + (currentState === st ? ' active' : ''),
    type: 'button',
    dataset: { state: st },
    'aria-pressed': String(currentState === st),
    title: full,
    'aria-label': `${full} 보기`,
  }, [
    el('img', { src, alt: full, draggable: 'false' }),
    el('span', { html: esc(label) }),
  ]);
  btn.addEventListener('click', () => {
    m.viewState = st;
    renderModal();
  });
  return btn;
}

// 다른 탭으로 나갔다 와도 모달이 남아 있지 않게 한다.
export function closeLearnModal() {
  stopSpeech();
  state.modal?.api?.close();
}

export const __learnDebug = { state, exampleSentence, relatedWords, stopSpeech, speechLog };
