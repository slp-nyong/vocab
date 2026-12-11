"""어휘 놀이터 · ③ 생활 속 어휘(Phase 4) E2E 검증 (2026-12-11 · 냉장고 양문형·터치 중심)

기획서 9장 '생활 속 어휘'가 로컬/실서버에서 그대로 동작하는지 확인한다.
이번 판은 냉장고 양문형 외형·아래 조작 버튼 제거(톡·끌기 중심)·문 소리 '문 열어요/문 닫아요'·
보통 음성 속도 1.00x·지시 수행 빈 상태 시작을 검증한다.

1) 진입 — ③ 탭에서 주방 메인(배경 + 6개 핫스팟 + 6개 카드)
2) 모드 전환 — 자유 조작 / 지시 수행, 지시 카드·음성(mp3)·완료 뒤 [다음 지시] 수동 넘김
3) 냉장고 — 양문(문짝 2·손잡이 2)·아래 버튼 없음, 문짝 톡으로 열고 닫기(l_37·l_38),
   칸을 먼저 톡 → 그 칸에 넣기·칸 취소, 트레이·냉장고 안 음식 끌기, 안 음식 톡 → 꺼내기,
   꺼낸 음식 톡 → 다시 넣기, 실행 취소·초기화, 지시 수행 전환 시 빈 냉장고에서 시작
4) 싱크대 — 아래 그릇 톡 → 개수대에 바로, 그릇 톡마다 더러움 → 거품 → 헹굼 → 깨끗(건조대),
   선택 없이도 하단 버튼이 첫 그릇에 적용
5) 도마 — 재료 5종만, 통째 톡 → 두 조각 → 네 조각, 다 잘린 조각 톡 → 접시, 접시 톡 → 도마,
   칼 버튼(선택 없이 안 잘린 것부터)·칼 끌기·모두 담기
6) 가스레인지 — 냄비 없이 음식 톡 → 기본 냄비 자동, 음식 톡 → 불 켜짐·익기, 다 익은 음식 톡 → 그릇
7) 전자레인지 — 음식 톡 → 문 열리며 기본 접시에 담겨 들어감, 10·30·60초 톡 → 문 닫고 바로 데우기,
   다 되면 문이 열리고 음식 톡 → 꺼내기, 금속 거부 안전 안내, 이미 닫힌 문 지시는 다시 해야 완료
8) 식탁 — 식기·음식 톡 → 빈 자리 순서대로, 담긴 음식 톡 → 냠냠 먹기, 다 먹으면 톡 → 치우기,
   자리를 먼저 누르면 그 자리에 놓기
9) PC(1280)·아이패드(768)·아이폰(390) 레이아웃 · 가로 넘침 없음 · 콘솔/네트워크 오류 0
10) 화면 캡처 — downloads/vocab-life-phase4/simple_*.png (도마 5종·싱크대·전자레인지·식탁, PC/폰)

실행:
  python3 tests/e2e_life.py
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_life.py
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
SHOTS = Path("/workspace/downloads/vocab-life-phase4")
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


SPEECH_STUB = """
window.__spoken = [];
window.speechSynthesis.cancel = () => {};
window.speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang }); };
"""

AUDIO_STUB = """
window.__audioLog = [];
const __mediaPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
  this.__playing = true;
  window.__audioLog.push({ src: this.getAttribute('src') || '', rate: this.playbackRate, at: Date.now() });
  return Promise.resolve();
};
const __mediaPause = HTMLMediaElement.prototype.pause;
HTMLMediaElement.prototype.pause = function () { this.__playing = false; return __mediaPause.call(this); };
"""

MEDIA_STUB = SPEECH_STUB + AUDIO_STUB


def toast_text(page):
    return page.inner_text("#toast") if page.locator("#toast").count() else ""


def reset_logs(page):
    page.evaluate("() => { window.__audioLog = []; window.__spoken = []; }")
    page.wait_for_timeout(120)


def open_life(page):
    page.click('#nav .tab[data-view="life"]')
    page.wait_for_selector(".life-kitchen-stage")
    page.wait_for_timeout(400)


def open_area(page, area):
    page.click(f'.life-card[data-area="{area}"]')
    page.wait_for_selector(f'.life-area[data-area="{area}"]')
    page.wait_for_timeout(350)


def go_home(page):
    if page.locator(".life-home-inline").count():
        page.click(".life-home-inline")
    page.wait_for_selector(".life-kitchen-stage")
    page.wait_for_timeout(300)


def overflow(page):
    return page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")


def stage_area(page, area):
    """캡처 전에 활동을 처음 상태로 돌린 뒤 원터치 동작 몇 번으로 화면을 채운다."""
    try:
        if page.locator(".life-reset").count() and not page.locator(".life-reset").is_disabled():
            page.click(".life-reset")
            page.wait_for_timeout(300)
        if area == "fridge":
            page.click('.life-tray-item[data-word="사과"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="우유"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="당근"]')
        elif area == "sink":
            page.click('.life-tray-item[data-word="그릇"]')
            page.wait_for_timeout(250)
            page.click('.life-wash[data-word="접시"]')
            page.wait_for_timeout(250)
            page.click('.life-wash[data-word="접시"]')
        elif area == "board":
            page.click('.life-tray-item[data-word="사과"]')
            page.wait_for_timeout(250)
            page.click(".life-cuttingboard .life-piece")
            page.wait_for_timeout(250)
            page.click(".life-cuttingboard .life-piece")
            page.wait_for_timeout(250)
            page.click(".life-cuttingboard .life-piece")
            page.wait_for_timeout(250)
            page.click(".life-cuttingboard .life-piece")
        elif area == "stove":
            page.click('.life-tray-item[data-word="고기"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="당근"]')
            page.wait_for_timeout(250)
            page.click('.life-pan-item[data-word="고기"]')
        elif area == "microwave":
            page.click('.life-tray-item[data-word="밥"]')
            page.wait_for_timeout(300)
        elif area == "table":
            page.click('.life-tray-item[data-word="접시"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="밥"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="컵"]')
            page.wait_for_timeout(250)
            page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(300)
    except Exception as exc:  # noqa: BLE001
        print(f"  (캡처 준비 동작 건너뜀: {area} — {exc})")


def drag_to(page, from_selector, to_selector):
    src = page.locator(from_selector).first.bounding_box()
    dst = page.locator(to_selector).first.bounding_box()
    if not src or not dst:
        return False
    page.mouse.move(src["x"] + src["width"] / 2, src["y"] + src["height"] / 2)
    page.mouse.down()
    page.mouse.move(src["x"] + src["width"] / 2 + 12, src["y"] + src["height"] / 2 + 12, steps=4)
    page.mouse.move(dst["x"] + dst["width"] / 2, dst["y"] + dst["height"] / 2, steps=12)
    page.mouse.up()
    page.wait_for_timeout(450)
    return True


def main():
    live_url = os.environ.get("VOCAB_BASE_URL")
    httpd = None
    if live_url:
        base = live_url.rstrip("/") + "/"
        print(f"대상: 실서버 {base}")
        try:
            urllib.request.urlopen(base + "js/life.js", timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            print(f"실서버에 js/life.js 가 없습니다: {exc}")
            sys.exit(2)
    else:
        httpd = Server(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(ROOT)))
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{httpd.server_address[1]}/"
        print(f"대상: 로컬 {base}")

    SHOTS.mkdir(parents=True, exist_ok=True)
    console_errors = []
    bad_responses = []

    # ---------------------------------------------------------------
    # 배포본 캐시 버스터 · 기존 자료 유지
    # ---------------------------------------------------------------
    html = urllib.request.urlopen(base + "index.html", timeout=20).read().decode("utf-8")
    check("index.html 이 js/app.js?v=16 를 불러옴", "js/app.js?v=16" in html,
          html[html.find("app.js") - 40:html.find("app.js") + 30])
    check("style.css 도 ?v=16", "css/style.css?v=16" in html)
    js_sources = {}
    for name in ["app", "life", "scene", "learn", "db", "seed", "seed-assets", "admin", "backgrounds", "backup", "batch"]:
        js_sources[name] = urllib.request.urlopen(base + f"js/{name}.js", timeout=20).read().decode("utf-8")
    stale = [f"{n}.js" for n, src in js_sources.items() if any(f"?v={v}" in src for v in (12, 13, 14, 15))]
    check("모든 모듈 import 체인에 옛 캐시 버스터(?v=12~15) 없음", not stale, str(stale))
    check("js/life.js 가 배포본에 있음", len(js_sources["life"]) > 20000)
    check("생활 속 어휘 지시·안내 음성 38개 매핑 (문 열어요·문 닫아요 포함)", js_sources["learn"].count("'l_") >= 38,
          str(js_sources["learn"].count("'l_")))
    check("보통 음성 속도는 1.00x (0.95 아님)",
          "{ value: 1, label: '보통 1.00x' }" in js_sources["learn"]
          and "{ value: 1, label: '보통 1.00x' }" in js_sources["life"]
          and "0.95" not in js_sources["life"],
          "life/learn RATE_OPTIONS 확인 필요")
    for i in range(1, 39):
        url = base + f"assets/audio/l_{i:02d}.mp3"
        try:
            head = urllib.request.urlopen(url, timeout=20).read()
        except Exception as exc:  # noqa: BLE001
            check(f"음성 파일 l_{i:02d}.mp3", False, str(exc))
            continue
        check(f"음성 파일 l_{i:02d}.mp3 재생 가능", len(head) > 4000, f"{len(head)}B")
    check("도마 재료는 5종만 (사과·오이·당근·감자·양파)",
          "const BOARD_TRAY = ['사과', '오이', '당근', '감자', '양파'];" in js_sources["life"],
          "BOARD_TRAY 정의를 찾지 못함")
    check("공통 그림·시드 자료 유지 (SEED_VERSION·ART_VERSION = 8)",
          "export const SEED_VERSION = 8" in js_sources["seed"] and "export const ART_VERSION = 8" in js_sources["seed"])

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 980}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e} | {getattr(e, 'stack', '')}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))
        page.add_init_script(MEDIA_STUB)

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector(".learn-card")
        page.wait_for_timeout(900)

        # ---------------------------------------------------------------
        # 1. 진입 · 주방 메인
        # ---------------------------------------------------------------
        open_life(page)
        check("③ 탭에서 주방 메인이 열림 (Phase 4 안내 화면 아님)",
              page.locator(".life-kitchen-stage").count() == 1 and "Phase 4에서 열려요" not in page.inner_text("#view-life"))
        check("주방 배경 그림이 있음", page.get_attribute(".life-kitchen-bg", "src") not in (None, ""))
        check("6개 가전·가구 핫스팟", page.locator(".life-spot").count() == 6,
              f"n={page.locator('.life-spot').count()}")
        check("모바일용 6개 카드", page.locator(".life-card").count() == 6,
              f"n={page.locator('.life-card').count()}")
        names = page.evaluate("() => [...document.querySelectorAll('.life-spot')].map(b => b.dataset.area)")
        check("핫스팟 = 냉장고·싱크대·도마·가스레인지·전자레인지·식탁",
              set(names) == {"fridge", "sink", "board", "stove", "microwave", "table"}, str(names))

        # ---------------------------------------------------------------
        # 2. 모드 전환 — 자유 조작 / 지시 수행
        # ---------------------------------------------------------------
        check("처음은 자유 조작 모드", "active" in (page.get_attribute('.life-mode[data-mode="free"]', "class") or ""))
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(400)
        check("지시 수행 모드로 전환 — 지시 카드 표시", page.locator(".life-direct:not([hidden])").count() == 1)
        check("활동을 열기 전 안내 문구", "활동을 열면" in page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)
        check("자유 조작 모드로 복귀 — 지시 카드 숨김", page.locator(".life-direct[hidden]").count() == 1)

        # ---------------------------------------------------------------
        # 3. 냉장고 — 양문형 · 아래 조작 버튼 없이 톡·끌기
        # ---------------------------------------------------------------
        open_area(page, "fridge")
        check("냉장고 활동 — 위·가운데·아래칸 3개", page.locator(".life-shelf").count() == 3)
        check("냉장고에 넣을 음식 트레이 12개", page.locator(".life-tray-item").count() == 12,
              f"n={page.locator('.life-tray-item').count()}")
        check("아래 조작 버튼 박스가 없음 (.life-actions·대체 버튼 0개)",
              page.locator(".life-actions").count() == 0 and page.locator(".life-big-btn").count() == 0,
              f"actions={page.locator('.life-actions').count()} big={page.locator('.life-big-btn').count()}")
        check("양문형 — 문 2짝 + 손잡이 2개", page.locator(".life-fridge-door").count() == 2
              and page.locator(".life-fridge-handle").count() == 2)
        check("처음엔 문이 닫혀 있음", page.locator(".life-fridge.is-open").count() == 0)
        check("닫힌 문에 '톡' 안내가 있음", page.locator(".life-fridge-tap").count() == 1)
        check("음식 고르기가 냉장고 옆(PC)·바로 아래(폰)에 있음",
              page.locator(".life-fridge-pick").count() == 1)
        reset_logs(page)
        page.click(".life-fridge-door.is-right")
        page.wait_for_timeout(500)
        audio = page.evaluate("window.__audioLog") or []
        check("문짝을 톡 누르면 열림", page.locator(".life-fridge.is-open").count() == 1)
        check("여는 소리는 '문 열어요' (l_37.mp3 · 1.00x)",
              any("assets/audio/l_37.mp3" in (a.get("src") or "") for a in audio)
              and abs(audio[-1].get("rate", 0) - 1.0) < 0.01, str(audio[-2:]))
        check("열린 문짝에 '닫기' 표시가 보임",
              page.locator(".life-fridge.is-open .life-fridge-door-label").count() == 2)
        reset_logs(page)
        page.click(".life-fridge-door.is-left")
        page.wait_for_timeout(500)
        audio = page.evaluate("window.__audioLog") or []
        check("열린 문짝을 톡 누르면 닫힘", page.locator(".life-fridge.is-open").count() == 0)
        check("닫는 소리는 '문 닫아요' (l_38.mp3)",
              any("assets/audio/l_38.mp3" in (a.get("src") or "") for a in audio), str(audio[-2:]))
        page.click('.life-tray-item[data-word="사과"]')
        page.wait_for_timeout(500)
        check("문이 닫혀 있어도 음식을 톡 누르면 문이 열리고 위칸에 바로 들어감",
              page.locator(".life-fridge.is-open").count() == 1
              and page.locator('.life-shelf[data-slot="top"] .life-fridge-item[data-word="사과"]').count() == 1,
              toast_text(page)[-70:])
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(450)
        check("다음 음식은 다음 빈 칸(가운데)에 바로 들어감",
              page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="우유"]').count() == 1
              and page.locator('.life-shelf[data-slot="top"] .life-fridge-item').count() == 1,
              toast_text(page)[-70:])
        page.click('.life-tray-item[data-word="당근"]')
        page.wait_for_timeout(450)
        check("세 번째 음식은 아래칸에 들어감",
              page.locator('.life-shelf[data-slot="bot"] .life-fridge-item[data-word="당근"]').count() == 1,
              toast_text(page)[-70:])
        # 칸을 먼저 골라 두고 음식 톡
        page.click('.life-shelf[data-slot="mid"]')
        page.wait_for_timeout(350)
        check("칸을 톡 누르면 '넣을 칸'으로 골라짐 (강조 + 안내)",
              page.locator(".life-shelf.is-target").count() == 1
              and page.locator('.life-shelf[data-slot="mid"].is-target').count() == 1
              and "여기에 넣어요" in page.inner_text('.life-shelf[data-slot="mid"]'),
              page.inner_text('.life-shelf[data-slot="mid"]')[:60])
        check("고른 칸이 음식 고르기 제목에도 표시됨", "→ 가운데칸" in page.inner_text(".life-fridge-pick"),
              page.inner_text(".life-fridge-pick")[:80])
        page.click('.life-tray-item[data-word="주스"]')
        page.wait_for_timeout(500)
        check("고른 칸(가운데)에 음식이 들어감 — 첫 빈 칸이 아니라 고른 칸",
              page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="주스"]').count() == 1
              and page.locator('.life-shelf[data-slot="bot"] .life-fridge-item').count() == 1,
              toast_text(page)[-70:])
        check("음식이 들어가면 칸 강조가 풀림 (한 번만 쓰는 칸 고르기)",
              page.locator(".life-shelf.is-target").count() == 0
              and page.locator(".life-pick-clear").count() == 0)
        page.click('.life-shelf[data-slot="mid"]')
        page.wait_for_timeout(300)
        page.click(".life-pick-clear")
        page.wait_for_timeout(300)
        check("칸 고르기 취소 — 강조가 사라짐", page.locator(".life-shelf.is-target").count() == 0)
        # 끌기 — 트레이 → 칸
        drag_to(page, '.life-tray-item[data-word="빵"]', '.life-shelf[data-slot="bot"]')
        check("아래 음식을 칸으로 끌어다 놓으면 그 칸에 들어감",
              page.locator('.life-shelf[data-slot="bot"] .life-fridge-item[data-word="빵"]').count() == 1,
              toast_text(page)[-70:])
        # 끌기 — 냉장고 안 음식을 다른 칸으로
        drag_to(page, '.life-shelf[data-slot="top"] .life-fridge-item[data-word="사과"]', '.life-shelf[data-slot="mid"]')
        check("냉장고 안 음식을 끌어 다른 칸으로 옮기기",
              page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="사과"]').count() == 1,
              toast_text(page)[-70:])
        # 냉장고 안 음식 톡 → 꺼냄 (가운데칸 우유)
        page.click('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="우유"]')
        page.wait_for_timeout(450)
        check("냉장고 안 음식을 톡 누르면 바로 꺼내짐",
              page.locator(".life-bench-item").count() == 1
              and page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="우유"]').count() == 0,
              toast_text(page)[-70:])
        page.click(".life-bench-item")
        page.wait_for_timeout(450)
        check("꺼낸 음식을 톡 누르면 빈 칸으로 다시 들어감",
              page.locator(".life-bench-item").count() == 0
              and page.locator('.life-shelf[data-slot="top"] .life-fridge-item[data-word="우유"]').count() == 1)
        # 끌기 — 냉장고 안 음식을 꺼낸 음식 자리로
        drag_to(page, '.life-shelf[data-slot="bot"] .life-fridge-item[data-word="빵"]', ".life-bench")
        check("냉장고 안 음식을 꺼낸 음식 자리로 끌어내기",
              page.locator(".life-bench-item").count() == 1
              and page.locator('.life-shelf[data-slot="bot"] .life-fridge-item[data-word="빵"]').count() == 0,
              toast_text(page)[-70:])
        page.click(".life-undo")
        page.wait_for_timeout(400)
        check("실행 취소 — 되돌리기 동작", page.locator(".life-bench-item").count() == 0, toast_text(page)[-60:])
        page.click(".life-reset")
        page.wait_for_timeout(450)
        check("이 활동 초기화 — 빈 냉장고 · 문 닫힘",
              page.locator(".life-fridge-item").count() == 0 and page.locator(".life-fridge.is-open").count() == 0)
        page.click('.life-tray-item[data-word="빵"]')
        page.wait_for_timeout(450)
        check("초기화 뒤에도 음식 톡 → 문이 열리고 들어감", page.locator(".life-fridge.is-open").count() == 1)

        # 3-2. 지시 수행 — 냉장고 (빈 상태에서 시작 · 완료해도 [다음 지시]를 눌러야 넘어간다)
        page.click('.life-tray-item[data-word="사과"]')
        page.wait_for_timeout(300)
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(400)
        check("전환 전 자유 조작 상태 — 냉장고에 음식이 남아 있음",
              page.locator(".life-fridge-item").count() == 3, f"n={page.locator('.life-fridge-item').count()}")
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(800)
        check("지시 수행으로 바꾸면 활동이 빈 상태로 리셋됨 (남은 음식 0)",
              page.locator(".life-fridge-item").count() == 0 and page.locator(".life-bench-item").count() == 0,
              f"n={page.locator('.life-fridge-item').count()}")
        check("빈 상태라 지시가 이미 완료로 뜨지 않음", page.locator(".life-direct-praise-badge").count() == 0
              and page.locator(".life-direct-wait").count() == 0)
        check("지시 수행 — 첫 지시 표시", "냉장고 문을 열어" in page.inner_text(".life-direct-text"),
              page.inner_text(".life-direct-text"))
        audio = page.evaluate("window.__audioLog") or []
        check("지시 음성 — 자연 음성 mp3 재생 (l_01.mp3)",
              any("assets/audio/l_01.mp3" in (a.get("src") or "") for a in audio), str(audio[-2:]))
        page.click(".life-fridge-door.is-right")
        page.wait_for_timeout(600)
        check("문짝 톡으로 '문 열기' 지시가 해결됨", page.locator(".life-direct-praise-badge").count() == 1,
              page.inner_text(".life-direct"))
        check("지시를 해내도 자동으로 넘어가지 않음", "지시 1 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        praise = page.locator(".life-direct-praise-badge")
        nxt = page.locator(".life-direct-next")
        check("완료 표시 — 잘했어요 배지 + 다음 지시 버튼",
              praise.count() == 1 and "잘했어요" in praise.first.inner_text() and nxt.count() == 1)
        check("다음 지시 버튼이 크고 누르기 쉽다 (높이 44px 이상)",
              nxt.first.bounding_box()["height"] >= 44, str(nxt.first.bounding_box()))
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(250)
        page.screenshot(path=str(SHOTS / "pc_08_direct_done.png"))
        nxt.first.click()
        page.wait_for_timeout(600)
        check("[다음 지시] 버튼을 눌러야 지시 2로 넘어감", "지시 2 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        check("지시 2는 아직 완료가 아님 (빈 냉장고에서 시작)", page.locator(".life-direct-praise-badge").count() == 0)
        page.click('.life-shelf[data-slot="top"]')
        page.wait_for_timeout(300)
        page.click('.life-tray-item[data-word="사과"]')
        page.wait_for_timeout(500)
        check("칸을 고르고 사과 톡 → 지시 2 완료", page.locator(".life-direct-praise-badge").count() == 1,
              toast_text(page)[-60:])
        page.click(".life-direct-next")
        page.wait_for_timeout(400)
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(500)
        check("지시 3 — 우유가 가운데칸에 들어가 완료",
              page.locator('.life-shelf[data-slot="mid"] .life-fridge-item[data-word="우유"]').count() == 1
              and page.locator(".life-direct-praise-badge").count() == 1,
              toast_text(page)[-60:])
        page.click(".life-direct-next")
        page.wait_for_timeout(400)
        check("지시 4 — 문 닫기", "지시 4 / 4" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct-step"))
        page.click(".life-fridge-door.is-left")
        page.wait_for_timeout(700)
        page.click(".life-direct-next")
        page.wait_for_timeout(600)
        check("냉장고 지시 4개 완료", "지시를 모두 해냈어요" in page.inner_text(".life-direct"),
              page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 4. 싱크대 — 원터치 3단계
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "sink")
        check("싱크대 — 더러운 그릇 3개로 시작", page.locator(".life-wash.is-dirty").count() == 3,
              f"n={page.locator('.life-wash.is-dirty').count()}")
        check("진짜 싱크대 모양 — 수도꼭지 그림·개수대 볼·물빠짐 홈 건조대",
              page.locator(".life-faucet-svg").count() == 1 and page.locator(".life-basin").count() == 1
              and page.locator(".life-rack-slats").count() == 1 and page.locator(".life-basin-drain").count() == 1)
        check("재료 고르기 패널은 조작 버튼과 나란히(PC)·아래(iPad·폰)에 있음",
              page.locator(".life-actions").count() == 1 and page.locator(".life-side").count() == 1)
        page.click('.life-tray-item[data-word="그릇"]')
        page.wait_for_timeout(400)
        check("아래 그릇을 톡 누르면 개수대에 바로 들어감", page.locator(".life-wash").count() == 4,
              f"n={page.locator('.life-wash').count()}")
        page.click('.life-wash[data-word="접시"]')
        page.wait_for_timeout(400)
        check("그릇 톡 1단계 — 물·세제로 거품",
              page.locator('.life-wash[data-word="접시"][data-state="foam"]').count() == 1
              and page.locator(".life-water.is-on").count() == 1,
              toast_text(page)[-60:])
        page.click('.life-wash[data-word="접시"]')
        page.wait_for_timeout(400)
        check("그릇 톡 2단계 — 깨끗한 물로 헹굼",
              page.locator('.life-wash[data-word="접시"][data-state="foam"]').count() == 1
              and "헹구" in page.inner_text('.life-wash[data-word="접시"]'),
              page.inner_text('.life-wash[data-word="접시"]'))
        page.click('.life-wash[data-word="접시"]')
        page.wait_for_timeout(450)
        check("그릇 톡 3단계 — 깨끗해져 건조대로 자동 이동",
              page.locator('.life-rack-item[data-word="접시"]').count() == 1,
              toast_text(page)[-70:])
        page.click('.life-big-btn[data-act="water"]')
        page.wait_for_timeout(350)
        page.click('.life-big-btn[data-act="scrub"]')
        page.wait_for_timeout(400)
        check("선택 없이 [문지르기]를 눌러도 개수대 첫 그릇이 거품남",
              page.locator(".life-wash .life-badge.is-foam").count() >= 1, toast_text(page)[-70:])
        page.click('.life-big-btn[data-act="rinse"]')
        page.wait_for_timeout(400)
        check("[헹구기]도 첫 그릇에 바로 적용", "헹구" in page.inner_text(".life-basin") or page.locator(".life-wash .life-badge.is-foam").count() >= 1,
              page.inner_text(".life-basin")[-60:])
        page.click(".life-reset")
        page.wait_for_timeout(400)
        check("싱크대 초기화 — 다시 더러운 3개", page.locator(".life-wash.is-dirty").count() == 3)

        # ---------------------------------------------------------------
        # 5. 도마 — 재료 5종 · 원터치 자르기
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "board")
        tray_words = page.evaluate("() => [...document.querySelectorAll('.life-tray-item')].map(b => b.dataset.word)")
        check("도마 재료는 5종 (사과·오이·당근·감자·양파)", tray_words == ["사과", "오이", "당근", "감자", "양파"], str(tray_words))
        page.click('.life-tray-item[data-word="사과"]')
        page.wait_for_timeout(400)
        check("도마에 사과 통째 1조각", page.locator(".life-cuttingboard .life-piece").count() == 1,
              f"n={page.locator('.life-cuttingboard .life-piece').count()}")
        page.click(".life-cuttingboard .life-piece")
        page.wait_for_timeout(350)
        check("통째 조각을 톡 누르면 바로 두 조각", page.locator(".life-cuttingboard .life-piece").count() == 2)
        check("자른 면에 단면(속살·씨) 표시 — 반쪽 1면씩",
              page.locator('.life-cuttingboard .life-cut[data-cut="사과"]').count() == 2,
              str(page.locator('.life-cuttingboard .life-cut').count()))
        page.click(".life-cuttingboard .life-piece")
        page.wait_for_timeout(350)
        check("반 조각을 톡 누르면 바로 네 조각 (3조각 상태)", page.locator(".life-cuttingboard .life-piece").count() == 3,
              f"n={page.locator('.life-cuttingboard .life-piece').count()}")
        page.click(".life-cuttingboard .life-piece")
        page.wait_for_timeout(350)
        check("나머지 반도 톡 누르면 네 조각 완성", page.locator(".life-cuttingboard .life-piece").count() == 4)
        check("사분의 1 조각은 두 면에 단면 표시 (조각당 2면)",
              page.locator(".life-cuttingboard .life-cut").count() == 8,
              str(page.locator('.life-cuttingboard .life-cut').count()))
        page.click(".life-cuttingboard .life-piece")
        page.wait_for_timeout(350)
        check("다 잘린 조각을 톡 누르면 바로 접시에 담김",
              page.locator(".life-plate .life-piece").count() == 1
              and page.locator(".life-cuttingboard .life-piece").count() == 3,
              f"plate={page.locator('.life-plate .life-piece').count()}")
        page.click(".life-plate .life-piece")
        page.wait_for_timeout(350)
        check("접시 위 조각을 톡 누르면 도마로 되돌아옴",
              page.locator(".life-plate .life-piece").count() == 0
              and page.locator(".life-cuttingboard .life-piece").count() == 4,
              toast_text(page)[-60:])
        page.click(".life-big-btn[data-act='plate-all']")
        page.wait_for_timeout(400)
        check("남은 조각 모두 담기", page.locator(".life-plate .life-piece").count() == 4
              and page.locator(".life-cuttingboard .life-piece").count() == 0)
        check("접시에 담아도 단면 유지", page.locator(".life-plate .life-cut").count() == 8,
              str(page.locator('.life-plate .life-cut').count()))
        check("접시 조각 수 표시", "4조각" in page.inner_text(".life-plate-zone"))
        # 선택 없이 [칼로 자르기]
        page.click(".life-reset")
        page.wait_for_timeout(350)
        page.click('.life-tray-item[data-word="오이"]')
        page.wait_for_timeout(350)
        page.click('.life-big-btn[data-act="cut"]')
        page.wait_for_timeout(350)
        check("아무것도 고르지 않아도 [칼로 자르기]가 안 잘린 것부터 자름",
              page.locator(".life-cuttingboard .life-piece").count() == 2, toast_text(page)[-60:])
        # 칼 drag 자르기
        page.click(".life-reset")
        page.wait_for_timeout(350)
        page.click('.life-tray-item[data-word="감자"]')
        page.wait_for_timeout(400)
        knife = page.locator(".life-knife").bounding_box()
        board = page.locator(".life-cuttingboard").bounding_box()
        page.mouse.move(knife["x"] + knife["width"] / 2, knife["y"] + knife["height"] / 2)
        page.mouse.down()
        page.mouse.move(board["x"] + board["width"] / 2, board["y"] + board["height"] / 2, steps=14)
        page.mouse.up()
        page.wait_for_timeout(450)
        check("칼을 끌어 자르기 (drag)", page.locator(".life-cuttingboard .life-piece").count() == 2,
              f"n={page.locator('.life-cuttingboard .life-piece').count()}")

        # ---------------------------------------------------------------
        # 6. 가스레인지 — 원터치
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "stove")
        check("안전 배너 — 어른과 함께 조리", "어른과 함께 조리" in page.inner_text(".life-safety"))
        page.click('.life-tray-item[data-word="고기"]')
        page.wait_for_timeout(400)
        check("올라간 냄비가 없어도 음식을 톡 누르면 기본 냄비가 자동으로 놓임",
              page.locator('.life-pan[data-pan="냄비"]').count() == 1
              and page.locator('.life-pan-item[data-word="고기"]').count() == 1, toast_text(page)[-70:])
        page.click('.life-pan-item[data-word="고기"]')
        page.wait_for_timeout(500)
        check("냄비 안 음식을 톡 누르면 불이 자동으로 켜짐", page.locator(".life-flame.is-on").count() == 1,
              toast_text(page)[-60:])
        page.wait_for_timeout(1600)
        badge = page.inner_text('.life-pan-item[data-word="고기"] .life-pan-item-badge')
        check("시간이 지나면 익는 중/완성으로 변함", ("익는 중" in badge) or ("완성" in badge), badge)
        page.wait_for_timeout(1200)
        page.click('.life-pan-item[data-word="고기"]')
        page.wait_for_timeout(500)
        check("다 익은 음식을 톡 누르면 그릇에 바로 담김",
              page.locator(".life-dish-chip").count() == 1 and page.locator(".life-pan-item").count() == 0,
              toast_text(page)[-70:])
        # 도구·버튼 호환
        page.click('.life-tray-item[data-word="프라이팬"]')
        page.wait_for_timeout(350)
        check("프라이팬을 톡 누르면 화구에 바로 올라감", page.locator('.life-pan[data-pan="프라이팬"]').count() == 1)
        page.click('.life-tray-item[data-word="당근"]')
        page.wait_for_timeout(350)
        page.click('.life-big-btn[data-act="fire-on"]')
        page.wait_for_timeout(350)
        check("불 켜기 버튼 호환", page.locator(".life-flame.is-on").count() == 1)
        page.click('.life-big-btn[data-act="flip-all"]')
        page.wait_for_timeout(350)
        check("뒤집개로 뒤집기 — 뒷면 표시",
              page.locator('.life-pan-item[data-side="back"]').count() == 1
              and "뒷면" in page.inner_text('.life-pan-item[data-side="back"]'))
        page.click('.life-big-btn[data-act="stir"]')
        page.wait_for_timeout(350)
        check("국자로 젓기", "저었어요" in toast_text(page), toast_text(page)[-60:])
        page.click('.life-big-btn[data-act="fire-off"]')
        page.wait_for_timeout(350)
        check("불 끄기", page.locator(".life-flame.is-on").count() == 0)
        page.click('.life-big-btn[data-act="dish"]')
        page.wait_for_timeout(400)
        check("그릇에 담기 버튼 호환", page.locator(".life-dish-chip").count() == 1, f"n={page.locator('.life-dish-chip').count()}")
        page.click(".life-reset")
        page.wait_for_timeout(350)

        # ---------------------------------------------------------------
        # 7. 전자레인지 — 원터치
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "microwave")
        check("용기 안전 분류 — 사용 가능 2 / 불가 2",
              page.locator('.life-container-chip[data-safe="1"]').count() == 2
              and page.locator('.life-container-chip[data-safe="0"]').count() == 2)
        page.click('.life-tray-item[data-word="밥"]')
        page.wait_for_timeout(450)
        check("문이 닫혀 있어도 음식을 톡 누르면 문이 열리고 기본 접시에 담겨 들어감",
              page.locator(".life-micro-food").count() == 1
              and page.locator(".life-micro.is-open").count() == 1
              and page.locator('.life-micro-dish').get_attribute("data-container") == "접시",
              page.locator('.life-micro-dish').get_attribute("data-container") if page.locator('.life-micro-dish').count() else "no dish")
        page.click('.life-time[data-sec="30"]')
        page.wait_for_timeout(600)
        check("30초를 톡 누르면 문이 닫히고 바로 데우기 시작",
              page.locator(".life-micro.is-open").count() == 0
              and page.locator(".life-micro-turntable.is-spinning").count() == 1,
              f"open={page.locator('.life-micro.is-open').count()}")
        check("시간 설정 30초", "00:3" in page.inner_text("#view-life") or "00:2" in page.inner_text("#view-life"),
              page.inner_text(".life-micro-clock"))
        before = page.inner_text(".life-micro-clock")
        page.wait_for_timeout(900)
        after = page.inner_text(".life-micro-clock")
        check("남은 시간이 줄어듦", before != after, f"{before} → {after}")
        page.wait_for_timeout(3400)
        check("가열 완료 — 시간 00:00 · 따뜻하다",
              page.inner_text(".life-micro-clock") == "00:00" and "따뜻" in page.inner_text(".life-temp-badge"),
              page.inner_text(".life-temp-badge"))
        check("다 되면 문이 열려 음식을 톡 눌러 꺼낼 수 있음", page.locator(".life-micro.is-open").count() == 1)
        page.click(".life-micro-dish")
        page.wait_for_timeout(450)
        check("전자레인지 안 음식을 톡 누르면 바로 꺼내짐", page.locator(".life-micro-food").count() == 0,
              toast_text(page)[-60:])
        # 금속 거부
        page.click('.life-container-chip[data-container="금속"]')
        page.wait_for_timeout(250)
        check("금속 용기 고르면 경고", "넣을 수 없어요" in toast_text(page), toast_text(page)[-60:])
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(400)
        check("금속 용기는 넣기 거부 + 안전 안내",
              page.locator(".life-micro-food").count() == 0 and "넣을 수 없어요" in page.inner_text(".life-notice"))
        # 시작 버튼만 눌러도 (시간 없이) 문 닫고 시작
        page.click('.life-container-chip[data-container="그릇"]')
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(400)
        page.click('.life-big-btn[data-act="start"]')
        page.wait_for_timeout(500)
        check("[시작]만 눌러도 문이 닫히고 바로 데우기 시작 (시간이 없으면 30초)",
              page.locator(".life-micro.is-open").count() == 0
              and page.locator(".life-micro-turntable.is-spinning").count() == 1,
              toast_text(page)[-60:])
        page.wait_for_timeout(4200)
        check("연속 데우기 — 따뜻/뜨겁 표시", "따뜻" in page.inner_text(".life-temp-badge") or "뜨겁" in page.inner_text(".life-temp-badge"),
              page.inner_text(".life-temp-badge"))
        page.click(".life-reset")
        page.wait_for_timeout(350)
        # 지시 수행 — 이미 닫힌 문 지시는 '다시 해야' 완료 (남은 상태로 이미 완료되지 않음)
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(500)
        page.select_option(".life-direct-pick", "2")
        page.wait_for_timeout(500)
        check("지시 '문을 닫아 보세요' — 이미 닫혀 있으면 완료로 치지 않고 안내를 띄움",
              page.locator(".life-direct-praise-badge").count() == 0
              and page.locator(".life-direct-wait").count() == 1,
              page.inner_text(".life-direct"))
        page.click(".life-micro-door")
        page.wait_for_timeout(500)
        page.click(".life-micro-door")
        page.wait_for_timeout(600)
        check("문을 열었다 다시 닫으면 그때 완료 표시", page.locator(".life-direct-praise-badge").count() == 1,
              page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 8. 식탁 — 원터치
        # ---------------------------------------------------------------
        go_home(page)
        open_area(page, "table")
        check("식탁 — 인물 4명", page.locator(".life-person").count() == 4)
        check("인물 앞·왼쪽·오른쪽·가운데 자리 5곳", page.locator(".life-mat").count() == 5)
        page.click('.life-tray-item[data-word="접시"]')
        page.wait_for_timeout(350)
        check("자리를 찍지 않아도 접시가 빈 자리 첫 곳(엄마 앞)에 놓임",
              page.locator('.life-mat[data-slot="mom"] .life-dish[data-kind="접시"]').count() == 1,
              toast_text(page)[-60:])
        page.click('.life-tray-item[data-word="밥"]')
        page.wait_for_timeout(400)
        check("음식을 톡 누르면 그릇에 바로 담김 (밥 ×2)", "밥 ×2" in page.inner_text('.life-mat[data-slot="mom"]'),
              page.inner_text('.life-mat[data-slot="mom"]'))
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(350)
        check("담긴 음식을 톡 누르면 냠냠 먹기 (×1)",
              "밥 ×1" in page.inner_text('.life-mat[data-slot="mom"]') and "냠냠" in toast_text(page),
              page.inner_text('.life-mat[data-slot="mom"]'))
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(400)
        check("먹기 — 수량 0 (다 먹음) · 식탁 얼룩 생김",
              "비었어요" in page.inner_text('.life-mat[data-slot="mom"]') and page.locator(".life-stain").count() == 1,
              page.inner_text('.life-mat[data-slot="mom"]'))
        page.click('.life-food-chip[data-name="밥"]')
        page.wait_for_timeout(400)
        check("다 먹은 음식을 한 번 더 톡 누르면 빈 그릇을 치움", page.locator(".life-cleared-item").count() == 1,
              toast_text(page)[-60:])
        page.click('.life-mat[data-slot="boy"]')
        page.wait_for_timeout(300)
        check("자리를 먼저 누르면 그 자리에 놓을 수 있음", page.locator(".life-mat.is-focus").count() == 1,
              toast_text(page)[-60:])
        page.click('.life-tray-item[data-word="컵"]')
        page.wait_for_timeout(350)
        check("골라 둔 자리(남자아이)에 컵이 놓임",
              page.locator('.life-mat[data-slot="boy"] .life-dish[data-kind="컵"]').count() == 1,
              toast_text(page)[-60:])
        page.click('.life-tray-item[data-word="우유"]')
        page.wait_for_timeout(400)
        check("남자아이 컵에 우유가 담김", "우유 ×2" in page.inner_text('.life-mat[data-slot="boy"]'),
              page.inner_text('.life-mat[data-slot="boy"]'))
        # 버튼 호환 — 나누기·닦기·새 식사
        page.click('.life-food-chip[data-name="우유"]')
        page.wait_for_timeout(300)
        page.click('.life-tray-item[data-word="접시"]')
        page.wait_for_timeout(300)
        page.click('.life-tray-item[data-word="국"]')
        page.wait_for_timeout(300)
        page.click('.life-food-chip[data-name="우유"]')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="share"]')
        page.wait_for_timeout(400)
        check("음식 나누기 버튼 호환", page.locator(".life-food-chip").count() >= 2, toast_text(page)[-60:])
        page.click('.life-big-btn[data-act="cloth"]')
        page.wait_for_timeout(250)
        page.click('.life-big-btn[data-act="wipe"]')
        page.wait_for_timeout(400)
        check("행주로 식탁 닦기 — 얼룩 제거", page.locator(".life-stain").count() == 0)
        page.click('.life-big-btn[data-act="new"]')
        page.wait_for_timeout(400)
        check("새 식사 시작 — 식탁 비움", page.locator(".life-dish").count() == 0 and page.locator(".life-cleared-item").count() == 0)

        # 지시 수행 — 식탁 (자리 먼저 누르기 + 톡)
        page.click('.life-mode[data-mode="direct"]')
        page.wait_for_timeout(400)
        page.click('.life-tray-item[data-word="접시"]')
        page.wait_for_timeout(600)
        check("식탁 지시 — 접시 놓으면 완료 표시", page.locator(".life-direct-praise-badge").count() == 1,
              page.inner_text(".life-direct"))
        page.click(".life-direct-next")
        page.wait_for_timeout(600)
        check("식탁 지시 — [다음 지시]로 지시 2", "지시 2" in page.inner_text(".life-direct-step"),
              page.inner_text(".life-direct"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 9. 기기별 레이아웃 · 캡처
        # ---------------------------------------------------------------
        page.add_style_tag(content="#toast{display:none!important}")
        sizes = {"pc": (1280, 980), "ipad": (768, 1024), "phone": (390, 844)}
        for label, (w, h) in sizes.items():
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(500)
            go_home(page)
            page.wait_for_timeout(500)
            check(f"{label} 주방 메인 가로 넘침 없음", overflow(page) <= 1, str(overflow(page)))
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOTS / f"{label}_01_kitchen.png"))
            for idx, area in enumerate(["fridge", "sink", "board", "stove", "microwave", "table"], start=2):
                open_area(page, area)
                stage_area(page, area)
                page.wait_for_timeout(450)
                check(f"{label} {area} 가로 넘침 없음", overflow(page) <= 1, str(overflow(page)))
                layout = page.evaluate("""() => {
                  const act = document.querySelector('.life-actions');
                  const side = document.querySelector('.life-side').getBoundingClientRect();
                  const pick = document.querySelector('.life-fridge-pick');
                  const chips = document.querySelector('.life-chips-row');
                  const btns = [...document.querySelectorAll('.life-big-btn')].map(b => Math.round(b.getBoundingClientRect().x));
                  return {
                    hasActions: Boolean(act),
                    actionsBeforeSide: act ? act.getBoundingClientRect().top < side.top : true,
                    pickBeforeChips: pick && chips ? pick.getBoundingClientRect().top < chips.getBoundingClientRect().top : true,
                    cols: new Set(btns).size, n: btns.length,
                  };
                }""")
                if area == "fridge":
                    check(f"{label} fridge 는 아래 조작 버튼 없이 톡·끌기",
                          not layout["hasActions"] and layout["n"] == 0, str(layout))
                    if label in ("phone", "ipad"):
                        check(f"{label} fridge 음식 고르기가 냉장고·상태보다 먼저", layout["pickBeforeChips"], str(layout))
                elif label in ("phone", "ipad"):
                    check(f"{label} {area} 조작 버튼이 재료 고르기보다 위", layout["actionsBeforeSide"], str(layout))
                check(f"{label} {area} 상태는 1~2줄 요약 칩",
                      page.locator(".life-chips-row").count() == 1 and page.locator(".life-status").count() == 0)
                if label == "phone" and area != "fridge":
                    check(f"phone {area} 조작 버튼 2~3열 컴팩트 배치", layout["cols"] in (2, 3), str(layout))
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(250)
                page.screenshot(path=str(SHOTS / f"{label}_{idx:02d}_{area}.png"))
                go_home(page)
                page.wait_for_timeout(300)
        # 지시 수행 모드 화면 (PC)
        page.set_viewport_size({"width": 1280, "height": 980})
        page.wait_for_timeout(400)
        go_home(page)
        page.click('.life-mode[data-mode="direct"]')
        open_area(page, "fridge")
        page.click(".life-reset")
        page.wait_for_timeout(700)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / "pc_08_direct_fridge.png"))
        page.click('.life-mode[data-mode="free"]')
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 10. 원터치 단순화 화면 — simple_*.png (PC 1280×900 / 폰 390×844)
        # ---------------------------------------------------------------
        for label, (w, h) in {"pc": (1280, 900), "phone": (390, 844)}.items():
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(500)
            go_home(page)
            page.wait_for_timeout(400)
            for area in ["board", "sink", "microwave", "table"]:
                open_area(page, area)
                stage_area(page, area)
                page.wait_for_timeout(500)
                page.evaluate("window.scrollTo(0, 0)")
                page.wait_for_timeout(250)
                page.screenshot(path=str(SHOTS / f"simple_{label}_{area}.png"))
                check(f"simple_{label}_{area}.png 캡처", (SHOTS / f"simple_{label}_{area}.png").exists())
                go_home(page)
                page.wait_for_timeout(300)

        check("콘솔·페이지 오류 0건", not console_errors, str(console_errors[:4]))
        check("네트워크 오류 0건", not bad_responses, str(bad_responses[:4]))
        browser.close()

    if httpd:
        httpd.shutdown()

    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} PASS")
    if passed != len(results):
        print("실패 목록:")
        for name, ok, detail in results:
            if not ok:
                print(f" - {name} {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
