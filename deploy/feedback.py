#!/usr/bin/python3
"""Only nginx can reach this Unix socket. No client addresses or access logs."""
import hashlib
from http.server import BaseHTTPRequestHandler
import json
import os
from pathlib import Path
import re
from socketserver import UnixStreamServer
import sqlite3
import time

ROOT = Path("/srv/stories")
SOCKET = Path("/run/stories-feedback/http.sock")
DB = "/var/lib/stories-feedback/counts.sqlite"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def address_string(self):
        return "local"

    def do_POST(self):
        route = re.fullmatch(r"/([a-f0-9-]{36})/(view|vote)", self.path)
        if not route or not (ROOT / route[1] / "index.html").is_file():
            return self.send_error(404)
        story, action = route.groups()
        if (self.headers.get("Content-Type") != "application/json" or
                self.headers.get("Origin") != "https://" + self.headers.get("Host", "")):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 256:
                return self.send_error(413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                return self.send_error(400)
            with self.server.db as db:
                if action == "view":
                    viewed_at = int(time.time() // 60) * 60_000
                    db.execute("INSERT INTO view_events VALUES(?,?,1) ON CONFLICT(story,viewed_at) "
                               "DO UPDATE SET count=count+1", (story, viewed_at))
                else:
                    token, score = data.get("token"), data.get("score")
                    if (not isinstance(token, str) or not re.fullmatch("[a-f0-9-]{36}", token)
                            or type(score) is not int or score not in (-1, 0, 1)):
                        return self.send_error(400)
                    key = hashlib.sha256((story + token).encode()).digest()
                    if score:
                        db.execute("INSERT OR REPLACE INTO votes VALUES(?,?,?)", (story, key, score))
                    else:
                        db.execute("DELETE FROM votes WHERE story=? AND token=?", (story, key))
        except (ValueError, RecursionError):
            return self.send_error(400)
        except sqlite3.Error:
            return self.send_error(503)
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    os.umask(0o027)
    db = sqlite3.connect(DB)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS views(story TEXT,hour INTEGER,count INTEGER,
          PRIMARY KEY(story,hour)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS view_events(story TEXT,viewed_at INTEGER,count INTEGER,
          PRIMARY KEY(story,viewed_at)) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS votes(story TEXT,token BLOB,score INTEGER,
          PRIMARY KEY(story,token)) WITHOUT ROWID;
    """)
    SOCKET.unlink(missing_ok=True)
    with UnixStreamServer(str(SOCKET), Handler) as server:
        server.db = db
        os.chmod(SOCKET, 0o660)
        server.serve_forever()
