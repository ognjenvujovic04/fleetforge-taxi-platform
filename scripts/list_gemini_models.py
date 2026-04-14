#!/usr/bin/env python3
"""List Gemini models available for the provided API key."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch and print available Gemini models from v1beta ListModels."
    )
    parser.add_argument(
        "--api-key",
        default="",
        help="Gemini API key. If omitted, GEMINI_API_KEY env var is used.",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Show all models (default: only models supporting generateContent).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print full JSON response.",
    )
    return parser.parse_args()


def fetch_models(api_key: str) -> dict:
    query = urllib.parse.urlencode({"key": api_key})
    url = f"https://generativelanguage.googleapis.com/v1beta/models?{query}"
    request = urllib.request.Request(url, method="GET")

    with urllib.request.urlopen(request, timeout=60) as response:
        body = response.read().decode("utf-8", errors="replace")
    return json.loads(body)


def print_model_table(data: dict, show_all: bool) -> None:
    models = data.get("models", [])
    if not models:
        print("No models returned.")
        return

    printed = 0
    for model in models:
        name = model.get("name", "")
        methods = model.get("supportedGenerationMethods", []) or []

        if not show_all and "generateContent" not in methods:
            continue

        printed += 1
        method_list = ", ".join(methods) if methods else "-"
        print(f"- {name}")
        print(f"  methods: {method_list}")

    if printed == 0 and not show_all:
        print("No models with generateContent support were returned.")


def main() -> int:
    args = parse_args()
    api_key = args.api_key.strip() or os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("Missing API key. Use --api-key or set GEMINI_API_KEY.", file=sys.stderr)
        return 1

    try:
        data = fetch_models(api_key)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        print(f"HTTP {exc.code} error:\n{body}", file=sys.stderr)
        return 1
    except urllib.error.URLError as exc:
        print(f"Network error: {exc.reason}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as exc:
        print(f"Invalid JSON response: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(data, indent=2, ensure_ascii=False))
        return 0

    print_model_table(data, show_all=args.all)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
