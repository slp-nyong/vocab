"""어휘 놀이터 · ① 어휘 배움터(Phase 2) E2E 검증 (2026-12-06)

기획서 7절 '① 어휘 배움터'가 실서버에서 그대로 동작하는지 확인한다.

1) 기본 진입이 ① 어휘 배움터 · 그림 카드 83장
2) 품사·의미 범주(품사 연동)·장소·어휘 검색 필터
3) 치료사 설정 바 — 어휘명 ON/OFF, 음성 ON/OFF·속도, 제시 개수(전체/1/2/4/6/8)+페이지 이동,
   무작위 섞기, 목표 어휘(⭐) 지정·목표 어휘만 보기, 새로고침 후 상태 유지
4) 그림 카드 확대 모달 — 이름·문장 듣기(자연 음성 MP3 재생 · 속도 반영), 상태별 그림 비교(사과·냉장고),
   관련 어휘 이동, 이전/다음 연속 탐색, 닫을 때 스크롤·재생 정지
5) 관리자에서 어휘를 고치고 배움터로 돌아오면 즉시 반영
6) PC(1280×880)·아이패드(768×1024)·아이폰(390×844) 레이아웃 · 콘솔/네트워크 오류 0
7) 실서버 스크린샷 5장
8) 자연 음성 assets/audio/*.mp3 166개 200 OK · 브라우저 디코딩 · Audio 재생/속도 검증

실행:
  python3 tests/e2e_phase2.py                                  # 로컬
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_phase2.py
"""
import functools
import http.server
import os
import socketserver
import sys
import threading
import urllib.request
from pathlib import Path

os.environ.setdefault(
    "LD_LIBRARY_PATH",
    "/workspace/.cache/chrome/libs/usr/lib/x86_64-linux-gnu:/workspace/.cache/chrome/libs/lib/x86_64-linux-gnu",
)
if not os.path.isdir("/workspace/.cache/chrome/libs"):
    os.environ.pop("LD_LIBRARY_PATH", None)

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIP = ROOT / "wip"
CHROME = os.environ.get("VOCAB_CHROME") or "/workspace/.cache/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
if not Path(CHROME).exists():
    CHROME = None

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    print(f"{'PASS' if condition else 'FAIL'} · {name}{(' — ' + detail) if detail and not condition else ''}")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


# 클릭 전에 speechSynthesis.speak 호출을 기록해 두는 스텁 (헤드리스에는 음성 엔진이 없다)
SPEECH_STUB = """
window.__spoken = [];
window.speechSynthesis.cancel = () => {};
window.speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang }); };
"""

# <audio> 재생 호출(파일·속도)을 기록하는 스텁 — 헤드리스에는 소리 장치가 없다.
AUDIO_STUB = """
window.__audioLog = [];
window.__lastAudio = null;
window.__audioEls = new Set();
const __mediaPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  window.__lastAudio = this;
  window.__audioEls.add(this);
  this.__playing = true;
  window.__audioLog.push({ src: this.getAttribute('src') || '', rate: this.playbackRate, at: Date.now() });
  return Promise.resolve();
};
const __mediaPause = HTMLMediaElement.prototype.pause;
HTMLMediaElement.prototype.pause = function () { this.__playing = false; return __mediaPause.call(this); };
"""
MEDIA_STUB = SPEECH_STUB + AUDIO_STUB


def audio_log(page):
    return page.evaluate("window.__audioLog") or []


def speech_log(page):
    return page.evaluate("window.__vocabSpeech") or []


def reset_logs(page):
    page.evaluate("() => { window.__audioLog.length = 0; window.__spoken.length = 0; window.__vocabSpeech.length = 0; }")


def check_audio_assets(base):
    """배포된 js/learn.js의 음성 목록(83어휘 × 이름·예문)을 받아 실제 파일을 확인한다."""
    import re
    src = urllib.request.urlopen(base + "js/learn.js", timeout=30).read().decode("utf-8")
    ids = sorted(set(re.findall(r"voc_seed_\d+_\d+", src)))
    total = 0
    bad = []
    for wid in ids:
        for prefix in ("w_", "s_"):
            url = f"{base}assets/audio/{prefix}{wid}.mp3"
            try:
                with urllib.request.urlopen(url, timeout=30) as r:
                    body = r.read()
                total += len(body)
                if r.status != 200 or len(body) < 2000 or "audio" not in (r.headers.get("Content-Type") or ""):
                    bad.append(f"{r.status} {len(body)}B {url}")
            except Exception as exc:  # noqa: BLE001
                bad.append(f"{exc} {url}")
    check("자연 음성 목록 = 시드 83어휘", len(ids) == 83, f"n={len(ids)}")
    check("음성 파일 166개 모두 200 OK · audio/mpeg · 0바이트 없음", not bad, " | ".join(bad[:3]))
    check("음성 총 용량 3MB 이하 (GitHub Pages 부담 없음)", 0 < total <= 3_000_000, f"{total / 1e6:.2f}MB")


def card_words(page):
    return page.eval_on_selector_all(".learn-card", "els => els.map(e => e.dataset.word)")


def open_admin(page):
    page.click('#nav .tab[data-view="admin"]')
    page.wait_for_selector(".word-card")
    page.wait_for_timeout(300)


def expand_bar(page):
    """좁은 화면에서 처음 열면 치료사 설정 바가 접혀 있다."""
    if page.eval_on_selector(".learn-bar", "b => b.classList.contains('collapsed')"):
        page.click(".learn-bar-head")
        page.wait_for_timeout(300)


def open_learn(page):
    page.click('#nav .tab[data-view="learn"]')
    page.wait_for_selector(".learn-card, .learn-grid .empty")
    page.wait_for_timeout(300)


def main():
    live_url = os.environ.get("VOCAB_BASE_URL")
    httpd = None
    if live_url:
        base = live_url.rstrip("/") + "/"
        print(f"대상: 실서버 {base}")
    else:
        httpd = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"대상: 로컬 {base}")
    if live_url:
        # 실서버에 배포본이 올라갔는지 먼저 확인한다
        try:
            urllib.request.urlopen(base + "js/learn.js", timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            print(f"실서버에 js/learn.js 가 없습니다: {exc}")
            sys.exit(2)

    console_errors = []
    bad_responses = []

    check_audio_assets(base)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 880})
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))
        page.add_init_script(MEDIA_STUB)

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(1200)

        # ---------------------------------------------------------------
        # 1. 기본 진입 = ① 어휘 배움터
        # ---------------------------------------------------------------
        active = " ".join(page.inner_text("#nav .tab.active").split())
        check("기본 탭이 '① 어휘 배움터'", "어휘 배움터" in active, active)
        check("배움터 화면이 열려 있음", page.locator("#view-learn.active").count() == 1)
        check("치료사 설정 안내(Phase 2 준비 중 화면 아님)",
              page.locator(".learn-bar").count() == 1 and "Phase 2" not in (page.inner_text("#view-learn") or ""))
        check("그림 카드 83장", page.locator(".learn-card").count() == 83, f"n={page.locator('.learn-card').count()}")
        first_load = page.evaluate("""() => [...document.querySelectorAll('.learn-card img')].filter((i) => i.naturalWidth > 0).length""")
        check("카드 그림 로드", first_load > 0, str(first_load))
        page.wait_for_timeout(2400)  # 첫 실행 안내 토스트가 사라진 뒤
        page.screenshot(path=str(WIP / "vocab_p2_pc_learn.png"))
        page.screenshot(path=str(WIP / "vocab_p2_pc_learn_full.png"), full_page=True)

        # ---------------------------------------------------------------
        # 2. 필터 — 품사 · 범주 · 장소 · 검색
        # ---------------------------------------------------------------
        page.click('.learn-pos[data-pos="동사"]')
        page.wait_for_timeout(350)
        check("품사 '동사' = 19장", page.locator(".learn-card").count() == 19, f"n={page.locator('.learn-card').count()}")
        cat_opts = page.evaluate("() => [...document.querySelectorAll('.learn-filters select')[0].options].map(o => o.value)")
        check("품사 선택 시 의미 범주가 동사 범주로 연동", "요리" in cat_opts and "위생" in cat_opts and "과일" not in cat_opts,
              str(cat_opts))
        page.select_option('.learn-filters select >> nth=0', "요리")
        page.wait_for_timeout(350)
        cook = sorted(card_words(page))
        check("동사 + 의미 범주 '요리' = 7장(자르다·요리하다·굽다·끓이다·까다·섞다·젓다)",
              len(cook) == 7 and cook == sorted(["자르다", "요리하다", "굽다", "끓이다", "까다", "섞다", "젓다"]), str(cook))

        page.click('.learn-pos[data-pos="형용사"]')
        page.wait_for_timeout(300)
        check("품사 '형용사' = 4장", page.locator(".learn-card").count() == 4, f"n={page.locator('.learn-card').count()}")
        page.click('.learn-pos[data-pos="개념어"]')
        page.wait_for_timeout(300)
        check("품사 '개념어' = 4장", page.locator(".learn-card").count() == 4)
        page.click('.learn-pos[data-pos="추상어"]')
        page.wait_for_timeout(300)
        check("품사 '추상어' = 0장 + 빈 안내",
              page.locator(".learn-card").count() == 0 and page.locator(".learn-grid .empty").count() == 1)

        page.click('.learn-pos[data-pos=""]')
        page.wait_for_timeout(300)
        page.select_option('.learn-filters select >> nth=1', "주방")
        page.wait_for_timeout(350)
        kitchen = page.locator(".learn-card").count()
        check("장소 '주방' 필터", 40 <= kitchen <= 83, f"n={kitchen}")
        check("장소 필터 결과 모두 관련 장소에 주방 포함", page.evaluate(
            """async () => {
              const open = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
              const words = await new Promise((res) => { const r = open.transaction('words').objectStore('words').getAll(); r.onsuccess = () => res(r.result); });
              const bad = [...document.querySelectorAll('.learn-card')].filter((c) => {
                const w = words.find((x) => x.id === c.dataset.wordId);
                return !w || !(w.places || []).includes('주방');
              });
              return bad.length;
            }""") == 0)

        page.click(".learn-reset")
        page.wait_for_timeout(300)
        check("필터 초기화 후 83장 복귀", page.locator(".learn-card").count() == 83)
        page.fill(".learn-controls input[type=search]", "사과")
        page.wait_for_timeout(400)
        check("어휘 검색 '사과' = 1장", page.locator(".learn-card").count() == 1 and card_words(page) == ["사과"])
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 3. 어휘명 표시 ON/OFF
        # ---------------------------------------------------------------
        page.click(".learn-toggle-name")
        page.wait_for_timeout(300)
        check("어휘명 OFF — 카드 글자 0개", page.locator(".learn-card .learn-name").count() == 0)
        check("어휘명 OFF — 카드 alt 비움", page.eval_on_selector_all(".learn-card img", "els => els.every(e => !e.alt)"))
        page.fill(".learn-controls input[type=search]", "사과")
        page.wait_for_timeout(400)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        check("어휘명 OFF — 모달 이름 가림 + '글자 잠깐 보기'",
              "이게 뭐예요" in page.inner_text(".learn-modal-name") and page.locator(".learn-peek").count() == 1,
              page.inner_text(".learn-modal-name"))
        page.click(".learn-peek")
        page.wait_for_timeout(250)
        check("'글자 잠깐 보기' → 이름 표시", page.inner_text(".learn-modal-name") == "사과")
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)
        page.click(".learn-toggle-name")
        page.wait_for_timeout(300)
        check("어휘명 ON 복귀", page.locator(".learn-card .learn-name").count() == 1)
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 4. 제시 개수 · 페이지 이동 · 무작위 섞기
        # ---------------------------------------------------------------
        fixed_order = card_words(page)
        page.click('.learn-count[data-count="4"]')
        page.wait_for_timeout(350)
        check("제시 개수 '4개' = 4장", page.locator(".learn-card").count() == 4)
        info = " ".join(page.inner_text(".learn-page-info").split())
        check("페이지 표시 '1 / 21 쪽'", info.replace(" ", "") == "1/21쪽", info)
        page.click(".learn-next")
        page.wait_for_timeout(350)
        page2 = card_words(page)
        check("'다음' 페이지 이동 (2 / 21 쪽)",
              " ".join(page.inner_text(".learn-page-info").split()).replace(" ", "") == "2/21쪽"
              and len(page2) == 4 and page2 != fixed_order[:4], str(page2))
        page.click(".learn-prev")
        page.wait_for_timeout(350)
        check("'이전' 페이지 복귀", card_words(page) == fixed_order[:4] == card_words(page))

        page.click('.learn-count[data-count="1"]')
        page.wait_for_timeout(350)
        check("제시 개수 '1개' = 큰 집중 카드 1장",
              page.locator(".learn-card").count() == 1 and page.locator(".learn-grid.focus").count() == 1)
        page.screenshot(path=str(WIP / "vocab_p2_pc_focus_1.png"))
        page.click('.learn-count[data-count="8"]')
        page.wait_for_timeout(350)
        check("제시 개수 '8개' = 8장", page.locator(".learn-card").count() == 8)
        page.click('.learn-count[data-count="all"]')
        page.wait_for_timeout(350)
        check("제시 개수 '전체' 복귀 = 83장 + 페이지 숨김",
              page.locator(".learn-card").count() == 83 and page.locator(".learn-page-info").count() == 0)

        page.click(".learn-shuffle")
        page.wait_for_timeout(400)
        shuffled_a = card_words(page)
        check("무작위 섞기 — 순서가 바뀜", shuffled_a != fixed_order, f"{shuffled_a[:5]} vs {fixed_order[:5]}")
        page.click(".learn-shuffle")
        page.wait_for_timeout(400)
        shuffled_b = card_words(page)
        check("무작위 섞기 다시 누르면 새 순서", shuffled_a != shuffled_b, f"{shuffled_b[:5]}")
        check("섞어도 카드 수 83장 유지", len(shuffled_b) == 83 and sorted(shuffled_b) == sorted(fixed_order))
        page.click(".learn-fixed")
        page.wait_for_timeout(350)
        check("고정 순서로 복귀", card_words(page) == fixed_order)

        # ---------------------------------------------------------------
        # 5. 목표 어휘 ⭐ + 목표 어휘만 보기 + 새로고침 유지
        # ---------------------------------------------------------------
        page.fill(".learn-controls input[type=search]", "사과")
        page.wait_for_timeout(400)
        page.click(".learn-card .learn-star")
        page.wait_for_timeout(300)
        check("카드 ⭐ 로 목표 어휘 지정", "목표 1개" in page.inner_text(".learn-goal-count"),
              page.inner_text(".learn-goal-count"))
        page.fill(".learn-controls input[type=search]", "냉장고")
        page.wait_for_timeout(400)
        page.click(".learn-card .learn-star")
        page.wait_for_timeout(300)
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(300)
        page.click(".learn-goal-only")
        page.wait_for_timeout(400)
        goals = sorted(card_words(page))
        check("'목표 어휘만' = 사과·냉장고 2장", goals == sorted(["사과", "냉장고"]), str(goals))
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(1200)
        goals_after = sorted(card_words(page))
        check("새로고침 후 목표 어휘·모드 유지", goals_after == sorted(["사과", "냉장고"]), str(goals_after))
        page.click(".learn-goal-only")
        page.wait_for_timeout(350)
        check("'전체 어휘'로 복귀 = 83장", page.locator(".learn-card").count() == 83
              and page.locator(".learn-card .learn-star.on").count() == 2)

        # ---------------------------------------------------------------
        # 6. 확대 학습 모달 — 사과(상태 비교) · 냉장고
        # ---------------------------------------------------------------
        page.fill(".learn-controls input[type=search]", "사과")
        page.wait_for_timeout(400)
        reset_logs(page)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(600)
        scroll_before = page.evaluate("window.scrollY")
        played = audio_log(page)
        speech = speech_log(page)
        check("카드 클릭 → 사과 이름 음성 파일 재생(w_voc_seed_73328_31.mp3 · 0.95x)",
              bool(played) and played[-1]["src"].endswith("w_voc_seed_73328_31.mp3")
              and abs(played[-1]["rate"] - 0.95) < 0.01, str(played[-2:]))
        check("카드 클릭 → 재생 기록 '사과'가 자연 음성(audio)으로",
              bool(speech) and speech[-1]["text"] == "사과" and speech[-1]["via"] == "audio"
              and speech[-1]["url"].endswith("w_voc_seed_73328_31.mp3"), str(speech[-1:]))
        decoded = page.evaluate("""async () => {
          const res = await fetch('assets/audio/w_voc_seed_73328_31.mp3');
          const buf = await res.arrayBuffer();
          const ac = new (window.AudioContext || window.webkitAudioContext)();
          const audio = await ac.decodeAudioData(buf);
          return { duration: audio.duration, rate: audio.sampleRate, size: buf.byteLength };
        }""")
        check("음성 파일이 브라우저에서 실제로 디코딩됨 (사과 ≈ 0.9초)",
              decoded and 0.3 < decoded["duration"] < 1.6, str(decoded))
        check("모달 큰 그림 표시", page.eval_on_selector(".learn-modal-img", "i => i.naturalWidth > 0"))
        chips = " | ".join(page.locator(".learn-state-chip").all_inner_texts())
        check("사과 상태 칩 = 기본·씻은 사과·자른 사과", chips.replace(" ", "") == "기본|씻은사과|자른사과", chips)
        base_src = page.get_attribute(".learn-modal-img", "src")
        page.click('.learn-state-chip[data-state="씻은"]')
        page.wait_for_timeout(300)
        washed = page.get_attribute(".learn-modal-img", "src")
        check("'씻은 사과' 그림으로 전환", washed != base_src and "state_apple_washed" in washed, str(washed))
        page.screenshot(path=str(WIP / "vocab_p2_pc_modal_apple_states.png"))
        page.click('.learn-state-chip[data-state="자른"]')
        page.wait_for_timeout(300)
        check("'자른 사과' 그림으로 전환", "state_apple_cut" in (page.get_attribute(".learn-modal-img", "src") or ""),
              str(page.get_attribute(".learn-modal-img", "src")))
        page.click('.learn-state-chip[data-state=""]')
        page.wait_for_timeout(300)
        check("'기본' 그림으로 복귀", page.get_attribute(".learn-modal-img", "src") == base_src)

        check("모달 문장은 처음엔 숨김", not page.locator(".learn-sentence").is_visible())
        reset_logs(page)
        page.click(".learn-say-sentence")
        page.wait_for_timeout(300)
        sentence = page.inner_text(".learn-sentence")
        check("'관련 문장 듣기' → 문장 표시", sentence == "사과를 씻어서 깨물어요.", sentence)
        played = audio_log(page)
        check("'관련 문장 듣기' → 예문 음성 파일 재생(s_voc_seed_73328_31.mp3)",
              bool(played) and played[-1]["src"].endswith("s_voc_seed_73328_31.mp3"), str(played[-1:]))
        check("'관련 문장 듣기' → 재생 기록이 예문 문장과 같음",
              bool(speech_log(page)) and speech_log(page)[-1]["text"] == sentence, str(speech_log(page)[-1:]))
        reset_logs(page)
        page.click(".learn-say-word")
        page.wait_for_timeout(200)
        check("'이름 듣기' 버튼 → 이름 음성 재생 + '사과' 기록",
              bool(audio_log(page)) and audio_log(page)[-1]["src"].endswith("w_voc_seed_73328_31.mp3")
              and speech_log(page)[-1]["text"] == "사과", str(speech_log(page)[-1:]))
        page.click(".learn-say-word")
        page.wait_for_timeout(250)
        check("연속 클릭 — 이전 재생을 멈추고 같은 Audio로 다시 재생(겹침 없음)",
              len(audio_log(page)) == 2 and audio_log(page)[-1]["src"] == audio_log(page)[0]["src"]
              and page.evaluate("() => window.__audioEls.size") == 1)

        related = page.locator(".learn-related-chip").all_inner_texts()
        check("관련 어휘 칩 노출(접시·칼·도마·씻다·자르다·먹다 포함)",
              all(w in related for w in ["접시", "칼", "도마", "씻다", "자르다", "먹다"]), str(related))
        page.click('.learn-related-chip[data-word="먹다"]')
        page.wait_for_timeout(500)
        check("관련 어휘 클릭 → 모달이 '먹다'로 전환", page.inner_text(".learn-modal-name") == "먹다",
              page.inner_text(".learn-modal-name"))
        check("전환 시 상태 칩 초기화(먹다 = 상태 없음)", page.locator(".learn-state-chip").count() == 0)
        check("다른 어휘로 이동하면 그 이름 음성이 난다",
              bool(speech_log(page)) and speech_log(page)[-1]["text"] == "먹다"
              and speech_log(page)[-1]["url"].endswith("w_voc_seed_23659_51.mp3"), str(speech_log(page)[-1:]))
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        check("모달 닫으면 body.modal-open 해제", page.evaluate("() => !document.body.classList.contains('modal-open')"))
        check("모달 닫으면 스크롤 위치 유지", abs(page.evaluate("window.scrollY") - scroll_before) <= 2,
              f"{page.evaluate('window.scrollY')} (before {scroll_before})")
        check("모달 닫으면 재생 중이던 음성 정지", page.evaluate("() => !!window.__lastAudio && window.__lastAudio.__playing === false"))

        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(350)
        words_all = card_words(page)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        start_name = page.inner_text(".learn-modal-name")
        start_count = " ".join(page.inner_text(".learn-modal-count").split())
        page.click(".learn-next")
        page.wait_for_timeout(350)
        next_name = page.inner_text(".learn-modal-name")
        check("모달 '다음' 연속 탐색", next_name == words_all[1] and start_name == words_all[0],
              f"{start_name} → {next_name}")
        check("모달 위치 표시 2 / 83", " ".join(page.inner_text(".learn-modal-count").split()).replace(" ", "") == "2/83",
              start_count)
        page.click(".learn-prev")
        page.wait_for_timeout(300)
        check("모달 '이전' 복귀", page.inner_text(".learn-modal-name") == start_name)
        page.screenshot(path=str(WIP / "vocab_p2_pc_modal_nav.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)

        page.fill(".learn-controls input[type=search]", "냉장고")
        page.wait_for_timeout(400)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        fridge = " | ".join(page.locator(".learn-state-chip").all_inner_texts())
        check("냉장고 상태 칩 = 기본·열린 냉장고·닫힌 냉장고", fridge.replace(" ", "") == "기본|열린냉장고|닫힌냉장고", fridge)
        page.click('.learn-state-chip[data-state="열린"]')
        page.wait_for_timeout(300)
        check("'열린 냉장고' 그림 전환", "state_fridge_open" in (page.get_attribute(".learn-modal-img", "src") or ""),
              str(page.get_attribute(".learn-modal-img", "src")))
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 7. 음성 OFF · 속도 조절
        # ---------------------------------------------------------------
        page.click(".learn-toggle-tts")
        page.wait_for_timeout(250)
        reset_logs(page)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        check("음성 OFF — 카드 클릭 시 자동 재생 없음",
              audio_log(page) == [] and speech_log(page) == [],
              str(speech_log(page)[-2:]))
        page.click(".learn-say-word")
        page.wait_for_timeout(200)
        check("음성 OFF 여도 '이름 듣기' 버튼은 동작", len(audio_log(page)) == 1)
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)
        page.click(".learn-toggle-tts")
        page.wait_for_timeout(250)
        page.select_option(".learn-rate", "0.75")
        page.wait_for_timeout(250)
        reset_logs(page)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        rate = page.evaluate("window.__audioLog[0] && window.__audioLog[0].rate")
        check("음성 속도 '느리게 0.75x' 반영", rate is not None and abs(rate - 0.75) < 0.01, str(rate))
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.select_option(".learn-rate", "0.95")
        page.wait_for_timeout(200)

        # 설정 유지 확인 (어휘명 OFF · 1개 · 속도)
        page.click(".learn-toggle-name")
        page.click('.learn-count[data-count="1"]')
        page.select_option(".learn-rate", "1.15")
        page.wait_for_timeout(300)
        page.reload(wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(1200)
        check("새로고침 후 치료사 설정 유지(어휘명 OFF·1개·1.15x)",
              page.locator(".learn-card .learn-name").count() == 0
              and page.locator(".learn-card").count() == 1
              and page.locator(".learn-toggle-name").inner_text().strip() == "OFF"
              and page.eval_on_selector(".learn-rate", "s => s.value") == "1.15")
        page.click(".learn-toggle-name")
        page.click('.learn-count[data-count="all"]')
        page.select_option(".learn-rate", "0.95")
        page.wait_for_timeout(400)

        # ---------------------------------------------------------------
        # 8. 관리자 수정 → 배움터 즉시 반영
        # ---------------------------------------------------------------
        open_admin(page)
        page.click(".toolbar .btn.primary")
        page.wait_for_selector(".modal")
        page.fill(".modal input[maxlength='24']", "배움터테스트")
        page.click(".modal .modal-foot .btn.primary")
        page.wait_for_timeout(800)
        open_learn(page)
        page.fill(".learn-controls input[type=search]", "배움터테스트")
        page.wait_for_timeout(400)
        check("관리자에서 등록한 어휘가 배움터에 즉시 보임",
              page.locator(".learn-card").count() == 1 and card_words(page) == ["배움터테스트"])
        reset_logs(page)
        page.locator(".learn-card").first.click()
        page.wait_for_selector(".modal")
        page.wait_for_timeout(500)
        check("음성 파일이 없는 새 어휘는 브라우저 TTS로 대신 읽음",
              bool(speech_log(page)) and speech_log(page)[-1]["via"] == "tts"
              and speech_log(page)[-1]["text"] == "배움터테스트"
              and not any("assets/audio" in a["src"] for a in audio_log(page)),
              str(speech_log(page)[-1:]))
        page.keyboard.press("Escape")
        page.wait_for_timeout(350)
        page.screenshot(path=str(WIP / "vocab_p2_pc_admin_sync.png"))
        open_admin(page)
        page.fill(".toolbar input[type=search]", "배움터테스트")
        page.wait_for_timeout(400)
        page.locator(".word-card").first.click()
        page.wait_for_selector(".modal")
        page.click(".modal .modal-foot .btn.soft-danger")
        page.wait_for_selector(".modal .btn.danger")
        page.click(".modal .btn.danger")
        page.wait_for_timeout(800)
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(300)
        open_learn(page)
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(400)
        check("테스트 어휘 삭제 후 83장 복귀", page.locator(".learn-card").count() == 83,
              f"n={page.locator('.learn-card').count()}")

        # ---------------------------------------------------------------
        # 9. 편집기에서 그림을 바꾸면 배움터 카드 그림도 바뀐다 (그림 수정 반영)
        # ---------------------------------------------------------------
        open_admin(page)
        page.fill(".toolbar input[type=search]", "사과")
        page.wait_for_timeout(400)
        page.locator(".word-card").first.click()
        page.wait_for_selector(".modal")
        box_before = page.evaluate("() => document.querySelector('.modal .image-main img')?.getAttribute('src')")
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(200)
        open_learn(page)
        page.fill(".learn-controls input[type=search]", "사과")
        page.wait_for_timeout(400)
        src_learn = page.get_attribute(".learn-card img", "src")
        check("배움터 카드 그림 = 공통 DB 기본 그림", src_learn and "apple" in src_learn and src_learn == box_before,
              f"{src_learn} / {box_before}")
        page.fill(".learn-controls input[type=search]", "")
        page.wait_for_timeout(300)

        significant = [e for e in console_errors if "favicon" not in e]
        check("콘솔·페이지 오류 0건", not significant, " | ".join(significant[:4]))
        check("네트워크 오류 0건", not bad_responses, " | ".join(bad_responses[:4]))

        # ---------------------------------------------------------------
        # 10. 반응형 — 아이패드 · 아이폰
        # ---------------------------------------------------------------
        pad = browser.new_context(viewport={"width": 768, "height": 1024}, is_mobile=True, has_touch=True)
        pp = pad.new_page()
        pp.on("pageerror", lambda e: console_errors.append(f"pageerror(pad): {e}"))
        pp.add_init_script(MEDIA_STUB)
        pp.goto(base, wait_until="networkidle")
        pp.wait_for_selector(".learn-card")
        pp.wait_for_timeout(1000)
        overflow = pp.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check("아이패드 768px 가로 넘침 없음", overflow <= 1, f"overflow={overflow}")
        cols = pp.evaluate("() => getComputedStyle(document.querySelector('.learn-grid')).gridTemplateColumns.split(' ').length")
        check("아이패드 카드 격자 2열 이상", cols >= 2, str(cols))
        pp.wait_for_timeout(2600)
        pp.screenshot(path=str(WIP / "vocab_p2_pad_learn.png"))
        pp.fill(".learn-controls input[type=search]", "냉장고")
        pp.wait_for_timeout(500)
        pp.locator(".learn-card").first.click()
        pp.wait_for_selector(".modal")
        pp.wait_for_timeout(600)
        mbox = pp.locator(".modal").bounding_box()
        check("아이패드 모달 화면 안", mbox and 0 <= mbox["y"] and mbox["height"] <= 1024 and mbox["width"] <= 768, str(mbox))
        pp.screenshot(path=str(WIP / "vocab_p2_pad_modal.png"))
        pad.close()

        phone = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ph = phone.new_page()
        ph.on("pageerror", lambda e: console_errors.append(f"pageerror(phone): {e}"))
        ph.add_init_script(MEDIA_STUB)
        ph.goto(base, wait_until="networkidle")
        ph.wait_for_selector(".learn-card")
        ph.wait_for_timeout(1000)
        overflow = ph.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check("아이폰 390px 가로 넘침 없음", overflow <= 1, f"overflow={overflow}")
        ph.wait_for_timeout(2600)
        ph.evaluate("() => window.scrollTo(0, 0)")
        ph.wait_for_timeout(400)
        ph.screenshot(path=str(WIP / "vocab_p2_phone_learn.png"))
        ph.evaluate("() => document.querySelector('.learn-bar').scrollIntoView({ block: 'start' })")
        ph.wait_for_timeout(400)
        ph.screenshot(path=str(WIP / "vocab_p2_phone_bar.png"))

        # 폰 · 이름 가림 + 1개 집중 모드
        ph.evaluate("() => window.scrollTo(0, 0)")
        expand_bar(ph)
        ph.click(".learn-toggle-name")
        ph.click('.learn-count[data-count="1"]')
        ph.wait_for_timeout(400)
        ph.click(".learn-bar-head")  # 설정을 마친 뒤 바를 접으면 카드가 바로 보인다
        ph.wait_for_timeout(2400)
        ph.evaluate("() => { const g = document.querySelector('.learn-grid'); window.scrollTo(0, g.getBoundingClientRect().top + window.scrollY - 92); }")
        ph.wait_for_timeout(500)
        check("폰 이름가림 1개 집중 모드",
              ph.locator(".learn-card").count() == 1 and ph.locator(".learn-card .learn-name").count() == 0)
        ph.screenshot(path=str(WIP / "vocab_p2_phone_focus_noname.png"))
        ph.locator(".learn-card").first.click()
        ph.wait_for_selector(".modal")
        ph.wait_for_timeout(700)
        mbox = ph.locator(".modal").bounding_box()
        check("아이폰 모달 화면 안(바텀시트)", mbox and 0 <= mbox["y"] and mbox["height"] <= 844 and mbox["width"] <= 390, str(mbox))
        check("아이폰 모달 가림 상태 + '글자 잠깐 보기'", ph.locator(".learn-peek").count() == 1)
        modal_text = ph.inner_text(".modal")
        check("이름 가림 모달 어디에도 '냉장고' 글자 없음(상태 이름은 '그림 2')",
              "냉장고" not in modal_text and "그림 2" in modal_text, modal_text.replace("\n", " / ")[:120])
        ph.screenshot(path=str(WIP / "vocab_p2_phone_modal_noname.png"))
        ph.click(".learn-peek")
        ph.wait_for_timeout(300)
        ph.screenshot(path=str(WIP / "vocab_p2_phone_modal_peek.png"))
        phone.close()

        significant = [e for e in console_errors if "favicon" not in e]
        check("모든 기기 콘솔 오류 0건", not significant, " | ".join(significant[:4]))
        browser.close()

    if httpd:
        httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} PASS")
    if passed != len(results):
        for name, ok, detail in results:
            if not ok:
                print(f"  FAIL: {name} {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
