#!/usr/bin/env python3
"""
Phase 5 (Responsiveness & Layout) + Phase 6 (UX & WCAG 2.2 AA Accessibility via axe-core)
Captures screenshots in audit/shots/ across all 7 viewports and key screens, measures
horizontal overflow, tap targets < 44x44, keyboard/visualViewport, light/dark, 130% text
scaling, 100-char titles/sections, RTL/emoji, and runs axe-core WCAG 2.2 AA.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
SHOTS = Path(__file__).parents[1] / "shots"
AXE_JS = (Path(__file__).parents[1] / "tools" / "axe.min.js").read_text()
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase5_6_results.json"

SHOTS.mkdir(parents=True, exist_ok=True)

VIEWPORTS = [
    ("iphone-se", 375, 667, True),
    ("iphone-15", 393, 852, True),
    ("iphone-15-promax", 430, 932, True),
    ("android-360", 360, 640, True),
    ("ipad-portrait", 768, 1024, True),
    ("desktop-1280", 1280, 800, False),
    ("iphone-15-landscape", 852, 393, True),
]

LAYOUT_CHECK_JS = """() => {
    const doc = document.documentElement;
    const hScroll = doc.scrollWidth > doc.clientWidth + 1;
    const vpMeta = document.querySelector('meta[name="viewport"]')?.getAttribute('content') || '';
    const overscroll = getComputedStyle(document.body).overscrollBehavior;
    const smallTargets = [];
    const iconNoLabel = [];
    const seen = new Set();
    for (const el of document.querySelectorAll('button, a, [role="button"], input[type="range"], summary')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const st = getComputedStyle(el);
        if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
        // Account for .hit-44 pseudo-element expansion
        const hasHit44 = el.classList.contains('hit-44');
        const effW = hasHit44 ? Math.max(r.width, 44) : r.width;
        const effH = hasHit44 ? Math.max(r.height, 44) : r.height;
        const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
        const sel = `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? '[data-testid=' + el.getAttribute('data-testid') + ']' : ''}${el.getAttribute('aria-label') ? '[aria-label=\"' + el.getAttribute('aria-label').slice(0, 30) + '\"]' : ''}`;
        if (!label && el.tagName !== 'INPUT') {
            iconNoLabel.push({ sel, w: Math.round(r.width), h: Math.round(r.height) });
        }
        if ((effW < 43.5 || effH < 43.5) && !seen.has(sel + label)) {
            seen.add(sel + label);
            smallTargets.push({ sel, label, w: Math.round(r.width), h: Math.round(r.height), hit44: hasHit44 });
        }
    }
    return {
        clientWidth: doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        horizontalOverflow: hScroll,
        viewportMeta: vpMeta,
        overscrollBehavior: overscroll,
        smallTargetsCount: smallTargets.length,
        smallTargets: smallTargets.slice(0, 25),
        unlabeledInteractive: iconNoLabel.slice(0, 15),
    };
}"""


def run_axe(page, screen_name):
    page.add_script_tag(content=AXE_JS)
    res = page.evaluate("""async () => {
        const r = await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }
        });
        return r.violations.map(v => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.length,
            sampleTargets: v.nodes.slice(0, 3).map(n => n.target.join(' ')),
            sampleSummary: v.nodes[0]?.failureSummary?.slice(0, 180) || ''
        }));
    }""")
    print(f"[AXE] {screen_name:20s}: {len(res)} violation rule(s) -> {[v['id'] + '(' + str(v['impact']) + ':' + str(v['nodes']) + ')' for v in res]}", flush=True)
    return res


def skip_onboarding(page):
    page.set_default_timeout(8000)
    page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(200)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(250)
    sk = page.get_by_role("button", name="Skip")
    if sk.count() > 0 and sk.first.is_visible():
        sk.first.click()
        page.wait_for_timeout(350)


def main():
    report = {"viewports": {}, "axe": {}, "edge_layouts": {}, "keyboard_nav": {}}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)

        # 1. Sweep all 7 viewports for Onboarding, Home, Editor (with beat), /privacy, /player
        for vp_name, w, h, is_mob in VIEWPORTS:
            ctx = browser.new_context(
                viewport={"width": w, "height": h},
                is_mobile=is_mob,
                has_touch=is_mob,
                device_scale_factor=2 if is_mob else 1,
                ignore_https_errors=True,
            )
            page = ctx.new_page()
            vp_data = {}

            # Onboarding
            page.goto(BASE, wait_until="domcontentloaded")
            page.locator("button:has-text('Get started')").wait_for(state="visible", timeout=10000)
            page.wait_for_timeout(500)
            vp_data["onboarding"] = page.evaluate(LAYOUT_CHECK_JS)
            if vp_name in ("iphone-se", "iphone-15", "android-360", "iphone-15-landscape", "desktop-1280"):
                page.screenshot(path=str(SHOTS / f"{vp_name}-onboarding.png"))
            if vp_name == "iphone-15":
                report["axe"]["onboarding"] = run_axe(page, "onboarding")

            # Empty Home -> Add song -> Editor with beat
            skip_onboarding(page)
            page.wait_for_timeout(300)
            vp_data["home_empty"] = page.evaluate(LAYOUT_CHECK_JS)
            if vp_name in ("iphone-se", "iphone-15", "iphone-15-promax", "android-360", "ipad-portrait", "desktop-1280", "iphone-15-landscape"):
                page.screenshot(path=str(SHOTS / f"{vp_name}-home.png"))
            if vp_name == "iphone-15":
                report["axe"]["home_empty"] = run_axe(page, "home_empty")

            # Create song + import beat -> Editor
            page.get_by_role("button", name="Add").click()
            page.get_by_role("menuitem", name="Lyrics").click()
            page.locator("textarea").first.wait_for(state="visible", timeout=8000)
            page.locator("textarea").first.fill("Late night drive down the coastal road\nHeadlights cutting through the mist\nChasing echoes in the stereo")
            page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
            page.wait_for_timeout(1600)
            vp_data["editor"] = page.evaluate(LAYOUT_CHECK_JS)
            page.screenshot(path=str(SHOTS / f"{vp_name}-editor.png"))

            # iPhone 15 detailed screens + axe-core
            if vp_name == "iphone-15":
                report["axe"]["editor"] = run_axe(page, "editor")

                # Stanza menu screenshot
                page.get_by_role("button", name="Stanza actions").first.click()
                page.wait_for_timeout(300)
                page.screenshot(path=str(SHOTS / "iphone-15-stanza-menu.png"))
                page.get_by_role("button", name="Stanza actions").first.click()
                page.wait_for_timeout(250)

                # Expanded dock screenshot
                exp = page.get_by_role("button", name="Expand playback and waveform dock")
                if exp.count() > 0 and exp.first.is_visible():
                    exp.first.click()
                    page.wait_for_timeout(350)
                    page.screenshot(path=str(SHOTS / "iphone-15-dock-expanded.png"))

                # Back to Home -> Menu (Backup) + Settings (LookSettingsSheet)
                back_btn = page.get_by_role("button", name="Back to Library")
                if back_btn.count() > 0 and back_btn.first.is_visible():
                    back_btn.first.click()
                    page.wait_for_timeout(450)
                page.screenshot(path=str(SHOTS / "iphone-15-home-populated.png"))
                report["axe"]["home_populated"] = run_axe(page, "home_populated")

                page.get_by_role("button", name="Menu").click()
                page.wait_for_timeout(350)
                page.screenshot(path=str(SHOTS / "iphone-15-menu-backup.png"))
                page.get_by_role("button", name="Settings").click()
                page.wait_for_timeout(350)
                page.screenshot(path=str(SHOTS / "iphone-15-settings.png"))
                report["axe"]["settings"] = run_axe(page, "settings")

                # Switch to a light theme (zen-linen / light mode) and capture!
                light_btn = page.locator("button:has-text('Zen Linen'), button:has-text('Paper'), button:has-text('Minimal'), button:has-text('Editorial')").first
                if light_btn.count() > 0 and light_btn.is_visible():
                    light_btn.click()
                    page.wait_for_timeout(350)
                    page.screenshot(path=str(SHOTS / "iphone-15-settings-light.png"))
                    report["axe"]["settings_light"] = run_axe(page, "settings_light")

            # /privacy and /player on iPhone 15 and desktop
            if vp_name in ("iphone-15", "desktop-1280"):
                page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
                page.wait_for_timeout(400)
                vp_data["privacy"] = page.evaluate(LAYOUT_CHECK_JS)
                page.screenshot(path=str(SHOTS / f"{vp_name}-privacy.png"))
                if vp_name == "iphone-15":
                    report["axe"]["privacy"] = run_axe(page, "privacy")

                page.goto(f"{BASE}/player", wait_until="domcontentloaded")
                page.wait_for_timeout(1200)
                vp_data["player"] = page.evaluate(LAYOUT_CHECK_JS)
                page.screenshot(path=str(SHOTS / f"{vp_name}-player.png"))
                if vp_name == "iphone-15":
                    report["axe"]["player"] = run_axe(page, "player")

            report["viewports"][vp_name] = vp_data
            print(f"[VP] {vp_name:20s} | overflow: onb={vp_data['onboarding']['horizontalOverflow']}, home={vp_data['home_empty']['horizontalOverflow']}, ed={vp_data['editor']['horizontalOverflow']} | smallTargets(ed)={vp_data['editor']['smallTargetsCount']}", flush=True)
            ctx.close()

        # 2. Edge layouts on iPhone 15: 130% text scaling, 100-char title/section, RTL+emoji, simulated keyboard viewport
        ctx = browser.new_context(viewport={"width": 393, "height": 852}, is_mobile=True, has_touch=True, ignore_https_errors=True)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Lyrics").click()
        page.locator("textarea").first.wait_for(state="visible", timeout=8000)

        # 100-char title + RTL + emoji lyrics
        long_title = "A" * 95 + "🔥END"
        rtl_emoji = "مرحبا بالعالم 🎤🔥\nשלום עולם 🎵✨\nSupercalifragilisticexpialidociousSuperLongUnbrokenWordWithoutSpaces1234567890"
        page.locator("textarea").first.fill(rtl_emoji)
        # Rename title in Header
        title_btn = page.locator("header button").nth(1)
        if title_btn.count() > 0:
            title_btn.click()
            page.wait_for_timeout(200)
            inp = page.locator("header input[placeholder='Song title']")
            if inp.count() > 0 and inp.is_visible():
                inp.fill(long_title)
                inp.press("Enter")
                page.wait_for_timeout(250)
        edge_rtl = page.evaluate(LAYOUT_CHECK_JS)
        page.screenshot(path=str(SHOTS / "iphone-15-edge-long-rtl-emoji.png"))

        # 130% root font-size scaling
        page.evaluate("() => { document.documentElement.style.fontSize = '20.8px'; }")
        page.wait_for_timeout(250)
        edge_130 = page.evaluate(LAYOUT_CHECK_JS)
        page.screenshot(path=str(SHOTS / "iphone-15-edge-130pct-font.png"))

        # Simulate software keyboard open (shrink viewport height to 460px) while textarea is focused
        page.evaluate("() => { document.documentElement.style.fontSize = ''; }")
        page.set_viewport_size({"width": 393, "height": 460})
        page.locator("textarea").first.focus()
        page.wait_for_timeout(350)
        kb_check = page.evaluate("""() => {
            const ta = document.querySelector('textarea');
            const dock = document.querySelector('.lq-dock') || document.querySelector('[aria-label="Expand playback and waveform dock"]')?.closest('div[class*="fixed"]');
            const taR = ta?.getBoundingClientRect();
            const dockR = dock?.getBoundingClientRect();
            return {
                vpH: window.innerHeight,
                taTop: taR ? Math.round(taR.top) : null,
                taBottom: taR ? Math.round(taR.bottom) : null,
                dockTop: dockR ? Math.round(dockR.top) : null,
                dockCoversTextareaTop: (taR && dockR) ? (dockR.top < taR.top + 30) : false,
            };
        }""")
        page.screenshot(path=str(SHOTS / "iphone-15-edge-keyboard-open.png"))

        report["edge_layouts"] = {
            "long_rtl_emoji_overflow": edge_rtl["horizontalOverflow"],
            "font_130pct_overflow": edge_130["horizontalOverflow"],
            "keyboard_open_460px": kb_check,
        }
        print("[EDGE]", report["edge_layouts"], flush=True)
        ctx.close()

        # 3. Keyboard-only Tab pass on desktop (check focus visibility & tab order)
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, ignore_https_errors=True)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        tab_stops = []
        for _ in range(10):
            page.keyboard.press("Tab")
            info = page.evaluate("""() => {
                const el = document.activeElement;
                if (!el) return null;
                const st = getComputedStyle(el);
                return {
                    tag: el.tagName,
                    label: (el.getAttribute('aria-label') || el.innerText || '').trim().slice(0, 30),
                    outline: st.outlineStyle + ' ' + st.outlineWidth,
                    boxShadow: st.boxShadow !== 'none',
                };
            }""")
            tab_stops.append(info)
        report["keyboard_nav"]["home_tab_stops"] = tab_stops
        ctx.close()

        browser.close()

    OUT_JSON.write_text(json.dumps(report, indent=2))
    print("PHASE 5/6 COMPLETE ->", OUT_JSON, flush=True)


if __name__ == "__main__":
    main()
