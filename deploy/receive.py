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
import sqlite3
import secrets
import unicodedata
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
            head = source.read(400000).partition("<style>")[0]
            title = re.search(r"<title>([^<]*)</title>", head)
            metadata = re.search(r'<meta name="story-details" content="([^"]*)">', head)
        info = markup.escape(metadata[1]) if metadata else ""
        name = markup.escape(markup.unescape(title[1])) if title else "Untitled"
        links.append((page.stat().st_mtime_ns, f'<a data-story="{info}" href="/{folder.name}/index.html"><strong>{name}</strong></a>'))
    body = "".join(link for _, link in sorted(links, reverse=True))
    start = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tendstead Stories</title><style>
body{background:#111314;color:#eee;font:18px system-ui;max-width:740px;margin:9vh auto;padding:20px}
h1,a{color:#ffab32;font-family:Georgia,serif}
a{display:block;padding:20px;margin:14px 0;border:1px solid #554535;border-radius:16px;
background:#181a1b;overflow-wrap:anywhere;font-size:1.35rem;text-decoration:none}
a:hover,a:focus{border-color:#ffab32}a[hidden]{display:none} input{font:inherit;background:#181a1b;color:inherit;padding:12px;border:1px solid #554535;border-radius:12px;width:100%;box-sizing:border-box}</style>
<h1>Reading room</h1><input type="search" aria-label="Find a story" placeholder="Find a story…"><div id="filters"></div><script src="/actions.js" defer></script>"""
    replace(root / "index.html", (start + (body or "No published stories yet.") + "</html>").encode())


def feedback(slug):
    with sqlite3.connect("file:/var/lib/stories-feedback/counts.sqlite?mode=ro", uri=True) as db:
        rows = db.execute("SELECT hour,count FROM views WHERE story=? ORDER BY hour DESC", (slug,))
        views = [{"hour": hour, "count": count} for hour, count in rows]
        up, down = db.execute("SELECT count(*) FILTER(WHERE score=1), "
                              "count(*) FILTER(WHERE score=-1) FROM votes WHERE story=?", (slug,)).fetchone()
        return json.dumps(dict(views=views, up=up, down=down))


def password_update(password, path):
    if (not isinstance(password, str) or not 12 <= len(password) <= 128
            or not password.strip()
            or any(unicodedata.category(c) in ("Cc", "Cs", "Zl", "Zp") for c in password)
            or len(password.encode()) >= 512):
        raise ValueError("Invalid password")
    # Use the same system crypt implementation as nginx, without a line input limit.
    import ctypes
    crypt = ctypes.CDLL("libcrypt.so.1").crypt
    crypt.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
    crypt.restype = ctypes.c_char_p
    salt = ("$6$" + secrets.token_urlsafe(16).replace("-", ".").replace("_", "/")[:16] + "$").encode()
    hashed = crypt(password.encode(), salt)
    if not hashed or not hashed.startswith(salt):
        raise ValueError("Hash failed")
    replace(path, b"reader:" + hashed + b"\n")
    return "updated"


def receive(root, admin=False):
    raw = sys.stdin.buffer.read(32_000_001)
    if len(raw) > 32_000_000:
        raise ValueError("Oversized document")
    request = json.loads(raw)
    if admin and request["operation"] == "password":
        return password_update(request["password"], Path("/var/lib/stories-auth/readers"))
    if admin and request["operation"] == "feedback_batch":
        ids = request["ids"]
        if (not isinstance(ids, list) or not 1 <= len(ids) <= 32 or
                not all(isinstance(i, str) and re.fullmatch(r"[a-f0-9-]{36}", i) for i in ids)):
            raise ValueError("Invalid feedback batch")
        return json.dumps({i: json.loads(feedback(i)) for i in ids})
    slug = request["id"]
    if not re.fullmatch(r"[a-f0-9-]{36}", slug):
        raise ValueError("Invalid story ID")
    if admin and request["operation"] == "feedback":
        return feedback(slug)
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
            result = receive(root, admin=True)
            if result == "removed" or re.fullmatch("[0-9a-f]{64}", result):
                catalog(root)
            print(result)
