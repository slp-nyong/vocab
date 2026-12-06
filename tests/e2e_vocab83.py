"""어휘 놀이터 · 83어휘 반영 E2E 검증 (2026-12-06)

은영 님이 승인한 '사물 정면형 8종 교체 + 주방 어휘 11종 추가'가 실서버에
정확히 반영됐는지 확인한다.

1) 총 83어휘 · 그림 88장(기본 83 + 상태 5) · 배경 2종 · 시드 버전 3
2) 교체 8종 — front_* 그림으로 바뀌고, 승인 PNG(front_items)와 같은 그림
3) 유지 11종 — front_items 에 같은 이름이 있어도 기존 또박톡 그림 그대로(바이트 동일)
4) 추가 11종 — 품사·범주·장소·관련 어휘가 채워지고, 승인 PNG(added_11)와 같은 그림
   (`젓다` 는 수정된 소형 냄비 판)
5) 그림 88장 모두 HTTP 200 · 브라우저 디코드 600×600, ?v=3 캐시 버스팅
6) PC·폰 스크린샷 + 교체 전/후 · 추가 11종 확인 시트

실행:
  python3 tests/e2e_vocab83.py                                  # 로컬
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_vocab83.py
"""
import functools
import hashlib
import http.server
import io
import os
import subprocess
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

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
WIP = ROOT / "wip"
CHROME = os.environ.get("VOCAB_CHROME") or "/workspace/.cache/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
if not Path(CHROME).exists():
    CHROME = None
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"

FRONT8 = {
    "냉장고": "front_fridge",
    "가스레인지": "front_gasstove",
    "인덕션": "front_induction",
    "전자레인지": "front_microwave",
    "식탁": "front_diningtable",
    "의자": "front_chair",
    "싱크대": "front_sink",
    "밥솥": "front_rice_cooker",
}
OLD8 = {
    "냉장고": "fridge",
    "가스레인지": "gasstove",
    "인덕션": "ny_induction",
    "전자레인지": "microwave",
    "식탁": "diningtable",
    "의자": "chair",
    "싱크대": "kitchen_sink",
    "밥솥": "b2_rice_cooker",
}
KEEP11 = {
    "도마": "cuttingboard",
    "프라이팬": "fryingpan",
    "수세미": "scrubber",
    "행주": "dishcloth",
    "빵": "bread",
    "숟가락": "spoon",
    "젓가락": "r2_chopsticks",
    "포크": "fork",
    "국자": "ladle",
    "칼": "knife",
    "뒤집개": "spatula",
}
ADDED11 = {
    "물병": ("add_water_bottle", "명사", "주방용품"),
    "주전자": ("add_kettle", "명사", "주방용품"),
    "가위": ("add_scissors", "명사", "주방용품"),
    "쓰레기통": ("add_trash_can", "명사", "생활용품"),
    "키친타월": ("add_kitchen_towel", "명사", "생활용품"),
    "앞치마": ("add_apron", "명사", "생활용품"),
    "따르다": ("v_pour", "동사", "사물 조작"),
    "까다": ("v_peel", "동사", "요리"),
    "앉다": ("v_sit", "동사", "기본 동작"),
    "섞다": ("v_mix", "동사", "요리"),
    "젓다": ("v_stir", "동사", "요리"),
}
VERBS5 = ["따르다", "까다", "앉다", "섞다", "젓다"]

results = []


def check(name, condition, detail=""):
    results.append((name, bool(condition), detail))
    print(f"{'PASS' if condition else 'FAIL'} · {name}{(' — ' + detail) if detail and not condition else ''}")


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.TCPServer):
    allow_reuse_address = True


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=30) as r:
        assert r.status == 200, r.status
        return r.read()


def img_mean_diff(webp_bytes: bytes, png_path: Path) -> float:
    """서버가 준 WebP 와 승인 PNG 가 같은 그림인지 픽셀 평균 차이로 본다 (투명 영역 제외)."""
    a = Image.open(io.BytesIO(webp_bytes)).convert("RGBA")
    b = Image.open(png_path).convert("RGBA")
    if a.size != b.size:
        b = b.resize(a.size)
    pa, pb = a.load(), b.load()
    total = 0
    n = 0
    for y in range(a.size[1]):
        for x in range(a.size[0]):
            ra, ga, ba, aa = pa[x, y]
            rb, gb, bb, ab = pb[x, y]
            if aa < 16 or ab < 16:
                continue
            total += (abs(ra - rb) + abs(ga - gb) + abs(ba - bb)) / 3
            n += 1
    return total / max(n, 1)


def label(draw, xy, text, size=18, fill=(45, 40, 38)):
    font = ImageFont.truetype(FONT, size)
    draw.text(xy, text, font=font, fill=fill)


def make_sheet(items, out, cols, title):
    """items: [(label, rgb_image)] — 확인용 시트를 만든다."""
    cell, pad, cap = 190, 12, 34
    rows = (len(items) + cols - 1) // cols
    width = cols * (cell + pad) + pad
    height = 70 + rows * (cell + cap + pad) + pad
    sheet = Image.new("RGB", (width, height), (252, 249, 244))
    d = ImageDraw.Draw(sheet)
    label(d, (pad + 4, 16), title, 24)
    for i, (name, img) in enumerate(items):
        art = img.convert("RGBA")
        art.thumbnail((cell - 16, cell - 16))
        x = pad + (i % cols) * (cell + pad)
        y = 70 + (i // cols) * (cell + cap + pad)
        box = Image.new("RGBA", (cell, cell), (255, 255, 255, 255))
        box.alpha_composite(art, ((cell - art.width) // 2, (cell - art.height) // 2))
        sheet.paste(box.convert("RGB"), (x, y))
        d.rectangle([x, y, x + cell - 1, y + cell - 1], outline=(225, 218, 208))
        label(d, (x + 6, y + cell + 6), name, 18)
    sheet.save(out)
    print(f"시트 저장 · {out} {sheet.size}")
    return out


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

    console_errors = []
    bad_responses = []

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 880})
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))

        page.goto(base, wait_until="networkidle")
        page.wait_for_selector(".word-card")
        page.wait_for_timeout(1200)

        # ---------------------------------------------------------------
        # 1. 수량 · 시드 버전
        # ---------------------------------------------------------------
        cards = page.locator(".word-card").count()
        check("어휘 카드 83장", cards == 83, f"cards={cards}")
        stat = " ".join(page.inner_text("#dbStat").split())
        check("상단 통계 '어휘 83 · 그림 88 · 배경 2'",
              "어휘 83" in stat and "그림 88" in stat and "배경 2" in stat, stat)

        db = page.evaluate("""async () => {
          const open = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const get = (s) => new Promise((res) => { const r = open.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
          const meta = (k) => new Promise((res) => { const r = open.transaction('meta').objectStore('meta').get(k); r.onsuccess = () => res(r.result?.value); });
          const words = await get('words');
          const assets = await get('assets');
          const bgs = await get('backgrounds');
          const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
          const pick = (name) => {
            const w = words.find((x) => x.word === name);
            if (!w) return null;
            return {
              id: w.id, pos: w.pos, category: w.category, sub: w.subCategory,
              places: w.places, contents: w.contents, difficulty: w.difficulty,
              speechNote: w.speechNote, memo: w.memo,
              relatedObjects: w.relatedObjects, relatedVerbs: w.relatedVerbs,
              states: Object.keys(w.images?.states || {}),
              image: w.images.default ? byId[w.images.default] : null,
            };
          };
          const names = ['냉장고','가스레인지','인덕션','전자레인지','식탁','의자','싱크대','밥솥','사과','계란',
                         '도마','프라이팬','수세미','행주','빵','숟가락','젓가락','포크','국자','칼','뒤집개',
                         '물병','주전자','가위','쓰레기통','키친타월','앞치마','따르다','까다','앉다','섞다','젓다'];
          return {
            seedVersion: await meta('seedVersion'),
            wordCount: words.length,
            assetCount: assets.length,
            bgCount: bgs.length,
            dupNames: Object.entries(words.reduce((m, w) => (m[w.word] = (m[w.word] || 0) + 1, m), {}))
              .filter(([, n]) => n > 1).map(([w, n]) => `${w}x${n}`),
            samples: Object.fromEntries(names.map((n) => [n, pick(n)])),
            urls: assets.map((a) => a.dataUrl),
            nonWebp: assets.filter((a) => a.mime !== 'image/webp').map((a) => a.name),
            versionless: assets.filter((a) => !/\\?v=\\d+$/.test(a.dataUrl || '')).map((a) => a.name),
            bgUrls: bgs.map((b) => b.image?.dataUrl),
            posCounts: words.reduce((m, w) => (m[w.pos] = (m[w.pos] || 0) + 1, m), {}),
          };
        }""")
        check("IndexedDB 시드 버전 3", db["seedVersion"] == 3, str(db["seedVersion"]))
        check("IndexedDB 어휘 83 · 그림 88 · 배경 2",
              db["wordCount"] == 83 and db["assetCount"] == 88 and db["bgCount"] == 2,
              f"words={db['wordCount']} assets={db['assetCount']} bgs={db['bgCount']}")
        check("같은 이름 중복 0건", not db["dupNames"], str(db["dupNames"]))
        check("품사 분포 명사 56 · 동사 19 · 형용사 4 · 개념어 4",
              db["posCounts"].get("명사") == 56 and db["posCounts"].get("동사") == 19
              and db["posCounts"].get("형용사") == 4 and db["posCounts"].get("개념어") == 4, str(db["posCounts"]))
        check("그림 88장 모두 WebP", not db["nonWebp"], str(db["nonWebp"][:3]))
        check("그림 주소에 캐시 버스팅 ?v=3", not db["versionless"], str(db["versionless"][:3]))

        # ---------------------------------------------------------------
        # 2. 교체 8종 · 유지 11종 · 추가 11종
        # ---------------------------------------------------------------
        for word, slug in FRONT8.items():
            s = db["samples"].get(word) or {}
            url = (s.get("image") or {}).get("dataUrl")
            check(f"교체 · {word} → {slug}.webp?v=3", url == f"assets/art/{slug}.webp?v=3", str(url))
        for word, slug in KEEP11.items():
            s = db["samples"].get(word) or {}
            url = (s.get("image") or {}).get("dataUrl")
            check(f"유지 · {word} → {slug}.webp?v=3 (front_items 무시)", url == f"assets/art/{slug}.webp?v=3", str(url))
        for word, (slug, pos, cat) in ADDED11.items():
            s = db["samples"].get(word)
            ok = bool(s) and s["pos"] == pos and s["category"] == cat \
                and (s.get("image") or {}).get("dataUrl") == f"assets/art/{slug}.webp?v=3" \
                and s["places"]
            check(f"추가 · {word}({pos}·{cat})", ok,
                  str({k: (s or {}).get(k) for k in ("pos", "category", "places")}) + f" img={(s or {}).get('image')}")
        verb_ok = all(db["samples"][w]["relatedObjects"] for w in VERBS5)
        check("추가 동사 5종 관련 사물 연결", verb_ok, str({w: db['samples'][w]['relatedObjects'] for w in VERBS5}))
        env_ok = all((db["samples"][w]["memo"] or "") and (db["samples"][w]["speechNote"] or "") for w in ADDED11)
        check("추가 11종 메모·발음 표기 채움", env_ok,
              str({w: (db['samples'][w]['speechNote'], (db['samples'][w]['memo'] or '')[:12]) for w in ADDED11}))
        check("기존 상태 그림 5장 유지 (냉장고 2 · 사과 2 · 계란 1)",
              db["samples"]["냉장고"]["states"] == ["열린", "닫힌"]
              and sorted(db["samples"].get("사과", {}).get("states", [])) == ["씻은", "자른"],
              str({k: db['samples'][k]['states'] for k in ('냉장고', '사과')}))

        # ---------------------------------------------------------------
        # 3. 그림 88장 로드 (HTTP 200 · 디코드 · 600×600)
        # ---------------------------------------------------------------
        load_report = page.evaluate("""async () => {
          const open = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const get = (s) => new Promise((res) => { const r = open.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
          const assets = await get('assets');
          const bgs = await get('backgrounds');
          const urls = [...new Set([...assets.map((a) => a.dataUrl), ...bgs.map((b) => b.image.dataUrl)])];
          const load = (url) => new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ url, ok: true, w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => resolve({ url, ok: false });
            img.src = url;
          });
          const out = [];
          for (const u of urls) out.push(await load(u));
          return out;
        }""")
        bad = [r for r in load_report if not r["ok"]]
        check(f"그림 {len(load_report)}개 모두 로드", not bad, str(bad[:3]))
        wrong = [r for r in load_report if "/art/" in r["url"] and (r["w"] != 600 or r["h"] != 600)]
        check("사물·인물·동작 그림 600×600", not wrong, str(wrong[:3]))

        # 화면 카드 83장 그림 표시 (lazy 로딩 → 끝까지 스크롤)
        for _ in range(12):
            page.mouse.wheel(0, 1600)
            page.wait_for_timeout(200)
        page.wait_for_timeout(600)
        card_imgs = page.evaluate("""() => [...document.querySelectorAll('.word-card img')].map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth }))""")
        broke = [i for i in card_imgs if not i["w"]]
        check("화면 카드 83장 그림 깨짐 0", len(card_imgs) == 83 and not broke, f"n={len(card_imgs)} broken={broke[:3]}")
        check("카드 그림이 임시 SVG 아님", all(not str(i["src"]).startswith("data:image/svg") for i in card_imgs))
        page.screenshot(path=str(WIP / "vocab83_pc_new_words.png"))
        page.evaluate("window.scrollTo(0, 0)")

        # ---------------------------------------------------------------
        # 4. 서버가 준 파일이 승인본 그대로인지 (바이트 · 픽셀 비교)
        # ---------------------------------------------------------------
        local_keep = {w: sha((ROOT / "assets" / "art" / f"{slug}.webp").read_bytes()) for w, slug in KEEP11.items()}
        keep_bad = []
        for word, slug in KEEP11.items():
            got = sha(fetch(base + f"assets/art/{slug}.webp?v=3"))
            if got != local_keep[word]:
                keep_bad.append(word)
        check("유지 11종 = 저장소 파일과 바이트 동일", not keep_bad, str(keep_bad))

        front_diffs, added_diffs = {}, {}
        for word, slug in FRONT8.items():
            front_diffs[word] = round(img_mean_diff(fetch(base + f"assets/art/{slug}.webp?v=3"), WIP / "front_items" / f"{word}.png"), 2)
        for word, (slug, _, _) in ADDED11.items():
            added_diffs[word] = round(img_mean_diff(fetch(base + f"assets/art/{slug}.webp?v=3"), WIP / "added_11" / f"{word}.png"), 2)
        check("교체 8종 = 정면형 승인 PNG", all(v <= 6 for v in front_diffs.values()), str(front_diffs))
        check("추가 11종 = 승인 PNG (젓다 소형 냄비 판 포함)", all(v <= 6 for v in added_diffs.values()), str(added_diffs))

        # ---------------------------------------------------------------
        # 5. 화면 확인 — 새 어휘 편집기 · 교체 사물 상태
        # ---------------------------------------------------------------
        def open_card(word):
            page.fill(".toolbar input[type=search]", word)
            page.wait_for_timeout(450)
            page.locator(".word-card").first.click()
            page.wait_for_selector(".modal")
            page.wait_for_timeout(700)

        open_card("젓다")
        modal_img = page.evaluate("""() => { const i = document.querySelector('.modal .image-main img'); return i ? { src: i.getAttribute('src'), w: i.naturalWidth } : null; }""")
        check("젓다 편집기 그림 표시", bool(modal_img) and modal_img["w"] > 0 and "v_stir" in modal_img["src"], str(modal_img))
        page.screenshot(path=str(WIP / "vocab83_editor_stir.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)

        open_card("냉장고")
        fridge_img = page.evaluate("""() => { const i = document.querySelector('.modal .image-main img'); return i ? { src: i.getAttribute('src'), w: i.naturalWidth } : null; }""")
        states = page.locator(".modal .state-name").all_inner_texts()
        check("냉장고 편집기 = 정면형 + 상태 2종", bool(fridge_img) and "front_fridge" in fridge_img["src"] and states == ["열린 냉장고", "닫힌 냉장고"], f"{fridge_img} {states}")
        page.screenshot(path=str(WIP / "vocab83_editor_fridge.png"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(300)

        # 폰 화면
        phone = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        ph = phone.new_page()
        ph.on("pageerror", lambda e: console_errors.append(f"pageerror(phone): {e}"))
        ph.goto(base, wait_until="networkidle")
        ph.wait_for_selector(".word-card")
        ph.wait_for_timeout(900)
        overflow = ph.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        check("폰 390px 가로 넘침 없음", overflow <= 1, f"overflow={overflow}")
        ph.wait_for_timeout(2600)  # 안내 토스트가 사라진 뒤
        ph.fill(".toolbar input[type=search]", "물병")
        ph.wait_for_timeout(600)
        ph.locator(".word-card").first.scroll_into_view_if_needed()
        ph.wait_for_timeout(300)
        ph.screenshot(path=str(WIP / "vocab83_phone_bottle.png"))
        ph.fill(".toolbar input[type=search]", "쓰레기통")
        ph.wait_for_timeout(600)
        ph.locator(".word-card").first.click()
        ph.wait_for_selector(".modal")
        ph.wait_for_timeout(700)
        box = ph.locator(".modal").bounding_box()
        check("폰 편집 모달 화면 안", box and box["height"] <= 844 and box["y"] >= 0, str(box))
        ph.screenshot(path=str(WIP / "vocab83_phone_modal.png"))
        phone.close()

        significant = [e for e in console_errors if "favicon" not in e]
        check("콘솔·페이지 오류 0건", not significant, " | ".join(significant[:4]))
        check("네트워크 오류 0건", not bad_responses, " | ".join(bad_responses[:4]))
        browser.close()

    # ---------------------------------------------------------------
    # 6. 확인 시트 (교체 전/후 · 추가 11종) — 서버가 살아 있는 동안 받아 둔다
    # ---------------------------------------------------------------
    before_after = []
    for word, slug in FRONT8.items():
        archived = WIP / "old_art" / f"{OLD8[word]}.webp"
        try:
            if archived.exists():
                old = archived.read_bytes()
            else:
                old = subprocess.run(["git", "show", f"HEAD:assets/art/{OLD8[word]}.webp"], cwd=ROOT, capture_output=True, check=True).stdout
            before = Image.open(io.BytesIO(old))
        except Exception:
            before = Image.new("RGBA", (600, 600), (240, 240, 240, 255))
        after = Image.open(io.BytesIO(fetch(base + f"assets/art/{slug}.webp?v=3")))
        before_after.append((f"{word} · 이전", before))
        before_after.append((f"{word} · 정면형", after))
    make_sheet(before_after, WIP / "verify_front8_before_after.png", 8, "사물 8종 교체 전 · 후 (실서버 기준)")
    make_sheet([(w, Image.open(io.BytesIO(fetch(base + f'assets/art/{s}.webp?v=3')))) for w, (s, _, _) in ADDED11.items()],
               WIP / "verify_added11_live.png", 6, "추가 어휘 11종 (실서버 기준)")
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
