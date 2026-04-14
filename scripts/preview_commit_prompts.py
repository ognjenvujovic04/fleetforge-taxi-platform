#!/usr/bin/env python3
"""Interactive prompt preview generator from extracted commit JSON data."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

ANSI_RESET = "\033[0m"
ANSI_GREEN = "\033[32m"
ANSI_RED = "\033[31m"
ANSI_YELLOW = "\033[33m"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Load commit context JSON, print raw commit data and generated prompt, "
            "then navigate with n (next) or e (exit)."
        )
    )
    parser.add_argument(
        "--dataset",
        default="analysis_outputs/commit_context_last_non_merge.json",
        help="Path to input JSON dataset file.",
    )
    parser.add_argument(
        "--template",
        default="prompt_templates/gemini_commit_message_prompt.txt",
        help="Path to prompt template file.",
    )
    return parser.parse_args()


def load_json(path: Path) -> list[dict[str, Any]]:
    content = path.read_text(encoding="utf-8")
    data = json.loads(content)
    if not isinstance(data, list):
        raise ValueError(f"Expected a JSON array in {path}")
    return data


def load_template(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def format_commit_for_template(commit: dict[str, Any]) -> dict[str, str]:
    diff_stat = commit.get("diff_stat", {})
    diff_stat_raw = diff_stat.get("raw", "")
    if not diff_stat_raw:
        parts = [
            f"files_changed={diff_stat.get('files_changed', 0)}",
            f"insertions={diff_stat.get('insertions', 0)}",
            f"deletions={diff_stat.get('deletions', 0)}",
        ]
        diff_stat_raw = ", ".join(parts)

    return {
        "sha": str(commit.get("sha", "")),
        "branch_name": str(commit.get("branch_name", "")),
        "ticket_id": str(commit.get("ticket_id", "")),
        "diff_stat_raw": diff_stat_raw,
        "changed_file_paths": json.dumps(commit.get("changed_file_paths", []), indent=2),
        "style_memory_last_5_messages": json.dumps(
            commit.get("style_memory_last_5_messages", []), indent=2
        ),
        "line_by_line_diff": str(commit.get("line_by_line_diff", "")),
    }


def render_prompt(template_text: str, commit: dict[str, Any]) -> str:
    context = format_commit_for_template(commit)
    return template_text.format(**context)


def colorize_prompt_text(prompt: str) -> str:
    lines = prompt.splitlines()
    colored_lines: list[str] = []
    in_template_instructions = True
    in_diff_block = False

    for line in lines:
        if line.startswith("Context:"):
            in_template_instructions = False

        if line.startswith("Line-by-line Diff"):
            in_diff_block = True
            colored_lines.append(line)
            continue

        if in_template_instructions and line.strip():
            colored_lines.append(f"{ANSI_YELLOW}{line}{ANSI_RESET}")
            continue

        if in_diff_block:
            if line.startswith("+") and not line.startswith("+++"):
                colored_lines.append(f"{ANSI_GREEN}{line}{ANSI_RESET}")
                continue
            if line.startswith("-") and not line.startswith("---"):
                colored_lines.append(f"{ANSI_RED}{line}{ANSI_RESET}")
                continue

        colored_lines.append(line)

    return "\n".join(colored_lines)


def print_separator() -> None:
    print("\n" + "=" * 80)


def print_commit_and_prompt(
    commits: list[dict[str, Any]], template_text: str, index: int
) -> None:
    commit = commits[index]
    print_separator()
    print(f"COMMIT {index + 1}/{len(commits)}")
    print_separator()
    print("RAW COMMIT DATA:")
    print(json.dumps(commit, indent=2, ensure_ascii=False))
    print_separator()
    print("GENERATED PROMPT:")
    rendered_prompt = render_prompt(template_text, commit)
    print(colorize_prompt_text(rendered_prompt))
    print_separator()


def interactive_loop(commits: list[dict[str, Any]], template_text: str) -> None:
    if not commits:
        print("Dataset is empty.")
        return

    index = 0
    while index < len(commits):
        print_commit_and_prompt(commits, template_text, index)

        if index == len(commits) - 1:
            print("Reached last commit. Type 'e' to exit.")

        command = input("Command [n=next, e=exit]: ").strip().lower()
        if command == "e":
            print("Exiting.")
            return
        if command == "n":
            if index < len(commits) - 1:
                index += 1
            else:
                print("Already at the last commit.")
            continue

        print("Unknown command. Use 'n' for next or 'e' for exit.")


def main() -> None:
    args = parse_args()
    repo_root = Path(__file__).resolve().parent.parent
    dataset_path = (repo_root / args.dataset).resolve()
    template_path = (repo_root / args.template).resolve()

    commits = load_json(dataset_path)
    template_text = load_template(template_path)
    interactive_loop(commits, template_text)


if __name__ == "__main__":
    main()
