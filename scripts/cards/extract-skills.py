"""Offline helper: extract raw Skills text from Washington ZC, Pariz, and AOTD sheets
to help seed and audit src/data/cards/skills.ts.

Run from webapp/:
  python scripts/cards/extract-skills.py
"""
from __future__ import annotations

import os
from pathlib import Path
import fitz

REPO_ROOT = Path(__file__).resolve().parents[2]
RULE_DIR = Path(os.environ.get("ZC_RULEBOOKS_DIR", str(REPO_ROOT.parent / "rulebooks")))
BLANK_DIR = Path(os.environ.get("ZC_BLANK_CARDS_DIR", str(REPO_ROOT.parent / "blank_cards")))


def dump_section(label: str, path: Path, pages: list[int]) -> None:
    print(f"\n================ {label} ================")
    if not path.exists():
        print(f"MISSING: {path}")
        return
    doc = fitz.open(str(path))
    for p in pages:
        if 1 <= p <= len(doc):
            print(f"\n--- page {p} ---")
            print(doc[p - 1].get_text())
    doc.close()


def main() -> int:
    dump_section("WASHINGTON ZC", RULE_DIR / "rulebook-zombicide-Washington-ZC.pdf", [31, 32])
    dump_section("PARIZ", RULE_DIR / "ZCD016-Pariz-Rulebook.pdf", [35, 36])
    dump_section("AOTD PAGE 1", BLANK_DIR / "aotd_characters_2ndEd_page1.pdf", [1])
    dump_section("AOTD PAGE 2", BLANK_DIR / "aotd_characters_2ndEd_page2.pdf", [1])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
