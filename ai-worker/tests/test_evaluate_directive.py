import csv
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.evaluate_directive import evaluate


def _row(key: str, text: str = "미등록문구", **labels: str) -> dict[str, str]:
    row = {
        "id": key,
        "game": "PUBG",
        "lang": "ko",
        "text": text,
        "text_label": "",
        "audio_label": "",
        "video_label": "",
        "human_label": "0",
        "review_status": "일반",
        "note": "공개하지 않는 메모",
        "candidate": "1",
    }
    row.update(labels)
    return row


def _write(path: Path, rows: list[dict[str, str]]) -> None:
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def _cli(source: Path, output: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "scripts.evaluate_directive", str(source), str(output)],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=10,
    )


def test_텍스트와_최종_판정의_분모를_분리하고_원문을_남기지_않는다(tmp_path: Path) -> None:
    source, output = tmp_path / "source.csv", tmp_path / "result.csv"
    rows = [
        _row("old", "수류탄 날아온다"),
        _row("hold", human_label="", review_status="판단 보류"),
        _row("skip", human_label="", review_status="미검수"),
        _row("excluded", human_label="", review_status="오류·제외", video_label="x"),
        _row("partial", "수류탄", human_label="", review_status="미검수", text_label="1"),
        _row("final", text_label="0", video_label="1", human_label="1", review_status="긴급"),
        _row("voice", "수류탄 들어왔다", text_label="1", audio_label="?", video_label="0"),
    ]
    _write(source, rows)
    original = source.read_bytes()
    result = _cli(source, output)
    assert result.returncode == 0
    assert "텍스트 3건 · 긴급 일치 1 · 일반 일치 1 · 놓침 1 · 오탐 0" in result.stdout
    assert "최종 3건 · 긴급 일치 0 · 일반 일치 0 · 놓침 1 · 오탐 2" in result.stdout
    with output.open(encoding="utf-8-sig", newline="") as stream:
        records = {row["id"]: row for row in csv.DictReader(stream)}
    assert set(records) == {"old", "hold", "partial", "final", "voice"}
    assert records["partial"]["classification"] == "UNCERTAIN"
    assert records["partial"]["is_urgent"] == "0"
    assert all(
        r["rule_id"] and r["reason_code"] and float(r["duration_ms"]) >= 0 for r in records.values()
    )
    contents = output.read_text(encoding="utf-8-sig") + result.stdout + result.stderr
    assert not any(r["text"] in contents or r["note"] in contents for r in rows)
    assert "candidate" not in contents
    assert source.read_bytes() == original


def test_미일치한_일반만_순서와_무관하게_십퍼센트_올림_표본으로_남긴다(tmp_path: Path) -> None:
    source = tmp_path / "source.csv"
    rows = [_row(f"n{i}") for i in range(11)] + [_row("item", "수류탄 하나 남았어")]
    _write(source, rows)
    results = evaluate(source)
    chosen = {r["id"] for r in results if r["sampled_no_match"] == "1"}
    assert len(chosen) == 2
    assert "item" not in chosen
    assert all(r["classification"] == "NORMAL" for r in results)
    assert sum(r["rule_id"] == "NO_MATCH" for r in results) == 11
    _write(source, rows[::-1])
    assert {r["id"] for r in evaluate(source) if r["sampled_no_match"] == "1"} == chosen


@pytest.mark.parametrize(
    "extra",
    [_row("same"), _row("b", text_label="2"), _row("c", video_label="1"), _row("d", text="")],
)
def test_잘못된_검수_입력을_거부하고_정상_파일로_다시_실행한다(
    tmp_path: Path, extra: dict[str, str]
) -> None:
    source, output = tmp_path / "source.csv", tmp_path / "result.csv"
    _write(source, [_row("same"), extra])
    result = _cli(source, output)
    assert result.returncode != 0 and not output.exists()
    assert "미등록문구" not in result.stderr
    _write(source, [_row("same")])
    assert _cli(source, output).returncode == 0


def test_입력과_같은_경로에_결과를_덮어쓰지_않는다(tmp_path: Path) -> None:
    source = tmp_path / "input.csv"
    _write(source, [_row("check")])
    original = source.read_bytes()
    assert _cli(source, source).returncode != 0
    assert source.read_bytes() == original


@pytest.mark.parametrize("delta", [-1, 1])
def test_열_수가_맞지_않은_검수표는_일부만_출력하지_않는다(tmp_path: Path, delta: int) -> None:
    source, output = tmp_path / "bad.csv", tmp_path / "result.csv"
    row = _row("malformed")
    values = list(row.values())
    with source.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(row.keys())
        writer.writerow(_row("good").values())
        writer.writerow(values[:-1] if delta < 0 else [*values, "추가열"])
    result = _cli(source, output)
    assert result.returncode != 0 and not output.exists()
    assert "미등록문구" not in result.stderr and "추가열" not in result.stderr
