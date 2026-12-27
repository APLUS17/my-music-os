#!/usr/bin/env python3
"""
Phase 1 Functional End-to-End Audit Suite (Playwright — Chromium + WebKit)
Commit audited: 3e8560f5cd7def333088754b9e8ed5dd312cffab
Covers all 11 money flows: happy path, failure path, and edge cases.
"""
import json
import os
import struct
import sys
import time
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE = "http://localhost:3000"
FIXTURES = Path(__file__).parent / "fixtures"
OUT_JSON = Path(__file__).parent / "phase1_results.json"

IPHONE_15 = {
    "viewport": {"width": 393, "height": 852},
    "device_scale_factor": 3,
    "is_mobile": True,
    "has_touch": True,
    "user_agent": (
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
    ),
}

PIXEL_7 = {
    "viewport": {"width": 412, "height": 915},
    "device_scale_factor": 2.625,
    "is_mobile": True,
    "has_touch": True,
    "user_agent": (
        "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
    ),
}

results = []


def record(flow, case, browser_name, status, detail="", errors=None):
    entry = {
        "flow": flow,
        "case": case,
        "browser": browser_name,
        "status": status,
        "detail": detail,
        "errors": errors or [],
    }
    results.append(entry)
    mark = "PASS" if status == "PASS" else ("WARN" if status == "WARN" else "FAIL")
    print(f"[{mark}] [{browser_name:8s}] {flow} :: {case} — {detail}", flush=True)
    if errors:
        for e in errors[:3]:
            print(f"       ERR: {e[:220]}", flush=True)


def attach_listeners(page):
    errs = []
    page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
    page.on(
        "console",
        lambda m: errs.append(f"console.{m.type}: {m.text}")
        if m.type == "error"
        else None,
    )
    return errs


def skip_onboarding(page):
    """Dismiss onboarding cleanly if shown."""
    page.set_default_timeout(10000)
    try:
        page.locator("button:has-text('Get started'), [data-testid='mind-home'], textarea").first.wait_for(state="visible", timeout=8000)
    except Exception:
        pass
    page.wait_for_timeout(300)
    gs = page.get_by_role("button", name="Get started")
    if gs.count() > 0 and gs.first.is_visible():
        gs.first.click()
        page.wait_for_timeout(400)
    skip = page.get_by_role("button", name="Skip")
    if skip.count() > 0 and skip.first.is_visible():
        skip.first.click()
        page.wait_for_timeout(500)


def open_new_song_from_home(page):
    """Tap Add -> Lyrics from MindHome."""
    add_btn = page.get_by_role("button", name="Add")
    add_btn.wait_for(state="visible", timeout=8000)
    add_btn.click()
    page.get_by_role("menuitem", name="Lyrics").click()
    page.locator("textarea").first.wait_for(state="visible", timeout=8000)


def make_synthetic_backup(path: Path, header_obj: dict, blobs_bytes: list[bytes]):
    header_bytes = json.dumps(header_obj).encode("utf-8")
    with open(path, "wb") as f:
        f.write(b"LYRIQBK1")
        f.write(struct.pack(">I", len(header_bytes)))
        f.write(header_bytes)
        for b in blobs_bytes:
            f.write(b)


def run_chromium_suite(pw):
    bname = "chromium"
    browser = pw.chromium.launch(
        headless=True,
        args=[
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            f"--use-file-for-fake-audio-capture={FIXTURES / 'vocal-fake-mic.wav'}",
            "--autoplay-policy=no-user-gesture-required",
        ],
    )

    # =========================================================================
    # FLOW 1: First open on clean profile (onboarding, empty Home, no console errors)
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        page.set_default_timeout(10000)
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.locator("button:has-text('Get started')").wait_for(state="visible", timeout=8000)

        # Happy: Onboarding appears on clean profile
        welcome_visible = page.get_by_role("button", name="Get started").is_visible()
        if not welcome_visible:
            record("F1-Onboarding", "clean-profile-onboarding", bname, "FAIL", "Get started button not visible on clean profile", errs)
        else:
            # Walk through onboarding: Get started -> pick starter beat -> Continue -> write line -> Save -> Finish
            page.get_by_role("button", name="Get started").click()
            page.wait_for_timeout(400)
            # Pick a starter beat or 'No beat yet'
            has_pick = page.get_by_text("Pick a beat").is_visible()
            # Edge: Continue should be disabled before picking a beat
            cont_btn = page.get_by_role("button", name="Continue")
            cont_disabled = cont_btn.is_disabled()
            # Pick first starter beat (Night Drive)
            night_drive = page.get_by_text("Night Drive").first
            if night_drive.is_visible():
                night_drive.click()
                page.wait_for_timeout(300)
            cont_enabled_after = not cont_btn.is_disabled()
            cont_btn.click()
            page.wait_for_timeout(400)
            # Type a first line (input has no explicit type='text' attr or is a textarea)
            line_inp = page.locator("input:not([type='file']), textarea").first
            line_inp.wait_for(state="visible", timeout=5000)
            line_inp.fill("Midnight rain on the windshield glass")
            page.wait_for_timeout(200)
            save_btn = page.get_by_role("button", name="Save it")
            if save_btn.count() == 0:
                save_btn = page.locator("button:has-text('Save'), button:has-text('Continue')").last
            save_btn.click()
            page.wait_for_timeout(700)
            # Saved step -> finish
            finish_btn = page.locator("button:has-text('Open'), button:has-text('Start writing'), button:has-text('Done'), button:has-text('Keep writing')").first
            if finish_btn.count() > 0 and finish_btn.is_visible():
                finish_btn.click()
                page.wait_for_timeout(600)
            record(
                "F1-Onboarding",
                "happy-walkthrough",
                bname,
                "PASS" if (has_pick and cont_disabled and cont_enabled_after and not errs) else "FAIL",
                f"pick_visible={has_pick}, disabled_before={cont_disabled}, enabled_after={cont_enabled_after}, console_errs={len(errs)}",
                errs,
            )
        ctx.close()

        # Skip onboarding -> Empty Home check
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        empty_home = page.get_by_test_id("empty-home").is_visible()
        add_vis = page.get_by_role("button", name="Add").is_visible()
        record(
            "F1-Onboarding",
            "skip-to-empty-home",
            bname,
            "PASS" if (empty_home and add_vis and not errs) else "FAIL",
            f"empty_home={empty_home}, add_visible={add_vis}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F1-Onboarding", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 2: Create song (Write / Record / Beat), edit lyrics, add/delete/reorder sections, undo/redo
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)

        # Create via Add -> Lyrics
        open_new_song_from_home(page)
        ta = page.locator("textarea").first
        ta.fill("First line in the rain\nSecond line on the train")
        page.wait_for_timeout(400)
        # Verify title auto-filled or editable
        title_text = page.locator("header").inner_text()

        # Add a second section (find "+ Add" or section menu)
        sec_btns = page.locator("button:has-text('Section'), button:has-text('Add section'), button:has-text('Chorus'), button:has-text('Hook'), button:has-text('Verse')")
        # Check bottom add section button in editor
        add_sec = page.locator("button:has-text('Add section'), button:has-text('+ Section'), button[aria-label*='section' i], button[aria-label*='stanza' i]")
        added_sec = False
        initial_ta_count = page.locator("textarea").count()
        # Try clicking Stanza actions menu to see what's inside
        stanza_menu = page.get_by_role("button", name="Stanza actions").first
        stanza_menu.click()
        page.wait_for_timeout(300)
        menu_txt = page.locator("body").inner_text()
        # Duplicate or Add below or check "+ Add Stanza"
        dup = page.locator("button:has-text('Duplicate'), button:has-text('Add below'), button:has-text('Add after'), button:has-text('Insert')").first
        if dup.count() > 0 and dup.is_visible():
            dup.click()
            page.wait_for_timeout(400)
            added_sec = page.locator("textarea").count() > initial_ta_count
        else:
            # Close menu and look for Add button below sections
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            plus_btn = page.locator("button:has-text('Add Stanza'), button:has-text('Add section'), button:has-text('New section'), button:has-text('Verse'), button:has-text('Hook')").last
            if plus_btn.count() > 0 and plus_btn.is_visible():
                plus_btn.click()
                page.wait_for_timeout(400)
                added_sec = page.locator("textarea").count() > initial_ta_count

        after_add_count = page.locator("textarea").count()
        # Type in second section if added
        if after_add_count >= 2:
            page.locator("textarea").nth(1).fill("Hook line rising up high")
            page.wait_for_timeout(300)

        # Undo via keyboard (Ctrl+Z) or Undo button in toolbar
        undo_btn = page.locator("button[aria-label*='Undo' i], button[title*='Undo' i]").first
        redo_btn = page.locator("button[aria-label*='Redo' i], button[title*='Redo' i]").first
        undo_worked = False
        redo_worked = False
        if undo_btn.count() > 0 and undo_btn.is_visible():
            before_undo = page.locator("textarea").nth(after_add_count - 1).input_value()
            undo_btn.click()
            page.wait_for_timeout(300)
            after_undo_count = page.locator("textarea").count()
            after_undo_val = page.locator("textarea").last.input_value() if after_undo_count else ""
            undo_worked = (after_undo_val != before_undo) or (after_undo_count != after_add_count)
            if redo_btn.count() > 0 and not redo_btn.is_disabled():
                redo_btn.click()
                page.wait_for_timeout(300)
                redo_worked = (page.locator("textarea").count() == after_add_count)

        # Delete section via Stanza actions
        deleted_sec = False
        if page.locator("textarea").count() >= 2:
            page.get_by_role("button", name="Stanza actions").last.click()
            page.wait_for_timeout(250)
            del_btn = page.locator("button:has-text('Delete')").first
            if del_btn.count() > 0 and del_btn.is_visible():
                del_btn.click()
                page.wait_for_timeout(300)
                deleted_sec = page.locator("textarea").count() < after_add_count

        # Go back to Home and verify card appears
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        cards_home = page.get_by_test_id("card").count() + page.get_by_test_id("pile").count()

        # Also test Add -> Beats (pick starter) and Add -> Record from Home
        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Beats").click()
        page.wait_for_timeout(400)
        beats_sheet_open = page.get_by_text("Import").first.is_visible() or page.get_by_text("Beats").first.is_visible()
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)

        page.get_by_role("button", name="Add").click()
        page.get_by_role("menuitem", name="Record").click()
        page.wait_for_timeout(600)
        rec_bar = page.get_by_test_id("record-bar").is_visible()
        if rec_bar:
            page.get_by_test_id("record-bar").click()
            page.wait_for_timeout(400)

        record(
            "F2-CreateEdit",
            "write-sections-undo-redo-beats-record",
            bname,
            "PASS" if (added_sec and deleted_sec and cards_home > 0 and beats_sheet_open and rec_bar and not errs) else "WARN",
            f"init_ta={initial_ta_count}, after_add={after_add_count}, undo={undo_worked}, redo={redo_worked}, deleted_sec={deleted_sec}, home_items={cards_home}, beats_sheet={beats_sheet_open}, home_rec={rec_bar}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F2-CreateEdit", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 3: Import beat (wav, mp3, m4a, >20MB, corrupt, 0-byte, fake-text.mp3) + play/loop/scrub/volume
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)

        beat_input = page.locator("#lyriq-beat-file-input")

        # Valid WAV
        beat_input.set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2000)
        body_wav = page.locator("body").inner_text()
        wav_ok = "beat-short" in body_wav or "0:16" in body_wav or page.locator("button[aria-label*='Play' i]").count() > 0

        # Valid MP3
        beat_input.set_input_files(str(FIXTURES / "beat-sample.mp3"))
        page.wait_for_timeout(2000)
        mp3_ok = "could not be read" not in page.locator("body").inner_text().lower()

        # Valid M4A
        beat_input.set_input_files(str(FIXTURES / "beat-sample.m4a"))
        page.wait_for_timeout(2000)
        m4a_ok = "could not be read" not in page.locator("body").inner_text().lower()

        # >20 MB WAV (22.5 MB — should succeed since cap is 200 MB)
        beat_input.set_input_files(str(FIXTURES / "oversized-22mb.wav"))
        page.wait_for_timeout(3500)
        big_txt = page.locator("body").inner_text().lower()
        big_ok = "could not be read" not in big_txt and "over 200 mb" not in big_txt

        # Test play/scrub/loop on loaded beat
        play_btn = page.locator("button[aria-label*='Play' i], button[aria-label*='Pause' i]").first
        played = False
        if play_btn.count() > 0 and play_btn.is_visible():
            play_btn.click()
            page.wait_for_timeout(800)
            played = True
            # Pause
            pause_btn = page.locator("button[aria-label*='Pause' i]").first
            if pause_btn.count() > 0 and pause_btn.is_visible():
                pause_btn.click()

        record(
            "F3-BeatImport",
            "valid-formats-wav-mp3-m4a-22mb",
            bname,
            "PASS" if (wav_ok and mp3_ok and m4a_ok and big_ok and played) else "FAIL",
            f"wav={wav_ok}, mp3={mp3_ok}, m4a={m4a_ok}, 22mb={big_ok}, played={played}, errs={len(errs)}",
            errs,
        )

        # Failure/Edge cases: 0-byte, corrupt.mp3, fake-text.mp3
        # IMPORTANT EDGE CASE: Load a valid beat first, then upload corrupt.mp3 — does it wipe the previous good beat?!
        beat_input.set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(1500)
        had_beat_before = page.locator("button[aria-label='Expand playback and waveform dock'], button[aria-label*='Play' i]").count() > 0

        # 0-byte file
        beat_input.set_input_files(str(FIXTURES / "zero-byte.wav"))
        page.wait_for_timeout(600)
        zero_msg = "empty" in page.locator("body").inner_text().lower()

        # Corrupt MP3 over existing good beat
        beat_input.set_input_files(str(FIXTURES / "corrupt.mp3"))
        page.wait_for_timeout(1800)
        corrupt_body = page.locator("body").inner_text().lower()
        corrupt_msg = "could not be read" in corrupt_body
        # Check if previous good beat was wiped!
        wiped_prev_beat = "add a beat" in corrupt_body or "upload beat" in corrupt_body or page.locator("#blank-add-beat-label").count() > 0

        # Renamed plain text .mp3
        beat_input.set_input_files(str(FIXTURES / "fake-text.mp3"))
        page.wait_for_timeout(1500)
        fake_msg = "could not be read" in page.locator("body").inner_text().lower()

        record(
            "F3-BeatImport",
            "failure-zero-corrupt-faketext",
            bname,
            "FAIL" if wiped_prev_beat else ("PASS" if (zero_msg and corrupt_msg and fake_msg) else "WARN"),
            f"zero_rejected={zero_msg}, corrupt_rejected={corrupt_msg}, fake_rejected={fake_msg}, WIPED_PREVIOUS_GOOD_BEAT={wiped_prev_beat}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F3-BeatImport", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 4: Beat sectioning on 3 different beats + UI responsiveness during worker
    # =========================================================================
    try:
        beat_files = ["beat-120bpm-trap.wav", "beat-95bpm-boom.wav", "beat-140bpm-half.wav"]
        sec_summaries = []
        max_frame_gap_ms = 0
        for bf in beat_files:
            ctx = browser.new_context(**IPHONE_15)
            page = ctx.new_page()
            errs = attach_listeners(page)
            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song_from_home(page)

            # Instrument main-thread frame gaps during import + worker sectioning
            page.evaluate("""() => {
                window.__maxGap = 0;
                window.__lastT = performance.now();
                window.__stopRaf = false;
                function tick(t) {
                    const g = t - window.__lastT;
                    if (g > window.__maxGap) window.__maxGap = g;
                    window.__lastT = t;
                    if (!window.__stopRaf) requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            }""")
            page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / bf))
            # Wait up to 8s for worker analysis to settle
            page.wait_for_timeout(5500)
            gap = page.evaluate("() => { window.__stopRaf = true; return Math.round(window.__maxGap); }")
            if gap > max_frame_gap_ms:
                max_frame_gap_ms = gap
            sec_count = page.locator("textarea").count()
            header_txt = page.locator("header").inner_text().replace("\n", " ")
            sec_summaries.append(f"{bf}: sections={sec_count}, maxRafGap={gap}ms, hdr='{header_txt[:40]}'")
            ctx.close()

        record(
            "F4-BeatSectioning",
            "3-beats-worker-sectioning",
            bname,
            "PASS" if all("sections=0" not in s for s in sec_summaries) else "FAIL",
            " | ".join(sec_summaries) + f" (maxFrameGap={max_frame_gap_ms}ms)",
        )
    except Exception as ex:
        record("F4-BeatSectioning", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 5: Record a take over a beat -> stop, play back, take chip, timed lyrics popup, sync/offset
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("Riding through the city lights\nEverything is gonna be alright")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2000)

        # Mock /api/health + /api/transcribe-audio so we also see timed-lyrics popup populated!
        page.route("**/api/health", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "ok", "ai": True, "features": {"transcription": True, "arrangement": False, "suggestions": False, "embeddings": False}})))
        page.route("**/api/transcribe-audio", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"lines": [{"text": "Riding through the city lights", "startSec": 0.2, "endSec": 1.6}, {"text": "Everything is gonna be alright", "startSec": 1.8, "endSec": 3.4}]})))

        # Tap Record button in dock
        rec_btn = page.locator("button[aria-label*='Record' i]").first
        rec_btn.wait_for(state="visible", timeout=5000)
        rec_btn.click()
        # Wait through 1-bar count-in (2s at 120 BPM) + 3.5s recording
        page.wait_for_timeout(6000)
        stop_btn = page.locator("button[aria-label*='Stop' i]").first
        if stop_btn.count() > 0 and stop_btn.is_visible():
            stop_btn.click()
        page.wait_for_timeout(2500)

        # Look for take chip (aria-label containing 'Take ' and 'View timed lyrics')
        take_chip = page.locator("button[aria-label*='View timed lyrics']").first
        has_take = take_chip.count() > 0 and take_chip.is_visible()
        popup_ok = False
        if has_take:
            take_chip.click()
            page.wait_for_timeout(500)
            popup_txt = page.locator("body").inner_text()
            popup_ok = "Riding through the city lights" in popup_txt or "timed" in popup_txt.lower() or "take" in popup_txt.lower()

        # Check Audio and sync settings panel
        sync_btn = page.get_by_role("button", name="Audio and sync settings")
        sync_ok = False
        if sync_btn.count() > 0:
            if not sync_btn.first.is_visible():
                exp = page.get_by_role("button", name="Expand playback and waveform dock")
                if exp.count() > 0 and exp.first.is_visible():
                    exp.first.click()
                    page.wait_for_timeout(300)
            if sync_btn.first.is_visible():
                sync_btn.first.click()
                page.wait_for_timeout(300)
                sync_ok = "offset" in page.locator("body").inner_text().lower() or "sync" in page.locator("body").inner_text().lower() or "latency" in page.locator("body").inner_text().lower()

        record(
            "F5-RecordTake",
            "record-over-beat-chip-popup-sync",
            bname,
            "PASS" if (has_take and popup_ok) else "FAIL",
            f"take_chip={has_take}, timed_popup={popup_ok}, sync_panel={sync_ok}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F5-RecordTake", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 6: Transcription error degradation (429, 503, 500, offline mid-request, mic denied)
    # =========================================================================
    try:
        # 6a: Server 429 / 503 / 500 / network abort -> take MUST NOT BE LOST
        for code, err_body in [
            (429, {"error": "rate_limited", "message": "Too many requests."}),
            (503, {"error": "ai_unavailable", "message": "Not configured."}),
            (500, {"error": "internal", "message": "Boom"}),
            ("offline", None),
        ]:
            ctx = browser.new_context(**IPHONE_15, permissions=["microphone"])
            page = ctx.new_page()
            errs = attach_listeners(page)
            page.route("**/api/health", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "ok", "ai": True, "features": {"transcription": True, "arrangement": False, "suggestions": False, "embeddings": False}})))
            if code == "offline":
                page.route("**/api/transcribe-audio", lambda r: r.abort("internetdisconnected"))
            else:
                page.route("**/api/transcribe-audio", lambda r, c=code, b=err_body: r.fulfill(status=c, content_type="application/json", body=json.dumps(b)))

            page.goto(BASE, wait_until="domcontentloaded")
            skip_onboarding(page)
            open_new_song_from_home(page)
            # Record without beat (no count-in or short count-in)
            rec_btn = page.locator("button[aria-label*='Record' i], label[aria-labelledby='blank-record-label'], button[aria-labelledby='blank-record-label']").first
            rec_btn.click()
            page.wait_for_timeout(4500)
            stop_btn = page.locator("button[aria-label*='Stop' i]").first
            if stop_btn.count() > 0 and stop_btn.is_visible():
                stop_btn.click()
            page.wait_for_timeout(2000)
            take_kept = page.locator("button[aria-label*='View timed lyrics']").count() > 0
            body_txt = page.locator("body").inner_text()
            record(
                "F6-Transcription",
                f"degrade-{code}",
                bname,
                "PASS" if take_kept else "FAIL",
                f"take_preserved={take_kept}, page_alive={len(body_txt)>20}, console_errs={len(errs)}",
                errs,
            )
            ctx.close()

        # 6b: Mic permission denied
        ctx = browser.new_context(**IPHONE_15)  # no microphone permission granted
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.add_init_script("""() => {
            if (navigator.mediaDevices) {
                navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
            }
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)
        rec_btn = page.locator("button[aria-labelledby='blank-record-label'], button[aria-label*='Record' i]").first
        rec_btn.click()
        page.wait_for_timeout(1200)
        body_low = page.locator("body").inner_text().lower()
        mic_msg = ("mic" in body_low or "microphone" in body_low or "permission" in body_low or "denied" in body_low)
        record(
            "F6-Transcription",
            "mic-denied-graceful",
            bname,
            "PASS" if mic_msg else "FAIL",
            f"mic_error_shown={mic_msg}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F6-Transcription", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 7: Persistence (reload, hard reload, offline SW reload, IDB blocked, two tabs)
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("Persist me across reloads and offline")
        page.wait_for_timeout(1500)  # debounce save to IndexedDB

        # Wait for Service Worker registration
        sw_ready = page.evaluate("""async () => {
            if (!('serviceWorker' in navigator)) return false;
            const reg = await navigator.serviceWorker.ready;
            return Boolean(reg && reg.active);
        }""")

        # Normal reload
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(800)
        txt_reload = page.locator("body").inner_text()
        reloaded_ok = "Persist me across reloads" in txt_reload

        # Offline reload via SW
        ctx.set_offline(True)
        offline_ok = False
        try:
            page.reload(wait_until="domcontentloaded", timeout=10000)
            page.wait_for_timeout(1000)
            offline_ok = "Persist me across reloads" in page.locator("body").inner_text()
        except Exception as e:
            errs.append(f"offline_reload: {e}")
        ctx.set_offline(False)

        # Two tabs open at once: edit in tab 2, check if tab 1 clobbers it on edit
        page2 = ctx.new_page()
        page2.goto(BASE, wait_until="domcontentloaded")
        page2.wait_for_timeout(800)
        if page2.locator("textarea").count() == 0 and page2.get_by_test_id("card").count() > 0:
            page2.get_by_test_id("card").first.click()
            page2.wait_for_timeout(500)
        if page2.locator("textarea").count() > 0:
            page2.locator("textarea").first.fill("Tab 2 newer lyric edit")
            page2.wait_for_timeout(1500)
        # Now edit in Tab 1 (which still has old state!)
        if page.locator("textarea").count() > 0:
            page.locator("textarea").first.fill("Tab 1 stale edit overwrites tab 2")
            page.wait_for_timeout(1500)
        # Reload Tab 2 to see if Tab 2's edit was silently clobbered (last-write-wins with no BroadcastChannel/conflict detection)
        page2.reload(wait_until="domcontentloaded")
        page2.wait_for_timeout(800)
        t2_after = page2.locator("body").inner_text()
        clobbered = "Tab 2 newer lyric edit" not in t2_after

        record(
            "F7-Persistence",
            "reload-offline-sw-two-tabs",
            bname,
            "PASS" if (reloaded_ok and offline_ok and sw_ready) else "FAIL",
            f"sw_active={sw_ready}, reload_ok={reloaded_ok}, offline_reload_ok={offline_ok}, two_tab_silent_clobber={clobbered}, errs={len(errs)}",
            errs,
        )
        ctx.close()

        # IndexedDB blocked (private mode simulation)
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.add_init_script("""() => {
            Object.defineProperty(window, 'indexedDB', {
                get() { throw new DOMException('IndexedDB disabled', 'SecurityError'); }
            });
        }""")
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_timeout(1000)
        idb_alive = len(page.locator("body").inner_text().strip()) > 10
        # Try skipping onboarding and typing a lyric
        skip_onboarding(page)
        can_use = False
        if page.get_by_role("button", name="Add").count() > 0 and page.get_by_role("button", name="Add").is_visible():
            open_new_song_from_home(page)
            page.locator("textarea").first.fill("Private mode lyric")
            page.wait_for_timeout(1000)
            can_use = "Private mode lyric" in page.locator("textarea").first.input_value()
        body_idb = page.locator("body").inner_text().lower()
        warns_user = "save" in body_idb or "storage" in body_idb or "private" in body_idb
        record(
            "F7-Persistence",
            "indexeddb-blocked-private-mode",
            bname,
            "PASS" if (idb_alive and can_use) else "FAIL",
            f"renders={idb_alive}, can_type={can_use}, warns_user_save_failed={warns_user}, console_errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F7-Persistence", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 8: Backup / export / restore (roundtrip + corrupt/negative-size/prototype-pollution backup) + Share
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15, accept_downloads=True)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("Backup roundtrip unique lyric 98765")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2000)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(600)

        # Open Menu -> Back up everything
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        with page.expect_download(timeout=10000) as dl_info:
            page.get_by_role("button", name="Back up everything").click()
        dl = dl_info.value
        backup_path = FIXTURES / "exported-roundtrip.lyriqbackup"
        dl.save_as(str(backup_path))
        bk_size = backup_path.stat().st_size

        # Wipe site data in a fresh context and restore!
        ctx.close()
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        # Hidden backup input is the last input[type=file] without accept attribute in MindHome
        bk_input = page.locator("input[type='file']:not([accept])").first
        bk_input.set_input_files(str(backup_path))
        page.wait_for_timeout(1500)
        restored_home = page.locator("body").inner_text()
        restored_ok = "Backup roundtrip unique lyric" in restored_home or page.get_by_test_id("card").count() > 0 or page.get_by_test_id("pile").count() > 0
        # Open restored song and verify exact lyric + beat survived
        lyric_exact = False
        beat_survived = False
        if page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("pile").first.click()
            page.wait_for_timeout(400)
        if page.get_by_test_id("card").count() > 0:
            page.get_by_test_id("card").first.click()
            page.wait_for_timeout(800)
            if page.locator("textarea").count() > 0:
                lyric_exact = "Backup roundtrip unique lyric 98765" in page.locator("textarea").first.input_value()
            beat_survived = page.locator("button[aria-label*='Play' i]").count() > 0

        record(
            "F8-BackupRestore",
            "export-wipe-restore-roundtrip",
            bname,
            "PASS" if (bk_size > 700_000 and lyric_exact and beat_survived) else "FAIL",
            f"backup_bytes={bk_size}, restored_home={restored_ok}, lyric_exact={lyric_exact}, beat_survived={beat_survived}, errs={len(errs)}",
            errs,
        )

        # Edge/Failure: Corrupt backup, truncated backup, malformed blobs (non-array & negative size)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        bk_input = page.locator("input[type='file']:not([accept])").first

        # 1) Corrupt garbage file
        bk_input.set_input_files(str(FIXTURES / "corrupt.mp3"))
        page.wait_for_timeout(600)
        corrupt_bk_msg = "not a lyriq backup" in page.locator("body").inner_text().lower()

        # 2) Malformed backup with header.blobs = "not-an-array" (tests unhandled TypeError!)
        bad_blobs_path = FIXTURES / "bad-blobs.lyriqbackup"
        make_synthetic_backup(
            bad_blobs_path,
            {"format": "lyriq-backup", "version": 1, "exportedAt": 1, "workspace": {"version": 1, "activeSessionId": "s1", "sessions": [], "savedAt": 1}, "blobs": "oops"},
            [],
        )
        bk_input.set_input_files(str(bad_blobs_path))
        page.wait_for_timeout(600)
        bad_blobs_txt = page.locator("body").inner_text().lower()

        # 3) Malformed backup with negative blob size (-100)
        neg_blob_path = FIXTURES / "neg-blob.lyriqbackup"
        make_synthetic_backup(
            neg_blob_path,
            {"format": "lyriq-backup", "version": 1, "exportedAt": 1, "workspace": {"version": 1, "activeSessionId": "x1", "sessions": [{"id": "x1", "title": "NegTest", "isCustomTitle": True, "updatedAt": "now", "updatedAtTimestamp": 1, "bpm": 120, "sections": [{"id": "sec1", "type": "verse", "repetitions": 1, "isLooping": False, "text": "hello", "voiceNotes": []}], "importedBeat": None}], "savedAt": 1}, "blobs": [{"key": "beat:1", "type": "text/html", "size": -100}]},
            [],
        )
        bk_input.set_input_files(str(neg_blob_path))
        page.wait_for_timeout(600)
        neg_accepted = "NegTest" in page.locator("body").inner_text()

        record(
            "F8-BackupRestore",
            "corrupt-and-malformed-backups",
            bname,
            "FAIL" if neg_accepted else ("PASS" if corrupt_bk_msg else "WARN"),
            f"corrupt_rejected={corrupt_bk_msg}, neg_blob_size_accepted={neg_accepted}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F8-BackupRestore", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 9: Delete song -> Undo toast -> really gone
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("Song to delete and undo")
        page.wait_for_timeout(600)
        page.get_by_role("button", name="Back to Library").click()
        page.wait_for_timeout(500)
        # Switch to grid view if in piles view
        if page.get_by_test_id("pile").count() > 0:
            page.get_by_test_id("layout-toggle").click()
            page.wait_for_timeout(300)
        more_btn = page.get_by_role("button", name="More").first
        more_btn.click()
        page.wait_for_timeout(350)
        # Share song check while ItemSheet is open
        share_visible = page.locator("button:has-text('Share')").count() > 0
        # Delete
        page.locator("button:has-text('Delete')").first.click()
        page.wait_for_timeout(400)
        # Check Undo toast
        undo_toast = page.get_by_role("button", name="Undo")
        has_undo_toast = undo_toast.count() > 0 and undo_toast.is_visible()
        if has_undo_toast:
            undo_toast.click()
            page.wait_for_timeout(400)
        restored_after_undo = "Song to delete and undo" in page.locator("body").inner_text()
        # Delete again and do NOT click Undo -> reload -> verify gone
        page.get_by_role("button", name="More").first.click()
        page.wait_for_timeout(300)
        page.locator("button:has-text('Delete')").first.click()
        page.wait_for_timeout(1200)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(700)
        really_gone = "Song to delete and undo" not in page.locator("body").inner_text()
        record(
            "F9-DeleteUndo",
            "delete-song-undo-and-confirm-gone",
            bname,
            "PASS" if (has_undo_toast and restored_after_undo and really_gone) else "FAIL",
            f"share_btn={share_visible}, undo_toast={has_undo_toast}, restored_after_undo={restored_after_undo}, really_gone_after_reload={really_gone}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F9-DeleteUndo", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 10: Settings/themes/fonts, rhymes, karaoke, /player, /privacy, 404, /classic & /mission-control redirects
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        skip_onboarding(page)

        # Settings -> theme/font switch
        page.get_by_role("button", name="Menu").click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Settings").click()
        page.wait_for_timeout(400)
        settings_dlg = page.get_by_role("dialog", name="Look settings").is_visible()
        # Click another theme option if present
        theme_before = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        theme_btns = page.get_by_role("dialog", name="Look settings").locator("button")
        if theme_btns.count() > 2:
            theme_btns.nth(2).click()
            page.wait_for_timeout(300)
        theme_after = page.evaluate("() => document.documentElement.getAttribute('data-theme') || 'default'")
        page.get_by_role("button", name="Close").first.click()
        page.wait_for_timeout(300)

        # Editor -> rhymes + karaoke
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("I walk in the night\nChasing the bright light\nHolding on tight")
        page.wait_for_timeout(400)
        # Look for Rhyme / Karaoke buttons in toolbar or dock
        karaoke_btn = page.locator("button[aria-label*='Karaoke' i], button:has-text('Karaoke'), button[title*='Karaoke' i]").first
        karaoke_ok = False
        if karaoke_btn.count() > 0 and karaoke_btn.is_visible():
            karaoke_btn.click()
            page.wait_for_timeout(500)
            karaoke_ok = "Chasing the bright light" in page.locator("body").inner_text()
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)

        # Routes: /privacy, /player, 404, /classic, /mission-control
        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        privacy_ok = "Privacy and terms" in page.locator("body").inner_text()

        page.goto(f"{BASE}/player", wait_until="domcontentloaded")
        page.wait_for_timeout(1200)
        player_ok = len(page.locator("body").inner_text().strip()) > 5

        resp_404 = page.goto(f"{BASE}/this-route-does-not-exist-404", wait_until="domcontentloaded")
        status_404 = resp_404.status if resp_404 else 0
        body_404 = page.locator("body").inner_text()
        has_custom_404_home_link = page.locator("a[href='/']").count() > 0

        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        classic_redirected = page.url.rstrip("/") == BASE

        page.goto(f"{BASE}/mission-control", wait_until="domcontentloaded")
        mc_redirected = page.url.rstrip("/") == BASE

        record(
            "F10-RoutesAndSettings",
            "settings-themes-karaoke-routes-redirects",
            bname,
            "PASS" if (settings_dlg and privacy_ok and player_ok and status_404 == 404 and classic_redirected and mc_redirected) else "WARN",
            f"settings={settings_dlg}, theme={theme_before}->{theme_after}, karaoke={karaoke_ok}, privacy={privacy_ok}, player={player_ok}, 404={status_404} (homeLink={has_custom_404_home_link}), classic_redir={classic_redirected}, mc_redir={mc_redirected}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F10-RoutesAndSettings", "exception", bname, "FAIL", str(ex))

    # =========================================================================
    # FLOW 11: Service worker update & cache eviction check
    # =========================================================================
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_timeout(1000)

        # Simulate an old cache 'lyriq-shell-v1' + 'lyriq-assets-v1' existing before SW activates,
        # and verify sw.js code / caches populated
        sw_info = page.evaluate("""async () => {
            const regs = await navigator.serviceWorker.getRegistrations();
            const keys = await caches.keys();
            const shellKeys = [];
            for (const k of keys) {
                const c = await caches.open(k);
                const reqs = await c.keys();
                shellKeys.push({ cache: k, urls: reqs.map(r => new URL(r.url).pathname) });
            }
            return { regCount: regs.length, activeState: regs[0]?.active?.state, caches: shellKeys };
        }""")
        # Check if /api/health was ever cached (must NOT be!)
        api_cached = any(
            any(u.startswith("/api/") for u in c["urls"])
            for c in sw_info.get("caches", [])
        )
        # Simulate version bump: intercept /sw.js with VERSION='v3' and trigger reg.update()
        sw_src = (Path(__file__).parents[2] / "public" / "sw.js").read_text()
        sw_v3 = sw_src.replace("const VERSION = 'v2';", "const VERSION = 'v3';")
        page.route("**/sw.js", lambda r: r.fulfill(status=200, content_type="application/javascript", body=sw_v3))
        update_res = page.evaluate("""async () => {
            const reg = await navigator.serviceWorker.ready;
            await reg.update();
            await new Promise(r => setTimeout(r, 1200));
            return await caches.keys();
        }""")
        old_dropped = ("lyriq-shell-v2" not in update_res) and ("lyriq-assets-v2" not in update_res) and ("lyriq-shell-v3" in update_res)

        record(
            "F11-ServiceWorker",
            "cache-hygiene-and-version-bump",
            bname,
            "PASS" if (not api_cached and old_dropped) else "FAIL",
            f"active={sw_info.get('activeState')}, api_cached={api_cached}, old_v2_dropped_on_v3={old_dropped}, caches_after={update_res}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("F11-ServiceWorker", "exception", bname, "FAIL", str(ex))

    browser.close()


def run_webkit_suite(pw):
    """WebKit stand-in for Safari iPhone 15 (NOT a real iPhone — noted in report)."""
    bname = "webkit"
    browser = pw.webkit.launch(headless=True)
    try:
        ctx = browser.new_context(**IPHONE_15)
        page = ctx.new_page()
        errs = attach_listeners(page)
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_timeout(900)

        # Flow 1: Onboarding -> Skip -> Empty Home
        gs_vis = page.get_by_role("button", name="Get started").is_visible()
        skip_onboarding(page)
        empty_vis = page.get_by_test_id("empty-home").is_visible()
        record(
            "F1-Onboarding",
            "webkit-clean-profile",
            bname,
            "PASS" if (gs_vis and empty_vis and not errs) else "FAIL",
            f"get_started={gs_vis}, empty_home={empty_vis}, errs={len(errs)}",
            errs,
        )

        # Flow 2 + 3 + 7: Create song, type lyrics, import WAV + MP3, reload persistence
        open_new_song_from_home(page)
        page.locator("textarea").first.fill("WebKit Safari stand-in lyric test")
        page.locator("#lyriq-beat-file-input").set_input_files(str(FIXTURES / "beat-short.wav"))
        page.wait_for_timeout(2000)
        wav_ok = "could not be read" not in page.locator("body").inner_text().lower()
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(900)
        persisted = "WebKit Safari stand-in lyric test" in page.locator("body").inner_text()
        record(
            "F2-F3-F7-WebKit",
            "create-import-wav-reload",
            bname,
            "PASS" if (wav_ok and persisted and not errs) else "FAIL",
            f"wav_ok={wav_ok}, persisted={persisted}, errs={len(errs)}",
            errs,
        )

        # Flow 10: Routes on WebKit
        page.goto(f"{BASE}/classic", wait_until="domcontentloaded")
        classic_ok = page.url.rstrip("/") == BASE
        page.goto(f"{BASE}/privacy", wait_until="domcontentloaded")
        priv_ok = "Privacy and terms" in page.locator("body").inner_text()
        record(
            "F10-Routes",
            "webkit-classic-redirect-and-privacy",
            bname,
            "PASS" if (classic_ok and priv_ok and not errs) else "FAIL",
            f"classic_redir={classic_ok}, privacy={priv_ok}, errs={len(errs)}",
            errs,
        )
        ctx.close()
    except Exception as ex:
        record("WebKit-Suite", "exception", bname, "FAIL", str(ex))
    browser.close()


def main():
    with sync_playwright() as pw:
        run_chromium_suite(pw)
        run_webkit_suite(pw)

    OUT_JSON.write_text(json.dumps(results, indent=2))
    passed = sum(1 for r in results if r["status"] == "PASS")
    warned = sum(1 for r in results if r["status"] == "WARN")
    failed = sum(1 for r in results if r["status"] == "FAIL")
    print(f"\n=== PHASE 1 SUMMARY: {passed} PASS, {warned} WARN, {failed} FAIL (total {len(results)}) ===")


if __name__ == "__main__":
    main()
