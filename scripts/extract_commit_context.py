#!/usr/bin/env python3
"""Extract commit context data for prompt evaluation datasets."""

from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
from pathlib import Path
from typing import Any


def run_git(repo: Path, args: list[str]) -> str:
    result = subprocess.run(
        ["git", *args],
        cwd=repo,
        text=True,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=True,
    )
    return result.stdout or ""


def get_current_branch(repo: Path) -> str:
    return run_git(repo, ["rev-parse", "--abbrev-ref", "HEAD"]).strip()


def parse_ticket_id(branch: str, message: str) -> str:
    # Supports common ticket patterns like ABC-123, PROJ_42, or #123
    patterns = [
        r"\b[A-Z][A-Z0-9]+[-_]\d+\b",
        r"#\d+\b",
    ]
    haystack = f"{branch} {message}"
    for pattern in patterns:
        match = re.search(pattern, haystack)
        if match:
            return match.group(0)
    return ""


def get_commit_shas(repo: Path, limit: int) -> list[str]:
    output = run_git(repo, ["log", "--no-merges", f"-n{limit}", "--format=%H"])
    return [line.strip() for line in output.splitlines() if line.strip()]


def get_recent_messages(repo: Path, sha: str, count: int = 5) -> list[str]:
    output = run_git(
        repo,
        ["log", "--no-merges", f"--skip=1", f"-n{count}", "--format=%s", sha],
    )
    return [line.strip() for line in output.splitlines() if line.strip()]


def get_changed_files(repo: Path, sha: str) -> list[str]:
    output = run_git(repo, ["show", "--name-only", "--format=", sha])
    return [line.strip() for line in output.splitlines() if line.strip()]


def get_diff_stat(repo: Path, sha: str) -> dict[str, Any]:
    output = run_git(repo, ["show", "--shortstat", "--format=", sha])
    line = next((ln.strip() for ln in output.splitlines() if ln.strip()), "")

    stats = {"files_changed": 0, "insertions": 0, "deletions": 0, "raw": line}
    if not line:
        return stats

    file_match = re.search(r"(\d+)\s+files?\s+changed", line)
    insert_match = re.search(r"(\d+)\s+insertions?\(\+\)", line)
    delete_match = re.search(r"(\d+)\s+deletions?\(-\)", line)

    if file_match:
        stats["files_changed"] = int(file_match.group(1))
    if insert_match:
        stats["insertions"] = int(insert_match.group(1))
    if delete_match:
        stats["deletions"] = int(delete_match.group(1))
    return stats


def get_commit_message(repo: Path, sha: str) -> str:
    return run_git(repo, ["show", "-s", "--format=%s", sha]).strip()


def get_line_by_line_diff(repo: Path, sha: str, max_chars: int | None = None) -> str:
    # Unified patch (line-level changes) for commit vs its parent.
    # --no-color keeps output clean for JSON/CSV usage.
    patch = run_git(repo, ["show", "--format=", "--no-color", sha])
    if max_chars is not None and max_chars > 0 and len(patch) > max_chars:
        return patch[:max_chars] + "\n\n[TRUNCATED]"
    return patch


def build_dataset(repo: Path, limit: int, max_diff_chars: int | None) -> list[dict[str, Any]]:
    branch = get_current_branch(repo)
    shas = get_commit_shas(repo, limit=limit)
    rows: list[dict[str, Any]] = []

    for sha in shas:
        subject = get_commit_message(repo, sha)
        rows.append(
            {
                "sha": sha,
                "branch_name": branch,
                "ticket_id": parse_ticket_id(branch, subject),
                "commit_message": subject,
                "diff_stat": get_diff_stat(repo, sha),
                "changed_file_paths": get_changed_files(repo, sha),
                "line_by_line_diff": get_line_by_line_diff(repo, sha, max_chars=max_diff_chars),
                "style_memory_last_5_messages": get_recent_messages(repo, sha, count=5),
            }
        )
    return rows


def write_json(data: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2), encoding="utf-8")


def write_csv(data: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "sha",
        "branch_name",
        "ticket_id",
        "commit_message",
        "files_changed",
        "insertions",
        "deletions",
        "diff_stat_raw",
        "changed_file_paths",
        "line_by_line_diff",
        "style_memory_last_5_messages",
    ]

    with path.open("w", newline="", encoding="utf-8") as csvfile:
        writer = csv.DictWriter(csvfile, fieldnames=fieldnames)
        writer.writeheader()
        for row in data:
            stat = row["diff_stat"]
            writer.writerow(
                {
                    "sha": row["sha"],
                    "branch_name": row["branch_name"],
                    "ticket_id": row["ticket_id"],
                    "commit_message": row["commit_message"],
                    "files_changed": stat["files_changed"],
                    "insertions": stat["insertions"],
                    "deletions": stat["deletions"],
                    "diff_stat_raw": stat["raw"],
                    "changed_file_paths": json.dumps(row["changed_file_paths"], ensure_ascii=False),
                    "line_by_line_diff": row["line_by_line_diff"],
                    "style_memory_last_5_messages": json.dumps(
                        row["style_memory_last_5_messages"], ensure_ascii=False
                    ),
                }
            )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extract last N non-merge commits with diff/stat and context."
    )
    parser.add_argument("--limit", type=int, default=50, help="Number of commits to extract.")
    parser.add_argument(
        "--output-dir",
        default="analysis_outputs",
        help="Directory to write output files into.",
    )
    parser.add_argument(
        "--max-diff-chars",
        type=int,
        default=50000,
        help="Maximum characters of unified diff per commit (0 = no limit).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    repo = Path(__file__).resolve().parent.parent
    out_dir = repo / args.output_dir

    max_diff_chars = None if args.max_diff_chars == 0 else args.max_diff_chars
    data = build_dataset(repo, limit=args.limit, max_diff_chars=max_diff_chars)
    write_json(data, out_dir / "commit_context_last_non_merge.json")
    write_csv(data, out_dir / "commit_context_last_non_merge.csv")

    print(f"Extracted {len(data)} commits (excluding merges).")
    print(f"JSON: {out_dir / 'commit_context_last_non_merge.json'}")
    print(f"CSV:  {out_dir / 'commit_context_last_non_merge.csv'}")


if __name__ == "__main__":
    main()
