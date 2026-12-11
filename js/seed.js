// 어휘 놀이터 · 초기 시드 데이터
// 기획서 24번 '주방 우선 어휘' 전체 + 기본 형용사·개념어, 승인된 그림(assets/art) + 주방 배경 2종.

import { DEFAULT_CATEGORIES, UNCATEGORIZED, CONTENTS } from './config.js';
import { artDataUrl, backgroundDataUrl } from './art.js';
import { seedArt, seedStateArt, seedBackgroundArt } from './seed-assets.js?v=14';

// 시드 버전 — 그림·표기를 새로 반영할 때 올린다. 기기에 옛 시드가 있어도 db.js가 새 시드로 맞춘다.
// 3 (2026-12-06): 사물 정면형 8종 교체 + 주방 어휘 11종 추가 (총 83어휘)
// 4 (2026-12-09): 동작·형용사·명사 그림 12종 교체 (씻다·요리하다·설거지하다·닦다·열다·닫다·먹다·마시다·우유·크다·작다·더럽다)
// 5 (2026-12-09): 의자(front_chair) 등받이·시트 사이 흰 배경을 투명 처리
// 6 (2026-12-10): 동작 그림 7종 교체 (씻다·닦다·놓다·앉다·먹다·열다·닫다)
// 7 (2026-12-10): 가족 4명(엄마·아빠·할머니·할아버지) 실내 기본을 흰 양말 버전으로 교체 (신발 버전은 ny_*_outdoor.webp 로 보관)
// 8 (2026-12-11): 주방 기본 배경(kitchen_default)에 전자레인지 추가
export const SEED_VERSION = 8;

// 그림 파일 캐시 버스팅 값 — 그림을 바꿀 때 SEED_VERSION과 함께 올린다.
// 주소 끝에 ?v= 를 붙여 브라우저·CDN이 옛 그림을 쓰지 않게 한다.
// 4 (2026-12-09): 그림 12종 교체에 맞춰 올림
// 5 (2026-12-09): 의자 그림 투명 처리에 맞춰 올림
// 6 (2026-12-10): 동작 그림 7종 교체에 맞춰 올림
// 7 (2026-12-10): 가족 4명 흰 양말 버전 교체에 맞춰 올림
// 8 (2026-12-11): 주방 기본 배경 전자레인지 반영에 맞춰 올림
export const ART_VERSION = 8;

function artPath(path) {
  return path ? `${path}?v=${ART_VERSION}` : path;
}

const ALL_CONTENTS = CONTENTS.map((c) => c.key);

// 의미 범주별 기본 연결 (개별 어휘에서 덮어쓸 수 있음)
const RELATION_DEFAULTS = {
  과일: { verbs: ['씻다', '자르다', '먹다'], objects: ['접시', '칼', '도마'], concepts: ['크다', '작다', '깨끗하다'] },
  채소: { verbs: ['씻다', '자르다', '요리하다'], objects: ['도마', '칼', '냄비'], concepts: ['크다', '작다'] },
  음식: { verbs: ['먹다', '요리하다'], objects: ['접시', '숟가락', '젓가락'], concepts: ['많다', '적다'] },
  음료: { verbs: ['마시다'], objects: ['컵'], concepts: ['가득 찬', '비어 있는'] },
  주방용품: { verbs: ['놓다', '닦다', '씻다'], objects: ['싱크대', '식탁'], concepts: ['위', '아래'] },
  가전제품: { verbs: ['열다', '닫다', '넣다', '꺼내다'], objects: [], concepts: ['안', '밖'] },
  가구: { verbs: ['놓다'], objects: [], concepts: ['위', '아래'] },
  생활용품: { verbs: ['닦다', '씻다'], objects: ['싱크대'], concepts: ['깨끗하다', '더럽다'] },
  사람: { verbs: ['먹다', '마시다', '요리하다'], objects: ['주방'], concepts: [] },
};

// [어휘명, 품사, 의미범주, 하위범주, 장소, 추가설정]
const SEED_TABLE = [
  // 주방 가전
  ['냉장고', '명사', '가전제품', '주방 가전', ['주방'], { states: ['열린', '닫힌'], difficulty: 1, speechNote: '[냉장고]', memo: '문을 열고 닫는 상태 그림을 함께 쓴다.' }],
  ['가스레인지', '명사', '가전제품', '주방 가전', ['주방'], { difficulty: 2, speechNote: '[가스레인지]', memo: '화기를 쓰는 물건이라 안전 규칙과 함께 지도한다.' }],
  ['인덕션', '명사', '가전제품', '주방 가전', ['주방'], { difficulty: 2, speechNote: '[인덕션]' }],
  ['전자레인지', '명사', '가전제품', '주방 가전', ['주방'], { difficulty: 2, speechNote: '[전자레인지]' }],
  ['밥솥', '명사', '가전제품', '주방 가전', ['주방'], { difficulty: 1, speechNote: '[밥쏟]' }],

  // 주방 가구·시설
  ['식탁', '명사', '가구', '주방 시설', ['주방', '거실'], { difficulty: 1, speechNote: '[식탁]' }],
  ['의자', '명사', '가구', '주방 시설', ['주방', '거실', '교실'], { difficulty: 1, speechNote: '[의자]' }],
  ['싱크대', '명사', '가구', '주방 시설', ['주방'], { difficulty: 2, speechNote: '[싱크대]' }],

  // 주방용품
  ['숟가락', '명사', '주방용품', '식사 도구', ['주방', '급식실'], { difficulty: 1, speechNote: '[숟까락]' }],
  ['젓가락', '명사', '주방용품', '식사 도구', ['주방', '급식실'], { difficulty: 1, speechNote: '[젇까락]' }],
  ['포크', '명사', '주방용품', '식사 도구', ['주방', '급식실'], { difficulty: 1, speechNote: '[포크]' }],
  ['컵', '명사', '주방용품', '식사 도구', ['주방', '교실'], { difficulty: 1, speechNote: '[컵]' }],
  ['접시', '명사', '주방용품', '식사 도구', ['주방', '급식실'], { difficulty: 1, speechNote: '[접씨]' }],
  ['그릇', '명사', '주방용품', '식사 도구', ['주방', '급식실'], { difficulty: 1, speechNote: '[그륻]' }],
  ['냄비', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 1, speechNote: '[냄비]' }],
  ['프라이팬', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 2, speechNote: '[프라이팬]' }],
  ['국자', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 1, speechNote: '[국짜]' }],
  ['칼', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 1, speechNote: '[칼]', memo: '다칠 수 있는 물건이라 함께 쓰는 상황을 정해 둔다.' }],
  ['도마', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 1, speechNote: '[도마]' }],
  ['뒤집개', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 2, speechNote: '[뒤집깨]' }],

  // 음식
  ['밥', '명사', '음식', '밥·면', ['주방', '급식실'], { difficulty: 1, speechNote: '[밥]' }],
  ['빵', '명사', '음식', '간식', ['주방', '교실'], { difficulty: 1, speechNote: '[빵]' }],
  ['계란', '명사', '음식', '재료', ['주방'], { states: ['깬'], difficulty: 1, speechNote: '[계란]' }],
  ['김밥', '명사', '음식', '밥·면', ['주방', '마트'], { difficulty: 1, speechNote: '[김밥]' }],
  ['국', '명사', '음식', '국·찌개', ['주방', '급식실'], { difficulty: 1, speechNote: '[국]' }],
  ['김치', '명사', '음식', '반찬', ['주방', '급식실'], { difficulty: 1, speechNote: '[김치]' }],
  ['고기', '명사', '음식', '반찬', ['주방', '마트'], { difficulty: 1, speechNote: '[고기]' }],

  // 음료
  ['물', '명사', '음료', '물', ['주방', '교실'], { difficulty: 1, speechNote: '[물]' }],
  ['우유', '명사', '음료', '유제품', ['주방', '마트'], { difficulty: 1, speechNote: '[우유]' }],
  ['주스', '명사', '음료', '과일 음료', ['주방', '마트'], { difficulty: 1, speechNote: '[주스]' }],

  // 과일
  ['사과', '명사', '과일', '과일', ['주방', '마트'], { states: ['씻은', '자른'], difficulty: 1, speechNote: '[사과]', memo: '씻은 사과·자른 사과 상태 그림을 비교하며 지도한다.' }],
  ['바나나', '명사', '과일', '과일', ['주방', '마트'], { difficulty: 1, speechNote: '[바나나]' }],
  ['포도', '명사', '과일', '과일', ['주방', '마트'], { difficulty: 1, speechNote: '[포도]' }],
  ['딸기', '명사', '과일', '과일', ['주방', '마트'], { difficulty: 1, speechNote: '[딸기]' }],
  ['귤', '명사', '과일', '과일', ['주방', '마트'], { difficulty: 1, speechNote: '[귤]' }],
  ['수박', '명사', '과일', '과일', ['주방', '마트'], { difficulty: 1, speechNote: '[수박]' }],

  // 채소
  ['당근', '명사', '채소', '채소', ['주방', '마트'], { difficulty: 1, speechNote: '[당근]' }],
  ['양파', '명사', '채소', '채소', ['주방', '마트'], { difficulty: 2, speechNote: '[양파]' }],
  ['감자', '명사', '채소', '채소', ['주방', '마트'], { difficulty: 1, speechNote: '[감자]' }],
  ['오이', '명사', '채소', '채소', ['주방', '마트'], { difficulty: 1, speechNote: '[오이]' }],

  // 생활용품
  ['수세미', '명사', '생활용품', '주방 생활', ['주방'], { difficulty: 2, speechNote: '[수세미]' }],
  ['행주', '명사', '생활용품', '주방 생활', ['주방'], { difficulty: 2, speechNote: '[행주]' }],
  ['주방세제', '명사', '생활용품', '주방 생활', ['주방'], { difficulty: 2, speechNote: '[주방세제]' }],

  // 사람
  ['엄마', '명사', '사람', '가족', ['주방', '거실', '아이 방'], { difficulty: 1, speechNote: '[엄마]' }],
  ['아빠', '명사', '사람', '가족', ['주방', '거실', '아이 방'], { difficulty: 1, speechNote: '[아빠]' }],
  ['남자아이', '명사', '사람', '아동', ['주방', '교실', '놀이터'], { difficulty: 1, speechNote: '[남자아이]' }],
  ['여자아이', '명사', '사람', '아동', ['주방', '교실', '놀이터'], { difficulty: 1, speechNote: '[여자아이]' }],
  ['할아버지', '명사', '사람', '가족', ['주방', '거실'], { difficulty: 1, speechNote: '[하라버지]' }],
  ['할머니', '명사', '사람', '가족', ['주방', '거실'], { difficulty: 1, speechNote: '[할머니]' }],
  ['아기', '명사', '사람', '가족', ['주방', '거실', '아이 방'], { difficulty: 1, speechNote: '[아기]' }],

  // 동작어
  ['먹다', '동사', '식사', '식사', ['주방', '급식실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[먹따]' }],
  ['마시다', '동사', '식사', '식사', ['주방', '교실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[마시다]' }],
  ['씻다', '동사', '위생', '위생', ['주방', '화장실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[씯따]' }],
  ['자르다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[자르다]' }],
  ['요리하다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene', 'life'], difficulty: 2, speechNote: '[요리하다]' }],
  ['닦다', '동사', '위생', '위생', ['주방', '거실', '교실'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[닥따]' }],
  ['설거지하다', '동사', '위생', '위생', ['주방'], { contents: ['learn', 'scene', 'life'], difficulty: 2, speechNote: '[설거지하다]' }],
  ['열다', '동사', '개폐 동작', '사물 조작', ['주방', '거실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[열다]' }],
  ['닫다', '동사', '개폐 동작', '사물 조작', ['주방', '거실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[닫따]' }],
  ['넣다', '동사', '사물 조작', '사물 조작', ['주방'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[너타]' }],
  ['꺼내다', '동사', '사물 조작', '사물 조작', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[꺼내다]' }],
  ['놓다', '동사', '사물 조작', '사물 조작', ['주방', '교실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[노타]' }],
  ['굽다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[굽따]' }],
  ['끓이다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 3, speechNote: '[끄리다]' }],

  // 형용사
  ['크다', '형용사', '크기', '크기', ['주방', '교실'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[크다]' }],
  ['작다', '형용사', '크기', '크기', ['주방', '교실'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[작따]' }],
  ['깨끗하다', '형용사', '청결', '청결', ['주방', '화장실'], { contents: ['learn', 'play'], difficulty: 2, speechNote: '[깨끄타다]' }],
  ['더럽다', '형용사', '청결', '청결', ['주방', '화장실', '놀이터'], { contents: ['learn', 'play'], difficulty: 2, speechNote: '[더럽따]' }],

  // 개념어
  ['위', '개념어', '공간', '공간', ['주방', '교실'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[위]' }],
  ['아래', '개념어', '공간', '공간', ['주방', '교실'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[아래]' }],
  ['안', '개념어', '공간', '공간', ['주방', '교실'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[안]' }],
  ['밖', '개념어', '공간', '공간', ['주방', '놀이터'], { contents: ['learn', 'play'], difficulty: 1, speechNote: '[박]' }],

  // ── 2026-12-06 추가 11종 (은영 님 승인) ──────────────────────────
  // 기존 어휘의 id(순번 기반)를 흔들지 않도록 표 끝에 덧붙인다.
  // 명사 6종 — 주방에서 함께 쓰는 사물
  ['물병', '명사', '주방용품', '음료 용기', ['주방', '교실', '놀이터'], { difficulty: 1, speechNote: '[물병]', memo: '“물병에 물을 따라요”처럼 동작어와 함께 문장으로 확장한다.' }],
  ['주전자', '명사', '주방용품', '조리 도구', ['주방'], { difficulty: 2, speechNote: '[주전자]', memo: '뜨거운 물이 든 주전자는 만지지 않는다는 안전 규칙과 함께 지도한다.' }],
  ['가위', '명사', '주방용품', '조리 도구', ['주방', '교실'], { difficulty: 1, speechNote: '[가위]', memo: '“가위로 자르다”처럼 자르다와 짝지어 쓴다. 날카로운 부분은 함께 확인한다.' }],
  ['쓰레기통', '명사', '생활용품', '주방 생활', ['주방', '교실', '아이 방'], { difficulty: 2, speechNote: '[쓰레기통]', memo: '“쓰레기는 쓰레기통에 버려요” 생활 규칙 문장으로 이어 준다.' }],
  ['키친타월', '명사', '생활용품', '주방 생활', ['주방'], { difficulty: 2, speechNote: '[키친타월]', memo: '닦다·씻다 동작과 함께 “키친타월로 닦아요”로 연습한다.' }],
  ['앞치마', '명사', '생활용품', '주방 생활', ['주방'], { difficulty: 2, speechNote: '[앞치마]', memo: '요리하기 전에 앞치마를 입는 순서 활동에 쓴다.' }],

  // 동사 5종 — 요리·생활 순서로 이어지는 동작어
  ['따르다', '동사', '사물 조작', '사물 조작', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[따르다]', relatedObjects: ['컵', '물병', '주전자'], memo: '“컵에 물을 따라요” 문장으로 목적어와 함께 익힌다.' }],
  ['까다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[까다]', relatedObjects: ['귤', '바나나', '감자'], memo: '“귤을 까요”처럼 과일 이름과 함께 쓴다. 까다 → 먹다 순서로 이어 준다.' }],
  ['앉다', '동사', '기본 동작', '기본 동작', ['주방', '거실', '교실'], { contents: ['learn', 'scene'], difficulty: 1, speechNote: '[안따]', relatedObjects: ['의자', '식탁'], memo: '“의자에 앉아요”처럼 장소·사물과 함께 지도한다. 서다와 짝을 이룬다.' }],
  ['섞다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[석따]', relatedObjects: ['그릇', '숟가락'], memo: '“그릇에 담고 섞어요” 순서 문장으로 연습한다.' }],
  ['젓다', '동사', '요리', '요리', ['주방'], { contents: ['learn', 'scene'], difficulty: 2, speechNote: '[젇따]', relatedObjects: ['냄비', '국자', '가스레인지'], memo: '“냄비를 젓어요”처럼 조리 순서(넣다 → 끓이다 → 젓다) 속에서 쓴다.' }],
];

function slug(word) {
  // 한글 단어를 ID에 쓸 수 있게 안정적인 짧은 해시 사용
  let h = 0;
  for (let i = 0; i < word.length; i += 1) h = (h * 31 + word.charCodeAt(i)) % 100000;
  return String(h).padStart(5, '0');
}

export function buildSeed() {
  const now = Date.now();
  const words = [];
  const assets = [];

  SEED_TABLE.forEach(([word, pos, category, subCategory, places, extra = {}], index) => {
    const id = `voc_seed_${slug(word)}_${index + 1}`;
    const wordId = id;
    const rel = RELATION_DEFAULTS[category] || { verbs: [], objects: [], concepts: [] };
    const imageIds = { default: null, extra: [], states: {} };

    const defaultArt = seedArt(word);
    if (defaultArt) {
      const assetId = `img_seed_${slug(word)}_${index + 1}_d`;
      assets.push({
        id: assetId,
        wordId,
        role: 'default',
        state: '',
        name: `${word}.webp`,
        mime: 'image/webp',
        dataUrl: artPath(defaultArt.file),
        width: defaultArt.w,
        height: defaultArt.h,
        source: 'seed',
        createdAt: now,
      });
      imageIds.default = assetId;
    } else {
      // 매니페스트에 없는 어휘만 임시 SVG로 대신한다.
      const fallbackArt = artDataUrl(word);
      if (fallbackArt) {
        const assetId = `img_seed_${slug(word)}_${index + 1}_d`;
        assets.push({
          id: assetId,
          wordId,
          role: 'default',
          state: '',
          name: `${word}.svg`,
          mime: 'image/svg+xml',
          dataUrl: fallbackArt,
          width: 200,
          height: 200,
          source: 'seed',
          createdAt: now,
        });
        imageIds.default = assetId;
      }
    }

    (extra.states || []).forEach((state, si) => {
      const stateArt = seedStateArt(word, state);
      const stateSvg = stateArt ? null : artDataUrl(`${word}|${state}`);
      if (!stateArt && !stateSvg) return;
      const assetId = `img_seed_${slug(word)}_${index + 1}_s${si + 1}`;
      assets.push({
        id: assetId,
        wordId,
        role: 'state',
        state,
        name: `${word}_${state}.webp`,
        mime: stateArt ? 'image/webp' : 'image/svg+xml',
        dataUrl: stateArt ? artPath(stateArt.file) : stateSvg,
        width: stateArt ? stateArt.w : 200,
        height: stateArt ? stateArt.h : 200,
        source: 'seed',
        createdAt: now,
      });
      imageIds.states[state] = assetId;
    });

    words.push({
      id,
      word,
      pos,
      category,
      subCategory,
      places,
      images: imageIds,
      relatedVerbs: extra.relatedVerbs || rel.verbs,
      relatedConcepts: extra.relatedConcepts || rel.concepts,
      relatedObjects: extra.relatedObjects || rel.objects,
      contents: extra.contents || ALL_CONTENTS,
      defaultSize: 100,
      defaultFlip: false,
      defaultRotation: 0,
      difficulty: extra.difficulty || 1,
      speechNote: extra.speechNote || '',
      memo: extra.memo || '',
      sortOrder: index + 1,
      createdAt: now,
      updatedAt: now,
      seeded: true,
    });
  });

  const kitchenDefault = seedBackgroundArt('kitchen_default');
  const kitchenEmpty = seedBackgroundArt('kitchen_empty');

  const backgrounds = [
    {
      id: 'bg_seed_kitchen_default',
      name: '주방 (기본 배경)',
      place: '주방',
      type: '기본',
      contents: ['scene', 'life'],
      memo: '가구와 시설이 놓인 기본 주방 배경. 사물을 더 얹어 장면을 꾸민다.',
      fit: 'cover',
      scale: 100,
      offsetX: 0,
      offsetY: 0,
      image: kitchenDefault
        ? { name: '주방_기본.webp', mime: 'image/webp', dataUrl: artPath(kitchenDefault.file), width: kitchenDefault.w, height: kitchenDefault.h, source: 'seed' }
        : { name: '주방_기본.svg', mime: 'image/svg+xml', dataUrl: backgroundDataUrl('주방', '기본'), width: 900, height: 600, source: 'seed' },
      createdAt: now,
      updatedAt: now,
      seeded: true,
    },
    {
      id: 'bg_seed_kitchen_empty',
      name: '주방 (빈 배경)',
      place: '주방',
      type: '빈',
      contents: ['scene', 'life'],
      memo: '아이와 함께 가구와 사물을 직접 놓아 보는 빈 주방 배경.',
      fit: 'cover',
      scale: 100,
      offsetX: 0,
      offsetY: 0,
      image: kitchenEmpty
        ? { name: '주방_빈.webp', mime: 'image/webp', dataUrl: artPath(kitchenEmpty.file), width: kitchenEmpty.w, height: kitchenEmpty.h, source: 'seed' }
        : { name: '주방_빈.svg', mime: 'image/svg+xml', dataUrl: backgroundDataUrl('주방', '빈'), width: 900, height: 600, source: 'seed' },
      createdAt: now,
      updatedAt: now,
      seeded: true,
    },
  ];

  const categories = {};
  for (const [pos, list] of Object.entries(DEFAULT_CATEGORIES)) {
    categories[pos] = [...list];
  }
  for (const w of words) {
    if (!categories[w.pos]) categories[w.pos] = [];
    if (w.category && !categories[w.pos].includes(w.category)) categories[w.pos].push(w.category);
  }

  return {
    words,
    assets,
    backgrounds,
    categories,
    seedVersion: SEED_VERSION,
    seededAt: now,
  };
}

export function seedMatchesArt() {
  return SEED_TABLE.every(([word, , , , , extra = {}]) => {
    if (!seedArt(word)) return false;
    return (extra.states || []).every((s) => Boolean(seedStateArt(word, s)));
  });
}

export const SEED_COUNT = SEED_TABLE.length;
export { SEED_TABLE, UNCATEGORIZED, slug };
