import csv
import functools
import io
import os
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = (ROOT / "ai_sales_desk.html").read_text(encoding="utf-8")
HOOK = """
window.inspectDesk = { state, todayIsoStr, addDaysIso, parseBudget, budgetKind, exactPriceLine,
  checkSingleLeadReply, replyIssues, fitReply, safeFollowUp, parseImport,
  importBrandVoiceJsonText, importPlaybookJsonText, parseCsvRows, callGemini,
  runBrandVoiceFunctionalTests, runPlaybookFunctionalTests };
"""


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class SalesDeskTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=ROOT))
        cls.host = f"http://127.0.0.1:{cls.httpd.server_port}"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.playwright = sync_playwright().start()
        options = {"channel": os.environ["HSL_BROWSER_CHANNEL"]} if "HSL_BROWSER_CHANNEL" in os.environ else {}
        cls.browser = cls.playwright.chromium.launch(**options)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1440, "height": 1050}, reduced_motion="reduce")
        self.errors = []
        self.external = []
        self.page = self.context.new_page()
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.context.route("**/*", self.block_external)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])
        self.assertEqual(self.external, [])

    def block_external(self, route):
        if route.request.url.startswith(self.host + "/"):
            route.continue_()
        else:
            self.external.append(route.request.url)
            route.abort()

    def open_app(self, hook=False, live=False):
        if hook or live:
            html = APP.replace("      init();", HOOK + "\n      init();")
            if live:
                html = html.replace('name="hsl-runtime" content="demo"', 'name="hsl-runtime" content="live"')
            self.page.route("**/ai_sales_desk.html", lambda route: route.fulfill(content_type="text/html", body=html))
        self.page.goto(self.host + "/ai_sales_desk.html")
        expect(self.page.locator("#topRunBtn")).to_be_enabled()

    def run_fixture(self):
        self.page.locator("#loadSampleBtn").click()
        self.page.locator("#topRunBtn").click()
        expect(self.page.locator("#topAgentCount")).to_have_text("9 of 9 agents", ignore_case=True, timeout=15000)

    def nav(self, page_name):
        self.page.locator(f'[data-page="{page_name}"]').click()
        expect(self.page.locator("#page-" + page_name)).to_be_visible()

    def test_nine_agents_and_donut_without_external_requests(self):
        self.open_app(hook=True)
        self.run_fixture()
        self.assertEqual(self.page.evaluate("inspectDesk.state.agents.map(a => a.status)"), ["DONE"] * 9)
        for name, count in (("Hot", 5), ("Warm", 1), ("Cold", 2)):
            expect(self.page.locator("#count" + name)).to_have_text(str(count))
        expect(self.page.locator("#statPipeline")).to_have_text("Rs 3.58 Cr sale · Rs 38,000/mo rent")
        self.nav("insights")
        chart = self.page.locator("#chartDonut svg")
        expect(chart).to_have_attribute("aria-label", "Temperature distribution, 5 hot, 1 warm, 2 cold")
        ratios = chart.locator("circle[stroke-dasharray]").evaluate_all("""rings => rings.map(r => {
          const [arc, gap] = r.getAttribute('stroke-dasharray').split(' ').map(Number);
          return [arc / (arc + gap), getComputedStyle(r).animationName];
        })""")
        self.assertEqual(ratios, [[0.625, "none"], [0.125, "none"], [0.25, "none"]])
        summary = self.page.evaluate("""inspectDesk.state.leads.map(l => [
          l.score, l.temp, l.priceLine, l.language, l.followUp?.map(t => t.day_offset),
          l.matchedPlaybookTitle, l.reply
        ])""")
        self.assertEqual(summary[0][:2], [85, "HOT"])
        self.assertIn("65 to 85 lakh", summary[0][2])
        self.assertEqual(summary[3][3], "Punjabi")
        self.assertEqual(summary[0][4], [1, 3, 7, 15])
        self.assertEqual(summary[6][4], [2, 5, 12, 30])
        self.assertTrue(summary[6][5])
        self.assertTrue(summary[2][6].startswith("Subject:"))
        self.assertEqual(self.page.locator('a[href^="https://wa.me/"],a[href^="https://calendar.google.com"],a[href^="mailto:"]').count(), 0)

    def test_checker_operation_and_correction_revalidation(self):
        self.open_app(hook=True)
        self.run_fixture()
        result = self.page.evaluate("""async () => {
          const d = inspectDesk, lead = d.state.leads[0];
          lead.reply = 'We guarantee possession on Friday.';
          const first = await d.checkSingleLeadReply(lead);
          const interim = [first.checker_result, lead.checkerVerdict, d.state.ledger.at(-1).status, lead.reply];
          const second = await d.checkSingleLeadReply(lead);
          return [interim, second.checker_result, lead.checkerVerdict];
        }""")
        self.assertEqual(result[0][:3], ["FAIL", "pending", "DONE"])
        self.assertNotIn("guarantee", result[0][3])
        self.assertEqual(result[1:], ["PASS", "pass"])

    def test_word_limits_budgets_truth_file_and_kolkata_dates(self):
        self.open_app(hook=True)
        result = self.page.evaluate("""() => {
          const d = inspectDesk;
          return {
            budgets: ['buy for 1.35 crore', 'rent budget ₹24,000', 'rent 14k/month', '2 BHK browsing'].map(d.parseBudget),
            kinds: ['sale 1 lakh', 'monthly rental', 'budget 29k'].map(d.budgetKind),
            wordIssues: d.replyIssues('x '.repeat(61), 'WhatsApp'),
            longWords: d.fitReply('word '.repeat(140), 'Email').trim().split(/\\s+/).length,
            title: d.fitReply('word '.repeat(140), 'Email').startsWith('Subject: Property enquiry\\n'),
            prices: [d.exactPriceLine('2 BHK sale 65 to 85 lakh'), d.exactPriceLine('Available today for 1 lakh')],
            localDate: d.todayIsoStr(new Date('2026-12-10T19:00:00Z')),
            nextDate: d.addDaysIso(2, '2026-12-31'),
            safeDate: d.safeFollowUp('Your visit from Thursday, 3 December is confirmed.', 'English', 0)
          };
        }""")
        self.assertEqual(result["budgets"], [13500000, 24000, 14000, 0])
        self.assertEqual(result["kinds"], ["sale", "rental", "unknown"])
        self.assertEqual(result["wordIssues"], ["Word limit exceeded"])
        self.assertEqual(result["longWords"], 120)
        self.assertTrue(result["title"])
        self.assertEqual(result["prices"], ["2 BHK sale 65 to 85 lakh", ""])
        self.assertEqual(result["localDate"], "2026-12-11")
        self.assertEqual(result["nextDate"], "2027-01-02")
        self.assertIn("fresh conversation", result["safeDate"])

    def test_csv_formula_protection_and_safe_rendering(self):
        self.open_app()
        self.page.locator("#inputCsv").set_input_files({
            "name": "synthetic.csv", "mimeType": "text/csv",
            "buffer": b'Name,Phone,Channel,Message\n"=2+2",DEMO-A,WhatsApp,"<img src=x onerror=alert(1)>, plain text"\n'
        })
        expect(self.page.locator(".lead-name")).to_have_text("=2+2")
        self.page.locator(".lead-card").focus()
        self.page.keyboard.press("Enter")
        expect(self.page.locator("#drawerBody")).to_contain_text("<img src=x onerror=alert(1)>")
        self.assertEqual(self.page.locator("#drawerBody img").count(), 0)
        self.page.keyboard.press("Escape")
        with self.page.expect_download() as download:
            self.page.locator("#exportCsvBtn").click()
        rows = list(csv.reader(io.StringIO(download.value.path().read_text(encoding="utf-8"))))
        self.assertEqual(rows[1][0], "'=2+2")

    def test_embedded_brand_voice_and_playbook_checks(self):
        self.open_app(hook=True)
        self.nav("truth")
        for function, id, total in (
            ("runBrandVoiceFunctionalTests", "#bvTestSummary", 29),
            ("runPlaybookFunctionalTests", "#pbTestSummary", 20),
        ):
            self.page.evaluate(f"inspectDesk.{function}()")
            message = self.page.locator(id).inner_text()
            print(message)
            self.assertRegex(message, rf"{total}\s*(?:/|OF)\s*{total}")
        self.assertTrue(self.page.evaluate("""() => {
          try { inspectDesk.parseImport('{"__proto__": {"bad": true}}'); return false; }
          catch { return true; }
        }"""))

    def test_responsive_theme_and_showcase_calculator(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.open_app()
        self.run_fixture()
        for name in ("pipeline", "insights", "connections", "truth", "upgrades", "desk"):
            self.nav(name)
            self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        self.page.locator("#themePreference").select_option("light")
        self.page.reload()
        expect(self.page.locator("html")).to_have_attribute("data-theme", "light")
        expect(self.page.locator("#themePreference")).to_have_value("light")
        self.page.locator("#themePreference").select_option("system")
        expect(self.page.locator("html")).to_have_attribute("data-theme", "light")
        self.page.goto(self.host + "/docs/")
        expect(self.page.locator("#estimate")).to_contain_text("4.7 hours saved")
        self.page.locator("#assisted").fill("15")
        expect(self.page.locator("#estimate")).to_contain_text("2 additional hours")
        self.page.get_by_role("link", name="Open offline synthetic demo").click()
        expect(self.page.locator("#runtimeMode")).to_have_text("Offline synthetic demo", ignore_case=True)

    def test_mocked_live_failure_is_bounded_and_recoverable(self):
        attempts = []
        self.page.route("**/api/generate", lambda route: (attempts.append(route.request.url), route.fulfill(
            status=502, json={"error": {"message": "Mock upstream failure"}}
        )))
        self.open_app(hook=True, live=True)
        self.page.on("dialog", lambda dialog: dialog.accept("test-only-token"))
        self.page.locator("#liveAccess").click()
        self.page.locator("#loadSampleBtn").click()
        self.page.locator("#topRunBtn").click()
        expect(self.page.locator("#topRunBtn")).to_be_enabled(timeout=12000)
        self.assertEqual(len(attempts), 3)
        self.assertEqual(self.page.evaluate("inspectDesk.state.agents[0].status"), "FAILED")
        self.nav("pipeline")
        expect(self.page.locator("#retryBar")).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
