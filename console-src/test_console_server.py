"""Meaningful, offline contract and safety checks; no OpenAI network traffic."""
import io
import json
from pathlib import Path
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

import console_server as server


SOURCE = Path(__file__).resolve().parent.parent / "dashboard"


def good_answer(evidence="portfolio"):
    insights = [
        {"title": "Selection policy", "meaning": "The submitted planner uses a cost-aware heuristic.", "evidence_ids": ["policy"]},
        {"title": "Business meaning", "meaning": "Contact capacity is used while synthetic money remains.", "evidence_ids": ["portfolio", "limits"]},
    ] + [{"title": "Recorded campaign %s" % idx, "meaning": "Use the recorded campaign evidence.",
                 "evidence_ids": ["campaign:%s" % idx, evidence]} for idx in range(1, 11)]
    return {"headline": "A recorded plan with explicit tradeoffs", "summary": "Synthetic modeled results need validation.",
            "insights": insights,
            "cautions": ["The synthetic run does not establish realized profit."],
            "next_actions": ["Validate the allocation in a controlled future pilot."], "answer": "Review the evidence."}


def provider_response(answer=None, status="completed"):
    body = {"status": status, "output": [{"type": "message", "content": [
        {"type": "output_text", "text": json.dumps(answer or good_answer())}]}]}
    return io.BytesIO(json.dumps(body).encode())


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        shutil.copyfile(SOURCE / "replay-data.json", self.root / "replay-data.json")
        (self.root / "index.html").write_text("<h1>Console</h1>")
        self.calls = []

    def tearDown(self):
        self.temp.cleanup()

    def opener(self, request, timeout):
        self.calls.append((request, timeout))
        return provider_response()

    def service(self, **kw):
        return server.ExplanationService(self.root, api_key="test-private-key", opener=self.opener, **kw)

    def test_api_contract_server_owned_evidence_and_cache_without_key(self):
        service = self.service()
        payload = {"scope": "portfolio", "campaign_id": None, "question": "Why these ten?"}
        first = service.explain(payload)
        self.assertFalse(first["meta"]["cached"])
        self.assertTrue(first["meta"]["saved_for_demo"])
        request, timeout = self.calls[0]
        body = json.loads(request.data)
        self.assertFalse(body["store"])
        self.assertEqual(body["text"]["format"]["type"], "json_schema")
        self.assertTrue(body["text"]["format"]["strict"])
        self.assertEqual(body["reasoning"], {"effort": "low"})
        self.assertEqual(body["max_output_tokens"], 8000)
        self.assertEqual(request.full_url, "https://api.openai.com/v1/responses")
        self.assertEqual(timeout, server.API_TIMEOUT)
        context = json.loads(body["input"][0]["content"])
        portfolio = next(e["facts"] for e in context["evidence"] if e["id"] == "portfolio")
        self.assertEqual(portfolio["net_gain_rounded"], 5301006)
        cache_files = list((self.root / ".llm-cache").glob("*.json"))
        self.assertEqual(len(cache_files), 1)
        self.assertNotIn("test-private-key", cache_files[0].read_text())
        offline = server.ExplanationService(self.root, api_key="", opener=self.opener)
        second = offline.explain(payload)
        self.assertTrue(second["meta"]["cached"])
        self.assertEqual(first["meta"]["generated_at"], second["meta"]["generated_at"])
        self.assertEqual(len(self.calls), 1)
        with self.assertRaises(server.ServiceError) as exc:
            offline.explain({"scope": "campaign", "campaign_id": 2})
        self.assertEqual(exc.exception.code, "key_not_configured")

    def test_request_validation_prevents_client_facts_and_bad_ids(self):
        for payload in [{"facts": {"net": 1}}, {"scope": "campaign", "campaign_id": True},
                        {"scope": "campaign", "campaign_id": 11}, {"scope": "portfolio", "campaign_id": 1},
                        {"question": "x" * 1501}, {"question": "bad\x00"}, []]:
            with self.subTest(payload=repr(payload)[:100]), self.assertRaises(server.ServiceError):
                self.service().explain(payload)
        self.assertEqual(self.calls, [])

    def test_unsupported_evidence_and_incomplete_outputs_not_saved(self):
        for answer, status in [(good_answer("imaginary:999"), "completed"), (good_answer(), "incomplete")]:
            service = self.service()
            service.opener = lambda *_a, **_kw: provider_response(answer, status)
            with self.assertRaises(server.ServiceError) as exc:
                service.explain({})
            self.assertEqual(exc.exception.status, 502)
            self.assertFalse(service.inflight)
            self.assertFalse((self.root / ".llm-cache").exists())

    def test_provider_errors_are_sanitized_and_key_not_echoed(self):
        service = self.service()
        def failed(*_a, **_kw):
            raise urllib.error.HTTPError("https://example.test", 401, "test-private-key", {}, None)
        service.opener = failed
        with self.assertRaises(server.ServiceError) as exc:
            service.explain({})
        self.assertEqual(exc.exception.code, "authentication_failed")
        self.assertNotIn("test-private-key", str(exc.exception))

    def test_cache_invalidated_by_model_data_question_and_tampering(self):
        service = self.service()
        original = service.explain({})
        self.assertNotEqual(service.cache_key(server.checked_request({"question": "another"})), original["meta"]["context_hash"])
        changed_model = self.service(model="different-model")
        self.assertNotEqual(changed_model.cache_key(server.checked_request({})), original["meta"]["context_hash"])
        old_policy = server.POLICY
        try:
            server.POLICY = {**old_policy, "review_method": "A newly reviewed policy"}
            self.assertNotEqual(service.cache_key(server.checked_request({})), original["meta"]["context_hash"])
        finally:
            server.POLICY = old_policy
        path = next((self.root / ".llm-cache").glob("*.json"))
        content = json.loads(path.read_text())
        content["request"] = {"scope": "campaign", "campaign_id": 1, "question": ""}
        path.write_text(json.dumps(content))
        service.explain({})
        self.assertEqual(len(self.calls), 2)

    def test_busy_and_rate_limits(self):
        service = self.service(clock=lambda: 50)
        service.inflight = True
        with self.assertRaises(server.ServiceError) as exc:
            service.explain({})
        self.assertEqual(exc.exception.code, "busy")
        service.inflight = False
        service.recent_calls.extend([1] * 6)
        with self.assertRaises(server.ServiceError) as exc:
            service.explain({})
        self.assertEqual(exc.exception.code, "rate_limited")

    def test_all_campaign_evidence_coverage(self):
        context, registry = self.service().facts(server.checked_request({}))
        self.assertEqual(len(registry), 35)
        self.assertEqual(registry["campaign:2"]["facts"]["direct_tested_source_tariffs"], ["tariff_13"])
        self.assertEqual(registry["campaign:5"]["facts"]["direct_pilot_indices"], [])
        self.assertEqual(registry["campaign:10"]["facts"]["scored"]["contacts"], 2871)
        self.assertIn("model-based channel", server.INSTRUCTIONS)
        self.assertIn("not select", server.INSTRUCTIONS.lower())

    def test_default_portfolio_requires_all_ten_campaigns(self):
        answer = good_answer()
        answer["insights"] = answer["insights"][:9]
        service = self.service()
        service.opener = lambda *_a, **_kw: provider_response(answer)
        with self.assertRaises(server.ServiceError) as exc:
            service.explain({})
        self.assertEqual(exc.exception.code, "incomplete_campaign_coverage")
        self.assertFalse((self.root / ".llm-cache").exists())

    def test_focused_response_must_cite_selected_campaign(self):
        answer = good_answer()
        answer["insights"] = answer["insights"][:1]
        service = self.service()
        service.opener = lambda *_a, **_kw: provider_response(answer)
        with self.assertRaises(server.ServiceError) as exc:
            service.explain({"scope": "campaign", "campaign_id": 2})
        self.assertEqual(exc.exception.code, "incomplete_campaign_coverage")

    def test_reasoning_configuration_and_empty_question_answer(self):
        service = self.service()
        self.assertEqual(service.explain({})["explanation"]["answer"], "")
        self.assertEqual(service.model_request_options(), {"reasoning": {"effort": "low"}})
        self.assertEqual(self.service(model="gpt-5.4").model_request_options(), {"reasoning": {"effort": "low"}})
        alternate = self.service(model="gpt-4.1-mini")
        self.assertEqual(alternate.model_request_options(), {})
        alternate.explain({"question": "Explain resources"})
        self.assertNotIn("reasoning", json.loads(self.calls[-1][0].data))


class HttpTests(ServiceTests):
    def setUp(self):
        super().setUp()
        service = self.service()
        self.httpd = server.ConsoleServer(0, service)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base = "http://127.0.0.1:%s" % self.httpd.server_address[1]
        self.opener_http = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=3)
        super().tearDown()

    def fetch(self, path, body=None, headers=None):
        request = urllib.request.Request(self.base + path, data=body, headers=headers or {})
        try:
            response = self.opener_http.open(request, timeout=3)
        except urllib.error.HTTPError as exc:
            response = exc
        with response:
            return response.status, response.read(), response.headers

    def test_status_does_not_reveal_key_and_static_allowlist(self):
        code, raw, headers = self.fetch("/api/status")
        self.assertEqual(code, 200)
        self.assertEqual(set(json.loads(raw)), {"configured", "model"})
        self.assertNotIn(b"test-private-key", raw)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(self.fetch("/")[0], 200)
        for path in ["/.env", "/console_server.py", "/.llm-cache/x.json", "/../replay-data.json", "/%2e%2e/replay-data.json"]:
            self.assertEqual(self.fetch(path)[0], 404, path)
        (self.root / "console-plan.jpg").symlink_to(self.root / "index.html")
        self.assertEqual(self.fetch("/console-plan.jpg")[0], 404)

    def test_cross_origin_host_payload_and_content_type_rejected(self):
        body = b'{"scope":"portfolio"}'
        good_headers = {"Content-Type": "application/json", "Origin": self.base}
        self.assertEqual(self.fetch("/api/explain", body, good_headers)[0], 200)
        for origin in ["https://evil.example", "null", ""]:
            headers = {"Content-Type": "application/json", "Origin": origin}
            self.assertEqual(self.fetch("/api/explain", body, headers)[0], 403)
        self.assertEqual(self.fetch("/api/status", headers={"Host": "evil.example"})[0], 403)
        self.assertEqual(self.fetch("/api/explain", body, {"Origin": self.base})[0], 415)
        self.assertEqual(self.fetch("/api/explain", b"x" * 8193, good_headers)[0], 413)
        self.assertEqual(self.fetch("/api/explain", b"bad json", good_headers)[0], 400)


if __name__ == "__main__":
    unittest.main()
