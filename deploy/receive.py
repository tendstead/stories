#!/usr/bin/env python3
"""Receive a single edition over stdin. SSH must force this command."""
import fcntl
import hashlib
import html as markup
import json
import os
from pathlib import Path
import re
import sys
import tempfile


def replace(page, data):
    with tempfile.NamedTemporaryFile(dir=page.parent, delete=False) as tmp:
        try:
            tmp.write(data)
            tmp.flush()
            os.fchmod(tmp.fileno(), 0o640)
            os.fsync(tmp.fileno())
            tmp.close()
            os.replace(tmp.name, page)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def catalog(root):
    links = []
    for folder in root.iterdir():
        if not re.fullmatch(r"[a-f0-9-]{36}", folder.name) or folder.is_symlink():
            continue
        page = folder / "index.html"
        if not page.is_file() or page.is_symlink():
            continue
        with page.open(encoding="utf-8") as source:
            title = re.search(r"<title>([^<]*)</title>", source.read(16384))
        name = markup.escape(markup.unescape(title[1])) if title else "Untitled"
        links.append((page.stat().st_mtime_ns, f'<a href="/{folder.name}/index.html">{name}</a>'))
    body = "".join(link for _, link in sorted(links, reverse=True))
    start = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tendstead Stories</title><style>
body{background:#111314;color:#eee;font:18px system-ui;max-width:740px;margin:9vh auto;padding:20px}
h1,a{color:#ffab32;font-family:Georgia,serif}
a{display:block;padding:20px;margin:14px 0;border:1px solid #554535;border-radius:16px;
background:#181a1b;overflow-wrap:anywhere;font-size:1.35rem;text-decoration:none}
a:hover,a:focus{border-color:#ffab32}</style>
<small>TENDSTEAD / STORIES</small><h1>Reading room</h1>"""
    replace(root / "index.html", (start + (body or "No published stories yet.") + "</html>").encode())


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
    replace(page, html)
    return hashlib.sha256(page.read_bytes()).hexdigest()


if __name__ == "__main__":
    os.umask(0o027)
    root = Path("/srv/stories")
    if len(sys.argv) == 3 and sys.argv[1] == "--rehearse":
        root = Path(sys.argv[2])
        print(receive(root))
    else:
        with (root / ".publish.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            result = receive(root)
            catalog(root)
            print(result)
