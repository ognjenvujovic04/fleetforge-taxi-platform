#!/usr/bin/env python3
"""Interactive prompt preview generator from extracted commit JSON data."""

from __future__ import annotations

import argparse
import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ANSI_RESET = "\033[0m"
ANSI_GREEN = "\033[32m"
ANSI_RED = "\033[31m"
ANSI_YELLOW = "\033[33m"
ANSI_MAGENTA = "\033[35m"
ANSI_CYAN = "\033[36m"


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
    parser.add_argument(
        "--model",
        default="",
        help="Model name for selected provider (optional).",
    )
    parser.add_argument(
        "--provider",
        choices=["gemini", "groq"],
        default="",
        help="Provider to use. If omitted, script asks interactively.",
    )
    parser.add_argument(
        "--api-key",
        default="",
        help="Provider API key. If omitted, provider env var is used.",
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


def generate_commit_message_with_gemini(prompt: str, model: str, api_key: str) -> str:
    if not api_key:
        return "[GEMINI SKIPPED] Missing API key. Set GEMINI_API_KEY or pass --api-key."

    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.2,
            "topP": 0.9,
            "maxOutputTokens": 180,
        },
    }

    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        return f"[GEMINI ERROR] HTTP {exc.code}: {body}"
    except urllib.error.URLError as exc:
        return f"[GEMINI ERROR] Network error: {exc.reason}"
    except TimeoutError:
        return "[GEMINI ERROR] Request timed out."

    try:
        data = json.loads(raw)
        candidates = data.get("candidates", [])
        if not candidates:
            return f"[GEMINI ERROR] No candidates in response: {raw}"
        parts = candidates[0].get("content", {}).get("parts", [])
        text = "".join(part.get("text", "") for part in parts if isinstance(part, dict)).strip()
        return text or "[GEMINI ERROR] Empty response text."
    except (json.JSONDecodeError, KeyError, TypeError) as exc:
        return f"[GEMINI ERROR] Invalid response parsing: {exc}"


def generate_commit_message_with_groq(prompt: str, model: str, api_key: str) -> str:
    if not api_key:
        return "[GROQ SKIPPED] Missing API key. Set GROQ_API_KEY or pass --api-key."

    url = "https://api.groq.com/openai/v1/chat/completions"
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.2,
        "top_p": 0.9,
        "max_tokens": 180,
    }

    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
            "User-Agent": "git-context-scrapter/1.0 (python urllib)",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        if exc.code == 403 and "1010" in body:
            return (
                "[GROQ ERROR] HTTP 403 (Cloudflare 1010 access denied). "
                "Likely network/IP or region block. Try another network (mobile hotspot/VPN), "
                "verify your Groq account is active, and test with curl from same machine.\n"
                f"Raw response: {body}"
            )
        return f"[GROQ ERROR] HTTP {exc.code}: {body}"
    except urllib.error.URLError as exc:
        return f"[GROQ ERROR] Network error: {exc.reason}"
    except TimeoutError:
        return "[GROQ ERROR] Request timed out."

    try:
        data = json.loads(raw)
        choices = data.get("choices", [])
        if not choices:
            return f"[GROQ ERROR] No choices in response: {raw}"
        text = choices[0].get("message", {}).get("content", "").strip()
        return text or "[GROQ ERROR] Empty response text."
    except (json.JSONDecodeError, KeyError, TypeError) as exc:
        return f"[GROQ ERROR] Invalid response parsing: {exc}"


def choose_provider(explicit_provider: str) -> str:
    if explicit_provider:
        return explicit_provider

    while True:
        choice = input("Choose provider [g=gemini, r=groq]: ").strip().lower()
        if choice in {"g", "gemini"}:
            return "gemini"
        if choice in {"r", "groq"}:
            return "groq"
        print("Unknown choice. Enter 'g' for Gemini or 'r' for Groq.")


def print_commit_and_prompt(
    commits: list[dict[str, Any]],
    template_text: str,
    index: int,
    provider: str,
    model: str,
    api_key: str,
) -> None:
    commit = commits[index]
    rendered_prompt = render_prompt(template_text, commit)
    if provider == "gemini":
        generated = generate_commit_message_with_gemini(
            rendered_prompt, model=model, api_key=api_key
        )
        generated_label = "GEMINI GENERATED COMMIT MESSAGE:"
    else:
        generated = generate_commit_message_with_groq(rendered_prompt, model=model, api_key=api_key)
        generated_label = "GROQ GENERATED COMMIT MESSAGE:"
    actual = str(commit.get("commit_message", ""))

    print_separator()
    print(f"COMMIT {index + 1}/{len(commits)}")
    print_separator()
    print("RAW COMMIT DATA:")
    print(json.dumps(commit, indent=2, ensure_ascii=False))
    print_separator()
    print("GENERATED PROMPT:")
    print(colorize_prompt_text(rendered_prompt))
    print_separator()
    print(f"{ANSI_MAGENTA}{generated_label}{ANSI_RESET}")
    print(f"{ANSI_MAGENTA}{generated}{ANSI_RESET}")
    print_separator()
    print(f"{ANSI_CYAN}ACTUAL COMMIT MESSAGE:{ANSI_RESET}")
    print(f"{ANSI_CYAN}{actual}{ANSI_RESET}")
    print_separator()


def interactive_loop(
    commits: list[dict[str, Any]],
    template_text: str,
    provider: str,
    model: str,
    api_key: str,
) -> None:
    if not commits:
        print("Dataset is empty.")
        return

    index = 0
    while index < len(commits):
        print_commit_and_prompt(
            commits, template_text, index, provider=provider, model=model, api_key=api_key
        )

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
    provider = choose_provider(args.provider)
    if provider == "gemini":
        api_key = args.api_key.strip() or os.getenv("GEMINI_API_KEY", "").strip()
        model = args.model if args.model else "gemini-flash-lite-latest"
    else:
        api_key = args.api_key.strip() or os.getenv("GROQ_API_KEY", "").strip()
        model = args.model if args.model else "llama-3.3-70b-versatile"

    commits = load_json(dataset_path)
    template_text = load_template(template_path)
    interactive_loop(
        commits,
        template_text,
        provider=provider,
        model=model,
        api_key=api_key,
    )


if __name__ == "__main__":
    main()
