"""python3 -B -m unittest -v test_handoff (오프라인, Python 3.10+)"""
import json
from dataclasses import asdict
from pathlib import Path
import unittest

from handoff import (
    Previous, Turn, VoiceState, accept_chunk, decide_directive,
    decide_fallback, decide_voice, group_listeners, may_play_original, priority_key, route_text,
)

ROOT = Path(__file__).resolve().parent
EX = json.loads((ROOT / "examples.json").read_text(encoding="utf-8"))
API = json.loads((ROOT / "openapi.json").read_text(encoding="utf-8"))
F = EX["flow"]


def run_decision(case):
    p = case["previous"]
    previous = Previous(Turn(**p["turn"]), p["pending"], p["is_instruction"]) if p else None
    current = Turn(**case["current"])
    return current, decide_directive(current, previous)


def state(**override):
    flags = F["voice_state"] | override
    flags["ready_ids"] = tuple(flags["ready_ids"]) if flags["ready_ids"] is not None else None
    return VoiceState(**flags)


class HandoffTest(unittest.TestCase):
    def test_directives(self):
        for case in EX["directives"]:
            with self.subTest(case=case["name"]):
                current, value = run_decision(case)
                self.assertEqual(asdict(value), case["expected"])
                self.assertEqual(value.is_cancel, value.cancel_target_id is not None)
                self.assertNotEqual(value.cancel_target_id, current.utterance_id)

    def test_sound_route(self):
        for case in EX["directives"]:
            current, value = run_decision(case)
            with self.subTest(case=case["name"]):
                self.assertEqual(route_text(current, value), value.action)
                expected = "original" if case["name"] == "의성어 단독" else value.action
                self.assertEqual(route_text(current, value, sound_enabled=True), expected)

    def test_fanout(self):
        self.assertEqual(group_listeners("p_1", "ko", F["listeners"]), F["expected_groups"])
        self.assertEqual(group_listeners("p_1", "ko", []), {})

    def test_voice_choice(self):
        for case in EX["voice_cases"]:
            with self.subTest(case=case["name"]):
                plan = decide_voice(state(**case["override"]))
                self.assertEqual(plan.mode, case["expected"])
                self.assertEqual(plan.voice_sample_id is not None, plan.mode == "clone")
                self.assertEqual(plan.allow_default_retry, plan.mode == "clone")
                self.assertEqual(plan.default_voice_id is None, plan.mode == "stop")

    def test_fallback(self):
        base = EX["fallback"]["base"]
        for case in EX["fallback"]["cases"]:
            with self.subTest(case=case["name"]):
                self.assertEqual(decide_fallback(decide_voice(state()), **(base | case["override"])),
                                 case["expected"])
        self.assertIsNone(decide_fallback(decide_voice(state(ready_ids=[])), **base))

    def test_stage_handoff(self):
        self.assertEqual(asdict(decide_voice(state())), F["voice_plan"])
        sample = next(c for c in EX["directives"] if c["name"] == "게임 긴급 예문")
        self.assertEqual(asdict(run_decision(sample)[1]), F["directive"])
        self.assertFalse(F["stt_result"]["is_urgent"])
        self.assertTrue(F["directive"]["is_urgent"])
        for key in ("translation_request", "translation_result", "tts_request", "tts_result"):
            for field in ("participant_id", "utterance_id"):
                self.assertEqual(F[key][field], F["stt_result"][field])
            for flag in ("is_urgent", "is_cancel"):
                self.assertEqual(F[key][flag], F["directive"][flag])
            self.assertNotIn("cancel_target_id", F[key])
        self.assertEqual(F["stt_result"]["text"], F["translation_request"]["text"])
        self.assertEqual(F["tts_request"]["text"], F["translation_result"]["text"])
        self.assertEqual(F["voice_plan"]["voice_sample_id"], F["tts_request"]["voice_sample_id"])

    def test_repository_shapes(self):
        for key in ("stt_request", "stt_result", "translation_request", "translation_result",
                    "tts_request", "tts_result"):
            path = "stages/" + key.replace("_", ".")
            if key == "tts_request":
                path = "stages/tts.clone.request"
            self.assertEqual(set(F[key]), set(EX["repository_examples"][path]), key)

    def test_urgent_precedes_pending(self):
        jobs = [(False, 16), (True, 18), (True, 17), (False, 15)]
        order = sorted(jobs, key=lambda job: priority_key(*job))
        self.assertEqual([n for _, n in order], [17, 18, 15, 16])

    def test_listener_guard(self):
        base = dict(active=True, cancelled=False, expected_epoch="w1", epoch="w1",
                    expected_sid="s1", listener_sid="s1", next_chunk=2, chunk=2)
        self.assertTrue(accept_chunk(**base))
        for override in (dict(active=False), dict(cancelled=True), dict(epoch="old"),
                         dict(listener_sid="other"), dict(chunk=1), dict(chunk=3)):
            with self.subTest(override=override):
                self.assertFalse(accept_chunk(**(base | override)))

    def test_original_guard(self):
        base = dict(allowed=True, already_heard=False, expired=False, cancelled=False, emitted_bytes=0)
        self.assertTrue(may_play_original(**base))
        for override in (dict(allowed=False), dict(already_heard=True), dict(expired=True),
                         dict(cancelled=True), dict(emitted_bytes=960)):
            self.assertFalse(may_play_original(**(base | override)))

    def test_no_worker_data_in_gpu3(self):
        for key in ("base", "custom"):
            item = EX["provider_samples"][key]
            self.assertEqual(item["input"], F["translation_result"]["text"])
            self.assertTrue(("voice" in item) ^ ("ref_audio" in item))
            self.assertFalse(set(item) & {"f0", "rms", "speaking_rate", "worker_token",
                                          "voice_sample_id", "participant_id", "is_cancel"})
        self.assertIs(EX["provider_samples"]["base"]["x_vector_only_mode"], True)

    def test_api_local_refs(self):
        def visit(value):
            if isinstance(value, list):
                for child in value:
                    visit(child)
            if isinstance(value, dict):
                if "$ref" in value:
                    d = API
                    self.assertTrue(value["$ref"].startswith("#/"))
                    for part in value["$ref"].split("/")[1:]:
                        d = d[part]
                    self.assertIsInstance(d, dict)
                for child in value.values():
                    visit(child)
        visit(API)
        self.assertEqual(set(API["paths"]), {"/internal/voice-clones/check",
                                             "/internal/voice-clones/reference",
                                             "/internal/ai-events"})
        self.assertEqual(API["security"], [{"workerToken": []}])


if __name__ == "__main__":
    unittest.main()
