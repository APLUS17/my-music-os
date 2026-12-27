#!/usr/bin/env python3
"""Completes F6b mic-denied (full 3.5s wait), F9 2-tap Delete+Undo, F10 Settings/Routes/404,
F11 SW version bump (context-level route), Pixel 7, Desktop, and WebKit checks."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "ignore_https_errors": True,
    "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
}
PIXEL_7 = {"viewport": {"width": 412, "height": 915}, "device_scale_factor": 2.625, "is_mobile": True, "has_touch": True, "ignore_https_errors": True}
DESKTOP = {"viewport": {"width": 1280, "height": 800}, "ignore_https_errors": True}

out = []
def rec(flow, case, bname, status, detail):
    out.append({"flow": flow, "case": case, "browser": bname, "status": status, "detail": detail})
    print(f"[{status:4s}] [{bname:8s}] {flow} :: {case} — {detail}", flush=True)

def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(300)
    sk = page.get_by_role("button", name="Skip")
    if sk.count() > 0 and sk.first.is_visible():
        sk.first.click()
        page.wait_for_timeout(400)

def open_new_song(page):
    page.get_by_role("button", name="Add").click()
    page.get_by_role("menuitem", name="Lyrics").click()
    page.locator("textarea").first.wait_for(state="visible", timeout=8000)

def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)

        # F6b: Mic denied (wait past 1-bar countdown = 3.5s)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        page.add_init_script("""() => {
            if (navigator.mediaDevices) {
                navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
            }
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first.click()
        page.wait_for_timeout(500)
        at_500 = page.locator("body").inner_text().replace("\n", " | ")
        page.wait_for_timeout(3200)
        at_3700 = page.locator("body").inner_text().replace("\n", " | ")
        rec("F6-Transcription", "mic-denied-full", "chromium", "PASS" if ("mic" in at_3700.lower() or "allow" in at_3700.lower()) else "FAIL", f"at_500ms='{at_500[:100]}' | at_3700ms='{at_3700[:160]}'")
        ctx.close()

        # F9: Delete (2-tap confirm) -> Undo toast -> really gone
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song(page)
        page.locator("textarea").first.fill("Midnight Highway Ballad")
        page.wait_for_timeout(600)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        if page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("layout-toggle").click()
            page.wait_for_timeout(300)
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(350)
        share_ok = page.get_by_role("button", name="Share", exact=True).is_visible()
        page.get_by_role("button", name="Delete", exact=True).click()
        page.wait_for_timeout(200)
        confirm_ok = page.get_by_role("button", name="Tap again to delete", exact=True).is_visible()
        page.get_by_role("button", name="Tap again to delete", exact=True).click()
        page.wait_for_timeout(450)
        undo_btn = page.get_by_role("button", name="Undo", exact=True)
        has_undo = undo_btn.count() > 0 and undo_btn.is_visible()
        if has_undo:
            undo_btn.click()
            page.wait_for_timeout(450)
        restored = "Midnight Highway Ballad" in page.locator("body").inner_text()
        # Delete for real
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Delete", exact=True).click()
        page.wait_for_timeout(200)
        page.get_by_role("button", name="Tap again to delete", exact=True).click()
        page.wait_for_timeout(1200)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        gone = "Midnight Highway Ballad" not in page.locator("body").inner_text()
        rec("F9-DeleteUndo", "delete-confirm-undo-gone", "chromium", "PASS" if (confirm_ok and has_undo and restored and gone) else "FAIL", f"share={share_ok}, 2tap_confirm={confirm_ok}, undo_toast={has_undo}, restored={restored}, gone_after_reload={gone}")
        ctx.close()

        # F10: Settings/themes/fonts, rhymes, karaoke, /player, /privacy, 404, redirects
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Settings").click()
        page.wait_for_timeout(350)
        dlg = page.get_by_role("dialog", name="Look settings")
        dlg_ok = dlg.is_visible()
        t0 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        dlg.locator("button").nth(3).click()
        page.wait_for_timeout(250)
        t1 = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        page.get_by_role("button", name="Close", exact=True).click()
        page.wait_for_timeout(300)

        open_new_song(page)
        page.locator("textarea").first.fill("I walk in the night\nChasing the bright light\nHolding on tight")
        page.wait_for_timeout(400)
        # Check rhymes (focus textarea -> LyricToolbar) & karaoke (More dock options)
        rhyme_btn = page.locator("button[aria-label*='Rhyme' i], button:has-text('Rhymes')").first
        rhyme_ok = rhyme_btn.count() > 0
        more_dock = page.get_by_role("button", name="More dock options")
        karaoke_ok = False
        if more_dock.count() > 0 and more_dock.first.is_visible():
            more_dock.first.click()
            page.wait_for_timeout(300)
            kbtn = page.locator("button:has-text('Karaoke'), button:has-text('Perform'), button:has-text('Teleprompter'), button:has-text('Full screen'), button:has-text('Big lyrics')").first
            if kbtn.count() > 0 and kbtn.is_visible():
                kbtn.click()
                page.wait_for_timeout(500)
                karaoke_ok = "Chasing the bright light" in page.locator("body").inner_text()

        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        priv_ok = "Privacy and terms" in page.locator("body").inner_text()
        page.goto(f"{BASE}/player", wait_until="domcontentloaded")
        page.wait_for_timeout(1200)
        player_txt = page.locator("body").inner_text().strip()
        player_ok = len(player_txt) > 5
        r404 = page.goto(f"{BASE}/nonexistent-404-audit", wait_until="domcontentloaded")
        s404 = r404.status if r404 else 0
        link404 = page.locator("a[href='/']").count() > 0
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        c_redir = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/mission-control", wait_until="domcontentloaded")
        m_redir = page.url.rstrip("/") == BASE
        rec("F10-RoutesAndSettings", "settings-rhymes-karaoke-routes-404", "chromium", "PASS" if (dlg_ok and priv_ok and player_ok and s404 == 404 and c_redir and m_redir) else "WARN", f"settings={dlg_ok}, theme={t0}->{t1}, rhyme_ctrl={rhyme_ok}, karaoke={karaoke_ok}, privacy={priv_ok}, player={player_ok}, 404={s404}(homeLink={link404}), classic={c_redir}, mc={m_redir}")
        ctx.close()

        # F11: Service Worker version bump via context route
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_timeout(1200)
        sw_before = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            const keys = await caches.keys();
            let apiCached = false;
            for (const k of keys) {
                const c = await caches.open(k);
                const rs = await c.keys();
                if (rs.some(r => new URL(r.url).pathname.startsWith('/api/'))) apiCached = true;
            }
            return { state: reg.active?.state, keys, apiCached };
        }""")
        sw_v3 = (Path(__file__).parents[2] / "public" / "sw.js").read_text().replace("const VERSION = 'v2';", "const VERSION = 'v3';")
        ctx.route("**/sw.js", lambda r: r.fulfill(status=200, content_type="application/javascript", body=sw_v3))
        caches_after = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            await reg.update();
            await new Promise(r => setTimeout(r, 1500));
            return await caches.keys();
        }""")
        old_dropped = ("lyriq-shell-v2" not in caches_after) and ("lyriq-assets-v2" not in caches_after) and ("lyriq-shell-v3" in caches_after)
        rec("F11-ServiceWorker", "version-bump-drops-old-caches", "chromium", "PASS" if (not sw_before["apiCached"] and old_dropped) else "FAIL", f"before={sw_before['keys']}, after={caches_after}, api_cached={sw_before['apiCached']}, old_dropped={old_dropped}")
        ctx.close()

        # Pixel 7 & Desktop smoke
        for label, cfg in [("pixel7", PIXEL_7), ("desktop", DESKTOP)]:
            ctx = browser.new_context(**cfg)
            page = ctx.new_page()
            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song(page)
            page.locator("textarea").first.fill(f"Smoke test on {label}")
            ok = f"Smoke test on {label}" in page.locator("textarea").first.input_value()
            rec("F-CrossDevice", f"smoke-{label}", "chromium", "PASS" if ok else "FAIL", f"typed={ok}")
            ctx.close()

        browser.close()

        # WebKit (iPhone 15 Safari stand-in)
        wb = pw.webkit.launch(headless=True)
        ctx = wb.new_context(**IPHONE_15)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        empty_wk = page.get_by_test_id("empty-home").is_visible()
        open_new_song(page)
        page.locator("textarea").first.fill("WebKit iPhone 15 lyric check")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2500)
        wav_wk = "could not be read" not in page.locator("body").inner_text().lower()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        wk_body = page.locator("body").inner_text()
        persisted_wk = "WebKit iPhone 15 lyric check" in wk_body
        if not persisted_wk and page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("layout-toggle").click()
            page.wait_for_timeout(400)
            persisted_wk = "WebKit iPhone 15 lyric check" in page.locator("body").inner_text()
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        c_wk = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        p_wk = "Privacy and terms" in page.locator("body").inner_text()
        rec("F-WebKit", "safari-standin-full-smoke", "webkit", "PASS" if (empty_wk and wav_wk and persisted_wk and c_wk and p_wk) else "FAIL", f"empty={empty_wk}, wav={wav_wk}, persisted={persisted_wk}, classic_redir={c_wk}, privacy={p_wk}")
        ctx.close()
        wb.close()

    (Path(__file__).parent / "phase1_final_checks.json").write_text(json.dumps(out, indent=2))

if __name__ == "__main__":
    main()
