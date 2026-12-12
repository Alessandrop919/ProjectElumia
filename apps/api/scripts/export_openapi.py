"""Deterministically export FastAPI's OpenAPI 3.1 schema without requiring .env."""

import argparse
import json
import sys
from pathlib import Path

from api.main import app

DEFAULT_OUTPUT_PATH = (
    Path(__file__).resolve().parents[3] / "packages" / "api-client" / "openapi.json"
)


def render_openapi_json() -> str:
    """Serialize the application's OpenAPI schema deterministically."""
    return json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Export FastAPI OpenAPI schema deterministically."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT_PATH,
        help="Destination path for openapi.json (default: packages/api-client/openapi.json).",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify that the target file matches the generated schema without writing.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    output_path: Path = args.output
    rendered = render_openapi_json()

    if args.check:
        if not output_path.exists():
            print(f"OpenAPI schema file not found: {output_path}", file=sys.stderr)
            return 1
        existing = output_path.read_text(encoding="utf-8")
        if existing != rendered:
            print(f"OpenAPI schema drift detected in: {output_path}", file=sys.stderr)
            return 1
        return 0

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(rendered, encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
