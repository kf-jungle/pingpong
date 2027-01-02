"""단계별 검수 CSV의 판정 참여분을 평가한다. 발화 원문은 결과에 쓰지 않는다."""

import argparse
import csv
import random
import re
from collections import Counter
from pathlib import Path
from time import perf_counter_ns

from interpretation.directive import classify_urgency

STAGES = ("text_label", "audio_label", "video_label")
REVIEW = ("id", "game", "lang", *STAGES, "human_label", "review_status")
OUTPUT = (
    *REVIEW,
    "classification",
    "is_urgent",
    "rule_id",
    "reason_code",
    "duration_ms",
    "sampled_no_match",
)
FINAL_LABEL = {"긴급": "1", "일반": "0", "판단 보류": "", "오류·제외": "", "미검수": ""}


def evaluate(source: Path) -> list[dict[str, str]]:
    results = []
    seen = set()
    with source.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        fields = reader.fieldnames or []
        if len(set(fields)) != len(fields) or not {*REVIEW, "text"} <= set(fields):
            raise ValueError("검수 CSV의 필수 열이 없거나 열 이름이 중복됩니다.")
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"{reader.line_num}행의 열 수가 다릅니다.")
            key = row["id"]
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", key) or key in seen:
                raise ValueError(f"{reader.line_num}행의 ID가 잘못되었거나 중복됩니다.")
            seen.add(key)
            status = row["review_status"]
            labels = [row[field] for field in STAGES]
            if (
                FINAL_LABEL.get(status) != row["human_label"]
                or not set(labels) <= {"", "0", "1", "?", "x"}
                or (row["video_label"] in {"0", "1"} and row["video_label"] != row["human_label"])
            ):
                raise ValueError(f"{reader.line_num}행의 검수 상태와 라벨을 확인하세요.")
            if status == "오류·제외" or "x" in labels or (status == "미검수" and not any(labels)):
                continue
            row["game"] = row["game"].lower()
            row["lang"] = row["lang"].lower()
            if (
                row["game"] not in {"pubg", "valorant"}
                or row["lang"] not in {"ko", "en"}
                or not row["text"].strip()
            ):
                raise ValueError(f"{reader.line_num}행의 게임, 언어, 원문을 확인하세요.")
            start = perf_counter_ns()
            decision = classify_urgency(row["text"], game=row["game"], source_lang=row["lang"])
            elapsed_ms = (perf_counter_ns() - start) / 1_000_000
            results.append(
                {
                    **{field: row[field] for field in REVIEW},
                    "classification": decision.classification,
                    "is_urgent": str(int(decision.is_urgent)),
                    "rule_id": decision.rule_id,
                    "reason_code": decision.reason_code,
                    "duration_ms": f"{elapsed_ms:.6f}",
                }
            )
    if not results:
        raise ValueError("평가할 판정이 없습니다.")

    # 검수 목록의 정렬 순서가 바뀌어도 같은 표본을 다시 찾을 수 있게 한다.
    pool = sorted(r["id"] for r in results if r["rule_id"] == "NO_MATCH")
    sample = set(random.Random(43).sample(pool, (len(pool) + 9) // 10))
    for result in results:
        result["sampled_no_match"] = "1" if result["id"] in sample else "0"
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="영상 검수 CSV")
    parser.add_argument("output", type=Path, help="새 평가 CSV 경로 (덮어쓰기 금지)")
    args = parser.parse_args()
    try:
        results = evaluate(args.source)
        with args.output.open("x", encoding="utf-8-sig", newline="") as out:
            writer = csv.DictWriter(out, fieldnames=OUTPUT)
            writer.writeheader()
            writer.writerows(results)
    except FileExistsError:
        parser.error("출력 파일이 이미 있습니다. 새 경로를 지정하세요.")
    except UnicodeError:
        parser.error("UTF-8 검수 CSV를 지정하세요.")
    except (OSError, csv.Error):
        parser.error("CSV 형식과 파일 접근 권한을 확인하세요.")
    except ValueError as exc:
        parser.error(str(exc))

    counts = Counter(r["classification"] for r in results)
    print(
        f"평가 {len(results)}건 · 긴급 {counts['URGENT']} · 일반 {counts['NORMAL']} · "
        f"애매 {counts['UNCERTAIN']}"
    )
    for label, title in (("text_label", "텍스트"), ("human_label", "최종")):
        pairs = Counter((r[label], r["is_urgent"]) for r in results if r[label] in {"0", "1"})
        print(
            f"{title} {pairs.total()}건 · 긴급 일치 {pairs['1', '1']} · 일반 일치 "
            f"{pairs['0', '0']} · 놓침 {pairs['1', '0']} · 오탐 {pairs['0', '1']}"
        )


if __name__ == "__main__":
    main()
