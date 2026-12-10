"""어휘 놀이터 · 그림 에셋 반영 E2E 검증 (2026-12-06)

1) 초기 시드 83어휘 · 그림 88장(기본 83 + 상태 5) · 배경 2종이 실제 WebP로 로드되는지
2) 임시 SVG(data:image/svg) 잔존 0건, 그림 요청 HTTP 200 · 브라우저 디코드 성공
3) 가족 7종 · 새 사물/개념 10종 · 상태 4종 표기(열린 냉장고/닫힌 냉장고/씻은 사과/자른 사과)
4) 주방 기본/빈 배경 2종 — 빈 배경은 은영 님이 고른 v5 파일과 바이트 동일
5) 파일명 자동 매칭: 열린_냉장고.png / 냉장고_열린.png / 씻은_사과.png 모두 인식
6) 기기에 옛 시드(seedVersion 1, SVG)가 있어도 새 시드로 자동 갱신
7) PC·패드·폰 스크린샷, 가로 넘침 0, 콘솔·네트워크 오류 0

실행:
  python3 tests/e2e_seed_assets.py                         # 로컬
  VOCAB_BASE_URL=https://slp-nyong.github.io/vocab/ python3 tests/e2e_seed_assets.py
"""
import functools
import hashlib
import http.server
import json
import os
import re
import shutil
import socketserver
import sys
import threading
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
ART_V = re.search(r"export const ART_VERSION = (\d+);", (ROOT / "js" / "seed.js").read_text()).group(1)
SEED_V = int(re.search(r"export const SEED_VERSION = (\d+);", (ROOT / "js" / "seed.js").read_text()).group(1))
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


def make_test_files():
    """파일명 매칭 검사용 — 승인본 그림을 이름만 바꿔 복사한다."""
    dst = WIP / "test_assets"
    dst.mkdir(parents=True, exist_ok=True)
    src = WIP / "ttobak_new"
    out = []
    for name in ["열린_냉장고.png", "씻은_사과.png"]:
        shutil.copyfile(src / name, dst / name)
        out.append(str(dst / name))
    shutil.copyfile(src / "열린_냉장고.png", dst / "냉장고_열린.png")
    out.append(str(dst / "냉장고_열린.png"))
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

    pngs = make_test_files()
    console_errors = []
    bad_responses = []

    empty_hash = hashlib.sha256((ROOT / "assets/bg/kitchen_empty.webp").read_bytes()).hexdigest()
    default_hash = hashlib.sha256((ROOT / "assets/bg/kitchen_default.webp").read_bytes()).hexdigest()

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"]) if CHROME else p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True)
        page = ctx.new_page()
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)

        def on_response(r):
            if r.status >= 400:
                bad_responses.append(f"{r.status} {r.url}")

        page.on("response", on_response)
        page.on("requestfailed", lambda r: bad_responses.append(f"failed {r.url} {r.failure}"))

        page.goto(base, wait_until="networkidle")
        page.click('#nav .tab[data-view="admin"]')  # Phase 2부터 기본 탭은 ① 어휘 배움터
        page.wait_for_selector(".word-card")
        page.wait_for_timeout(1200)

        # ---------------------------------------------------------------
        # 1. 시드 · 그림 수
        # ---------------------------------------------------------------
        check("초기 시드 어휘 83개", page.locator(".word-card").count() == 83,
              f"cards={page.locator('.word-card').count()}")
        stat = " ".join(page.inner_text("#dbStat").split())
        check("상단 통계 '그림 88 · 배경 2'", "그림 88" in stat and "배경 2" in stat, stat)

        db_state = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const get = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
          const meta = (k) => new Promise((res) => { const r = db.transaction('meta').objectStore('meta').get(k); r.onsuccess = () => res(r.result?.value); });
          const words = await get('words');
          const assets = await get('assets');
          const backgrounds = await get('backgrounds');
          const byId = Object.fromEntries(assets.map((a) => [a.id, a]));
          const pick = (name) => {
            const w = words.find((x) => x.word === name);
            return {
              default: w && w.images.default ? byId[w.images.default] : null,
              states: w ? Object.fromEntries(Object.entries(w.images.states || {}).map(([k, id]) => [k, byId[id]])) : {},
            };
          };
          return {
            seedVersion: await meta('seedVersion'),
            words: words.length,
            assets: assets.length,
            backgrounds: backgrounds.map((b) => ({ name: b.name, type: b.type, src: b.image?.dataUrl, mime: b.image?.mime, w: b.image?.width })),
            svgCount: assets.filter((a) => /^data:image\\/svg/.test(a.dataUrl || '')).length,
            nonWebp: assets.filter((a) => a.mime !== 'image/webp').map((a) => a.name),
            nonAssetPath: assets.filter((a) => !String(a.dataUrl).startsWith('assets/art/')).map((a) => a.dataUrl),
            sample: { family: Object.fromEntries(['할머니','할아버지','아빠','엄마','남자아이','여자아이','아기'].map((n) => [n, pick(n)])),
                      newItems: Object.fromEntries(['인덕션','주방세제','넣다','꺼내다','놓다','깨끗하다','위','아래','안','밖'].map((n) => [n, pick(n).default?.dataUrl])),
                      fridge: pick('냉장고').states, apple: pick('사과').states, egg: pick('계란').states },
          };
        }""")
        check(f"시드 버전 {SEED_V}로 갱신", db_state["seedVersion"] == SEED_V, str(db_state["seedVersion"]))
        check("그림 자산 88장 · 임시 SVG 잔존 0건",
              db_state["assets"] == 88 and db_state["svgCount"] == 0,
              f"assets={db_state['assets']} svg={db_state['svgCount']}")
        check("모든 자산이 WebP · assets/art/ 상대 경로", not db_state["nonWebp"] and not db_state["nonAssetPath"],
              f"nonWebp={db_state['nonWebp'][:3]} badPath={db_state['nonAssetPath'][:3]}")

        # ---------------------------------------------------------------
        # 2. 그림 파일 실제 로드 (HTTP 200 + 디코드)
        # ---------------------------------------------------------------
        load_report = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const get = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
          const assets = await get('assets');
          const backgrounds = await get('backgrounds');
          const urls = [...new Set([...assets.map((a) => a.dataUrl), ...backgrounds.map((b) => b.image.dataUrl)])];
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
        bad_loads = [r for r in load_report if not r["ok"]]
        check(f"그림 {len(load_report)}개 URL 모두 브라우저에서 로드", not bad_loads, str(bad_loads[:3]))
        check("사물·인물 그림 600×600", all(r["w"] == 600 and r["h"] == 600 for r in load_report if "/art/" in r["url"]),
              str([r for r in load_report if "/art/" in r["url"] and r["w"] != 600][:3]))
        check("배경 그림 1536×1024", all(r["w"] == 1536 and r["h"] == 1024 for r in load_report if "/bg/" in r["url"]),
              str([r for r in load_report if "/bg/" in r["url"]]))

        # 화면 카드 72장 모두 그림 표시
        card_imgs = page.evaluate("""() => [...document.querySelectorAll('.word-card img')].map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth }))""")
        check("화면 카드 83장 모두 그림 표시", len(card_imgs) == 83 and all(i["w"] > 0 for i in card_imgs),
              str([i for i in card_imgs if not i["w"]][:3]))
        check("카드 그림이 임시 SVG가 아님", all(not str(i["src"]).startswith("data:image/svg") for i in card_imgs))

        # ---------------------------------------------------------------
        # 3. 가족 7종 · 새 그림 10종 · 상태 4종
        # ---------------------------------------------------------------
        fam = db_state["sample"]["family"]
        fam_urls = [v["default"]["dataUrl"] if v["default"] else None for v in fam.values()]
        check("가족 7종 모두 새 그림", all(fam_urls) and len(set(fam_urls)) == 7, str(fam_urls))
        check("가족 7종 파일명", all(v["default"]["dataUrl"].startswith("assets/art/ny_") for v in fam.values()),
              str({k: v["default"]["dataUrl"] for k, v in fam.items()}))

        # 2026-12-10: 성인 4명 실내 기본 = 승인된 흰 양말본(무손실 WebP) — 서버 그림을 승인 PNG 와 픽셀 비교
        import io
        import urllib.request
        from PIL import Image, ImageChops
        slugs = {"엄마": "mom", "아빠": "dad", "할머니": "grandma", "할아버지": "grandpa"}
        socks_bad, outdoor_bad = {}, []
        for name, slug in slugs.items():
            got = Image.open(io.BytesIO(urllib.request.urlopen(
                base + f"assets/art/ny_{slug}.webp?v={ART_V}", timeout=20).read())).convert("RGBA")
            ref = Image.open(ROOT / "wip" / "fix_family_socks_1210" / f"ny_{slug}_socks.png").convert("RGBA")
            if got.size != ref.size or ImageChops.difference(got, ref).getbbox() is not None:
                socks_bad[name] = got.size
            try:
                r = urllib.request.urlopen(base + f"assets/art/ny_{slug}_outdoor.webp", timeout=20)
                if r.status != 200 or len(r.read()) < 1000:
                    outdoor_bad.append(slug)
            except Exception as e:  # noqa: BLE001
                outdoor_bad.append(f"{slug}:{e}")
        check("성인 4명 실내 기본 = 흰 양말 승인본(픽셀 동일)", not socks_bad, str(socks_bad))
        check("야외용 신발 버전 4장 보관(HTTP 200)", not outdoor_bad, str(outdoor_bad))
        new_items = db_state["sample"]["newItems"]
        check("새 어휘 10종 모두 그림(인덕션은 정면형)", all(new_items.values()) and all(("/ny_" in v or "/front_" in v) for v in new_items.values()), str(new_items))
        fridge = db_state["sample"]["fridge"]
        apple = db_state["sample"]["apple"]
        egg = db_state["sample"]["egg"]
        check("냉장고 상태 2종 = 열린/닫힌 파일",
              fridge.get("열린", {}).get("dataUrl") == f"assets/art/state_fridge_open.webp?v={ART_V}"
              and fridge.get("닫힌", {}).get("dataUrl") == f"assets/art/state_fridge_closed.webp?v={ART_V}", str(fridge))
        check("사과 상태 2종 = 씻은/자른 파일",
              apple.get("씻은", {}).get("dataUrl") == f"assets/art/state_apple_washed.webp?v={ART_V}"
              and apple.get("자른", {}).get("dataUrl") == f"assets/art/state_apple_cut.webp?v={ART_V}", str(apple))
        check("계란 '깬' 상태 그림 유지", egg.get("깬", {}).get("dataUrl") == f"assets/art/egg_broken.webp?v={ART_V}", str(egg))

        # 편집기 안 표기 확인
        labels = {}
        for word in ["냉장고", "사과"]:
            page.fill(".toolbar input[type=search]", word)
            page.wait_for_timeout(400)
            page.locator(".word-card").first.click()
            page.wait_for_selector(".modal")
            page.wait_for_timeout(600)
            labels[word] = page.locator(".modal .state-name").all_inner_texts()
            state_imgs = page.evaluate("""() => [...document.querySelectorAll('.modal .state-item img')].map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth }))""")
            check(f"{word} 상태 그림 미리보기 로드", state_imgs and all(i["w"] > 0 for i in state_imgs), str(state_imgs))
            if word == "냉장고":
                page.screenshot(path=str(WIP / "state_fridge_editor.png"))
            else:
                page.screenshot(path=str(WIP / "state_apple_editor.png"))
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
        check("냉장고 표기 = '열린 냉장고' · '닫힌 냉장고'", labels.get("냉장고") == ["열린 냉장고", "닫힌 냉장고"], str(labels.get("냉장고")))
        check("사과 표기 = '씻은 사과' · '자른 사과'", labels.get("사과") == ["씻은 사과", "자른 사과"], str(labels.get("사과")))
        page.fill(".toolbar input[type=search]", "")
        page.wait_for_timeout(300)

        # ---------------------------------------------------------------
        # 4. 주방 배경 2종 (빈 배경 = v5와 바이트 동일)
        # ---------------------------------------------------------------
        bgs = db_state["backgrounds"]
        check("배경 2종 = 기본/빈", [b["type"] for b in bgs] == ["기본", "빈"], str(bgs))
        check("배경 파일 경로", [b["src"] for b in bgs] == [f"assets/bg/kitchen_default.webp?v={ART_V}", f"assets/bg/kitchen_empty.webp?v={ART_V}"], str([b['src'] for b in bgs]))
        hashes = page.evaluate("""async () => {
          const hash = async (url) => {
            const buf = await (await fetch(url)).arrayBuffer();
            const d = await crypto.subtle.digest('SHA-256', buf);
            return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
          };
          return { empty: await hash('assets/bg/kitchen_empty.webp'), def: await hash('assets/bg/kitchen_default.webp') };
        }""")
        check("빈 배경 = 은영 님 선택 v5 그대로", hashes["empty"] == empty_hash, f"{hashes['empty'][:12]} vs {empty_hash[:12]}")
        check("기본 배경 = 승인본 그대로", hashes["def"] == default_hash, f"{hashes['def'][:12]} vs {default_hash[:12]}")
        page.click("#adminTabs .admin-tab[data-panel=backgrounds]")
        page.wait_for_selector(".bg-card")
        page.wait_for_timeout(900)
        bg_imgs = page.evaluate("""() => [...document.querySelectorAll('.bg-card img')].map((i) => ({ src: i.getAttribute('src'), w: i.naturalWidth }))""")
        check("배경 관리 화면 2종 그림 표시", len(bg_imgs) == 2 and all(i["w"] > 0 for i in bg_imgs), str(bg_imgs))
        page.screenshot(path=str(WIP / "backgrounds_live.png"))

        # ---------------------------------------------------------------
        # 5. 파일명 자동 매칭 (앞·뒤 상태 이름 모두)
        # ---------------------------------------------------------------
        page.click("#adminTabs .admin-tab[data-panel=batch]")
        page.wait_for_selector(".dropzone")
        page.set_input_files("#admin-panel input[type=file]", pngs)
        page.wait_for_selector("table.batch-table tbody tr")
        page.wait_for_timeout(800)
        rows = page.evaluate("""() => [...document.querySelectorAll('table.batch-table tbody tr')].map((tr) => {
          const sels = tr.querySelectorAll('select');
          return { word: sels[0].value, role: sels[1].value, state: tr.querySelector('input[type=text]').value, badge: tr.querySelector('td:last-child')?.innerText.trim() };
        })""")
        words_map = page.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const words = await new Promise((res) => { const r = db.transaction('words').objectStore('words').getAll(); r.onsuccess = () => res(r.result); });
          return Object.fromEntries(words.map((w) => [w.id, w.word]));
        }""")
        names = [words_map.get(r["word"]) for r in rows]
        check("'열린_냉장고.png' → 냉장고 + 상태 '열린'", names[0] == "냉장고" and rows[0]["role"] == "state" and rows[0]["state"] == "열린", str(rows[0]))
        check("'씻은_사과.png' → 사과 + 상태 '씻은'", names[1] == "사과" and rows[1]["role"] == "state" and rows[1]["state"] == "씻은", str(rows[1]))
        check("'냉장고_열린.png' → 냉장고 + 상태 '열린'", names[2] == "냉장고" and rows[2]["role"] == "state" and rows[2]["state"] == "열린", str(rows[2]))
        page.screenshot(path=str(WIP / "batch_match_live.png"))
        page.click("text=목록 비우기")
        page.wait_for_timeout(400)

        # ---------------------------------------------------------------
        # 6. 옛 시드(seedVersion 1, SVG) → 새 시드 자동 갱신
        # ---------------------------------------------------------------
        ctx2 = browser.new_context(viewport={"width": 1280, "height": 800})
        mig = ctx2.new_page()
        mig.goto(base, wait_until="networkidle")
        mig.click('#nav .tab[data-view="admin"]')
        mig.wait_for_selector(".word-card")
        mig.wait_for_timeout(500)
        old_count = mig.evaluate("""async (svg) => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const tx = db.transaction(['assets', 'backgrounds', 'meta'], 'readwrite');
          const store = tx.objectStore('assets');
          const all = await new Promise((res) => { const r = store.getAll(); r.onsuccess = () => res(r.result); });
          for (const a of all) { a.dataUrl = svg; a.mime = 'image/svg+xml'; a.name = a.name.replace('.webp', '.svg'); store.put(a); }
          const bgStore = tx.objectStore('backgrounds');
          const bgs = await new Promise((res) => { const r = bgStore.getAll(); r.onsuccess = () => res(r.result); });
          for (const b of bgs) { b.image.dataUrl = svg; b.image.mime = 'image/svg+xml'; b.image.name = b.image.name.replace('.webp', '.svg'); bgStore.put(b); }
          tx.objectStore('meta').put({ key: 'seedVersion', value: 1 });
          await new Promise((res) => { tx.oncomplete = res; });
          return all.length;
        }""", "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'><rect width='10' height='10' fill='red'/></svg>")
        mig.reload(wait_until="networkidle")
        mig.click('#nav .tab[data-view="admin"]')
        mig.wait_for_selector(".word-card")
        mig.wait_for_timeout(1000)
        after = mig.evaluate("""async () => {
          const db = await new Promise((res) => { const r = indexedDB.open('vocab_playground'); r.onsuccess = () => res(r.result); });
          const get = (s) => new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result); });
          const meta = (k) => new Promise((res) => { const r = db.transaction('meta').objectStore('meta').get(k); r.onsuccess = () => res(r.result?.value); });
          const assets = await get('assets');
          const bgs = await get('backgrounds');
          return { version: await meta('seedVersion'), svg: assets.filter((a) => /^data:image\\/svg/.test(a.dataUrl)).length,
                   webp: assets.filter((a) => /\\.webp(\\?|$)/.test(a.dataUrl)).length, bgWebp: bgs.filter((b) => /\\.webp(\\?|$)/.test(b.image.dataUrl)).length,
                   loaded: [...document.querySelectorAll('.word-card img')].filter((i) => i.naturalWidth > 0).length };
        }""")
        check("옛 시드(SVG 88장) → 새 WebP 88장 자동 갱신",
              old_count == 88 and after["version"] == SEED_V and after["svg"] == 0 and after["webp"] == 88 and after["bgWebp"] == 2,
              f"old={old_count} after={after}")
        check("갱신 후 카드 그림 83장 표시", after["loaded"] == 83, str(after))
        ctx2.close()

        # ---------------------------------------------------------------
        # 7. PC · 패드 · 폰 스크린샷 + 레이아웃
        # ---------------------------------------------------------------
        shot_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
        shot = shot_ctx.new_page()
        shot.on("pageerror", lambda e: console_errors.append(f"pageerror(shot): {e}"))
        shot.on("console", lambda m: console_errors.append(f"console.{m.type}(shot): {m.text}") if m.type == "error" else None)
        shot.goto(base, wait_until="networkidle")
        shot.click('#nav .tab[data-view="admin"]')
        shot.wait_for_selector(".word-card")
        shot.wait_for_timeout(1200)

        def layout(name, width, height, screenshot):
            shot.set_viewport_size({"width": width, "height": height})
            shot.wait_for_timeout(500)
            shot.evaluate("window.scrollTo(0, 0)")
            shot.wait_for_timeout(400)
            overflow = shot.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check(f"{name} 가로 넘침 없음", overflow <= 1, f"overflow={overflow}px")
            shot.screenshot(path=str(WIP / screenshot))

        layout("PC 1280×800", 1280, 800, "vocab_pc.png")
        layout("아이패드 820×1180", 820, 1180, "vocab_pad.png")
        layout("아이폰 390×844", 390, 844, "vocab_phone.png")

        shot.set_viewport_size({"width": 390, "height": 844})
        shot.wait_for_timeout(400)
        shot.locator(".word-card").first.click()
        shot.wait_for_selector(".modal")
        shot.wait_for_timeout(500)
        box = shot.locator(".modal").bounding_box()
        check("폰 편집 모달 화면 안에 표시", box["height"] <= 844 and box["y"] >= 0, str(box))
        check("폰 편집 모달 저장 버튼 보임", shot.locator(".modal-foot .btn.primary").is_visible())
        shot.screenshot(path=str(WIP / "vocab_phone_editor.png"))
        shot.keyboard.press("Escape")
        shot_ctx.close()

        significant = [e for e in console_errors if "favicon" not in e]
        check("콘솔·페이지 오류 0건", not significant, " | ".join(significant[:4]))
        check("네트워크 오류(4xx/5xx·실패) 0건", not bad_responses, " | ".join(bad_responses[:4]))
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
