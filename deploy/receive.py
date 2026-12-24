#!/usr/bin/env python3
"""Receive a single edition over stdin. SSH must force this command."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile


def receive(root):
    raw = sys.stdin.buffer.read(32_000_001)
    if len(raw) > 32_000_000:
        raise ValueError("Oversized document")
    request = json.loads(raw)
    slug = request["id"]
    if not re.fullmatch(r"[a-f0-9-]{36}", slug):
        raise ValueError("Invalid story ID")
    directory = root / slug
    if directory.is_symlink():
        raise ValueError("Invalid story directory")
    page = directory / "index.html"
    if request["operation"] == "withdraw":
        page.unlink(missing_ok=True)
        return "removed"
    html = request["html"].encode("utf-8")
    if request["operation"] != "publish" or not html.startswith(b"<!doctype html>"):
        raise ValueError("Invalid edition")
    digest = hashlib.sha256(html).hexdigest()
    if digest != request["digest"]:
        raise ValueError("Checksum mismatch")
    directory.mkdir(mode=0o750, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=directory, delete=False) as tmp:
        try:
            tmp.write(html)
            tmp.flush()
            os.fchmod(tmp.fileno(), 0o640)
            os.fsync(tmp.fileno())
            tmp.close()
            os.replace(tmp.name, page)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    return hashlib.sha256(page.read_bytes()).hexdigest()


if __name__ == "__main__":
    os.umask(0o027)
    root = Path("/srv/stories")
    if len(sys.argv) == 3 and sys.argv[1] == "--rehearse":
        root = Path(sys.argv[2])
    print(receive(root))
