#!/usr/bin/env python3
"""
Phase 3 Security Runtime Audit (XSS, Backup Prototype Pollution/Crash, Third-Party Hosts, localStorage)
"""
import json
import struct
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase3_security_results.json"


def make_backup(path: Path, header_obj: dict):
    hb = json.dumps(header_obj).encode("utf-8")
    with open(path, "wb") as f:
        f.write(b"LYRIQBK1")
        f.write(struct.pack(">I", len(hb)))
        f.write(hb)


def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(300)
    skip = page.get_by_role("button", name="Skip")
    if skip.count() > 0 and skip.first.is_visible():
        skip.first.click()
        page.wait_for_timeout(400)


def main():
    report = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)

        # 1. Third-party hosts audit across /, /privacy, /player
        hosts_by_route = {}
        for route in ["/", "/privacy", "/player"]:
            ctx = browser.new_context(viewport={"width": 393, "height": 852}, ignore_https_errors=True)
            page = ctx.new_page()
            hosts = set()
            urls = []
            page.on("request", lambda req, h=hosts, u=urls: (
                h.add(req.url.split("/")[2]) if req.url.startswith("http") and "localhost:3000" not in req.url else None,
                u.append(req.url) if req.url.startswith("http") and "localhost:3000" not in req.url else None,
            ))
            page.goto(BASE + route, wait_until="domcontentloaded")
            page.wait_for_timeout(2000)
            hosts_by_route[route] = {"hosts": sorted(hosts), "sample_urls": urls[:12]}
            ctx.close()
        report["third_party_hosts"] = hosts_by_route
        print("THIRD_PARTY_HOSTS:", json.dumps(hosts_by_route, indent=2), flush=True)

        # 2. XSS & Prototype Pollution & Query Param Injection
        ctx = browser.new_context(viewport={"width": 393, "height": 852}, ignore_https_errors=True)
        page = ctx.new_page()
        page_errors = []
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        # Test ?theme=toString prototype property bug
        page.goto(f"{BASE}/?theme=toString&font=constructor", wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        theme_proto = page.evaluate("""() => ({
            dataTheme: document.documentElement.getAttribute('data-theme'),
            themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
            storedTheme: localStorage.getItem('lyriq-theme'),
            storedFont: localStorage.getItem('lyriq-font'),
        })""")
        report["theme_proto_param"] = theme_proto
        print("THEME_PROTO:", theme_proto, flush=True)

        # Reset and test XSS payloads across UI surfaces
        page.evaluate("localStorage.clear()")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Lyrics").click()
        page.locator("textarea").first.wait_for(state="visible", timeout=8000)

        xss_payload = '<img src=x onerror="window.__xss=1"><svg onload="window.__xss=2">javascript:alert(1)'
        page.locator("textarea").first.fill(xss_payload)
        page.wait_for_timeout(400)

        # Rename song title to XSS payload
        title_el = page.locator("header button, header h1, header span").filter(has_text="img src").first
        if title_el.count() > 0:
            title_el.click()
            page.wait_for_timeout(200)

        # Import beat with XSS filename
        xss_wav = FIXTURES / 'xss_<img src=x onerror=window.__xss=3>.wav'
        xss_wav.write_bytes((FIXTURES / "beat-short.wav").read_bytes())
        page.locator("#lyriq-beat-file-input").set_input_files(str(xss_wav))
        page.wait_for_timeout(1500)

        # Go back to Home so XSS renders in ItemCard
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(600)

        # Import crafted backup with XSS + __proto__ pollution + wrong types
        proto_bk = FIXTURES / "proto-xss.lyriqbackup"
        raw_json = (
            '{"format":"lyriq-backup","version":1,"exportedAt":1,'
            '"__proto__":{"polluted":"YES"},'
            '"workspace":{"version":1,"activeSessionId":"xss-1","savedAt":1,'
            '"sessions":[{"id":"xss-1","title":"<img src=x onerror=window.__xss=4>","isCustomTitle":true,'
            '"updatedAt":"now","updatedAtTimestamp":1,"bpm":120,'
            '"sections":[{"id":"xs1","type":"verse","customLabel":"<svg onload=window.__xss=5>","repetitions":1,"isLooping":false,"text":"<script>window.__xss=6</script>","voiceNotes":[]}],'
            '"importedBeat":null}]},"blobs":[]}'
        )
        hb = raw_json.encode("utf-8")
        with open(proto_bk, "wb") as f:
            f.write(b"LYRIQBK1")
            f.write(struct.pack(">I", len(hb)))
            f.write(hb)

        page.locator("input[type='file']:not([accept])").first.set_input_files(str(proto_bk))
        page.wait_for_timeout(1000)

        xss_result = page.evaluate("""() => ({
            xssFired: window.__xss || null,
            protoPolluted: ({}).polluted || null,
            localStorageKeys: Object.keys(localStorage).map(k => ({ key: k, len: (localStorage.getItem(k) || '').length })),
        })""")
        report["xss_and_proto"] = xss_result
        print("XSS_AND_PROTO:", xss_result, flush=True)

        # Now test MALFORMED backup with wrong types (sections: null / sessions: [null]) -> does app white-screen?!
        crash_bk = FIXTURES / "malformed-types.lyriqbackup"
        make_backup(crash_bk, {
            "format": "lyriq-backup",
            "version": 1,
            "exportedAt": 1,
            "workspace": {
                "version": 1,
                "activeSessionId": "bad-1",
                "savedAt": 1,
                "sessions": [{"id": "bad-1", "title": 12345, "sections": "NOT_AN_ARRAY", "importedBeat": "NOT_OBJECT"}],
            },
            "blobs": [],
        })
        page_errors_before = len(page_errors)
        page.locator("input[type='file']:not([accept])").first.set_input_files(str(crash_bk))
        page.wait_for_timeout(1000)
        crash_body = page.locator("body").inner_text()
        report["malformed_backup_types"] = {
            "new_page_errors": page_errors[page_errors_before:],
            "error_boundary_shown": "Something went wrong" in crash_body,
            "notice_text": crash_body[:300],
        }
        print("MALFORMED_BACKUP:", report["malformed_backup_types"], flush=True)

        ctx.close()
        browser.close()

    OUT_JSON.write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
