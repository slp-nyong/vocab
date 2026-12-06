// 어휘 놀이터 · 공통 설정값
// 품사·의미 범주·장소·콘텐츠 등 화면과 데이터가 함께 쓰는 상수 모음

export const APP_NAME = '어휘 놀이터';
export const APP_ENG_NAME = 'Vocabulary Playground';
export const BRAND_NAME = '소통의 즐거움 LAB';
export const DB_NAME = 'vocab_playground';
export const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

export const POS_LIST = ['명사', '동사', '형용사', '개념어', '추상어'];

export const PLACES = [
  '주방', '거실', '화장실', '아이 방', '교실', '급식실', '놀이터', '마트',
  '카페', '병원', '약국', '미용실', '편의점', '도서관', '공원', '버스', '지하철',
];

export const CONTENTS = [
  { key: 'learn', label: '어휘 배움터', icon: '①' },
  { key: 'scene', label: '장면 꾸미기', icon: '②' },
  { key: 'life', label: '생활 속 어휘', icon: '③' },
  { key: 'play', label: '어휘 놀이', icon: '④' },
];

export const CONTENTS_LABEL = Object.fromEntries(CONTENTS.map((c) => [c.key, c.label]));

export const DIFFICULTY = [
  { value: 1, label: '쉬움' },
  { value: 2, label: '보통' },
  { value: 3, label: '어려움' },
];

export const STATE_PRESETS = [
  '씻은', '자른', '열린', '닫힌', '구운', '끓인', '깨끗한', '더러운',
  '큰', '작은', '비어 있는', '가득 찬', '젖은', '마른',
];

// 상태 그림의 화면 표기 — 은영 님 요청 표기(2026-12-05)
// 저장되는 상태 이름(state)은 그대로 두고, 화면에 보이는 이름만 '열린 냉장고'처럼 맞춘다.
export const STATE_LABEL_OVERRIDES = {
  '냉장고|열린': '열린 냉장고',
  '냉장고|닫힌': '닫힌 냉장고',
  '사과|씻은': '씻은 사과',
  '사과|자른': '자른 사과',
};

export function stateLabel(word, state) {
  if (!state) return '';
  return STATE_LABEL_OVERRIDES[`${word}|${state}`] || `${state} ${word}`;
}

// 품사별 기본 의미 범주 (관리자에서 자유롭게 추가·수정 가능)
export const DEFAULT_CATEGORIES = {
  명사: [
    '사람', '신체', '동물', '과일', '채소', '음식', '음료', '의복',
    '생활용품', '주방용품', '가전제품', '가구', '학용품', '장난감',
    '교통수단', '장소', '자연', '직업',
  ],
  동사: [
    '기본 동작', '사물 조작', '개폐 동작', '식사', '위생', '요리',
    '이동', '학습', '의사소통', '사회적 행동', '인지 및 심리',
  ],
  형용사: ['크기', '길이', '높이', '무게', '온도', '청결', '수량', '속도', '촉감', '상태'],
  개념어: ['공간', '방향', '수량', '순서', '시간', '비교', '포함 및 제외', '유무'],
  추상어: ['감정', '욕구', '선택', '인지', '사회적 개념', '관계'],
};

export const UNCATEGORIZED = '미분류';

// 그림 파일명에서 상태어로 인식할 수 있는 접미사
export const STATE_HINTS = STATE_PRESETS;

export const IMAGE_LIMITS = {
  maxUploadBytes: 12 * 1024 * 1024, // 업로드 원본 최대 12MB
  maxStoredPx: 1200, // 저장 시 긴 변 기준 축소
  thumbPx: 120,
};

export const PHASES = [
  {
    key: 'learn',
    no: 1,
    icon: '🃏',
    title: '어휘 배움터',
    phase: 'Phase 2',
    desc: '품사·범주·장소별로 어휘를 찾아 그림 카드로 보고, 이름을 듣고, 관련 어휘를 비교하는 화면',
    features: ['그림 카드 제시·확대', '어휘명·문장 듣기', '품사·범주·장소 탐색', '목표 어휘·선택지 설정'],
  },
  {
    key: 'scene',
    no: 2,
    icon: '🏠',
    title: '장면 꾸미기',
    phase: 'Phase 3',
    desc: '주방·거실 같은 배경 위에 사물과 인물을 직접 배치하고 조작하며 장면을 설명하는 화면',
    features: ['배경 선택(기본/빈 배경)', '사물 추가·드래그·크기·회전', '장면 저장·이미지 저장', '활동지 출력'],
  },
  {
    key: 'life',
    no: 3,
    icon: '🧊',
    title: '생활 속 어휘',
    phase: 'Phase 4',
    desc: '냉장고·싱크대·도마·가스레인지 등 생활 장면 속에서 어휘를 조작하며 익히는 화면',
    features: ['주방 메인 화면', '냉장고·싱크대·도마 열기', '사물 상태 변화', '일상 순서 활동'],
  },
  {
    key: 'play',
    no: 4,
    icon: '🎮',
    title: '어휘 놀이',
    phase: 'Phase 5',
    desc: '같은 그림 찾기·범주 분류·수량 놀이 등 목표 어휘로 즐기는 놀이 화면',
    features: ['어휘 찾기·같은 그림 찾기', '범주 분류·관련 사물 연결', '수량·반대 개념 놀이', '수행 결과 기록'],
  },
];
