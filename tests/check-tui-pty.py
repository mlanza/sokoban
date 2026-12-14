# Real-PTY canary for the interactive TUI client (see
# check-tui-pty.py.md). Unix only: needs a pseudo-terminal.
# Run from the repository root: deno task check-tui-pty
import fcntl
import json
import os
import pty
import re
import select
import struct
import subprocess
import termios
import time
import urllib.request

PORT = int(os.environ.get("SOKOBAN_TUI_PTY_PORT", "4409"))
BASE = f"http://127.0.0.1:{PORT}"

def req(method, path, body=None, key=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"content-type": "application/json",
                                          **({"authorization": f"Bearer {key}"} if key else {})})
    with urllib.request.urlopen(r, timeout=5) as resp:
        return json.loads(resp.read().decode())

daemon = subprocess.Popen(
    ["deno", "run", "--allow-net", "--allow-read", "bin/sokoban-daemon.js", "--agent",
     "--host", "127.0.0.1", "--port", str(PORT)],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try:
            req("GET", "/health")
            break
        except Exception:
            time.sleep(0.1)
    created = req("POST", "/sessions", {})["data"]

    master, slave = pty.openpty()
    env = dict(os.environ, TERM="xterm-256color")
    proc = subprocess.Popen(
        ["bin/client-cli", "session", "-i", "--endpoint", BASE, "--session-id", created["sessionId"],
         "--api-key", created["apiKey"]],
        stdin=slave, stdout=slave, stderr=slave, env=env)
    os.close(slave)
    fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 100, 0, 0))

    def drain(seconds):
        out = b""
        end = time.time() + seconds
        while time.time() < end:
            ready, _, _ = select.select([master], [], [], 0.1)
            if ready:
                try:
                    chunk = os.read(master, 65536)
                except OSError:
                    break
                if not chunk:
                    break
                out += chunk
        return out

    initial = drain(2.0)
    os.write(master, b"\x1b[A")  # up arrow: ignored without --kbd
    drain(1.0)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 0, f"arrow key must be ignored by default (moves={snapshot['state']['moves']})"
    os.write(master, b"move do")  # start typing; do not submit yet
    drain(0.8)
    before = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    # External move: down (the default level's worker at (1,1) has wall above,
    # so up would be a silent no-change and the typed down would be move 1)
    req("POST", f"/sessions/{created['sessionId']}/commands", {"concurrency": before["concurrency"], "command": {"type": "move", "details": {"directions": ["down"]}}}, key=created["apiKey"])
    drain(1.2)  # external move must render while the partial line sits in the buffer
    os.write(master, b"wn\r")
    moved = drain(1.5)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 2, f"typed move after external update did not land (moves={snapshot['state']['moves']})"
    os.write(master, b"\x1a")  # ctrl-z: ignored without --kbd (command entry is the default)
    drain(1.2)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 2, f"ctrl-z must be ignored by default (moves={snapshot['state']['moves']})"
    os.write(master, b"undo\r")  # typed undo lands
    drain(1.2)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 1, f"typed undo did not land (moves={snapshot['state']['moves']})"
    os.write(master, b"\x19")  # ctrl-y: also ignored without --kbd
    drain(1.2)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 1, f"ctrl-y must be ignored by default (moves={snapshot['state']['moves']})"
    os.write(master, b"redo\r")  # typed redo lands
    drain(1.2)
    snapshot = req("GET", f"/sessions/{created['sessionId']}", key=created["apiKey"])["data"]
    assert snapshot["state"]["moves"] == 2, f"typed redo did not land (moves={snapshot['state']['moves']})"
    def set_winsize(cols, rows):
        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
    def plain_of(raw):
        return re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", raw.decode("utf-8", "ignore"))
    set_winsize(40, 10)  # zoom in: right column and status no longer fit
    narrow = plain_of(drain(1.5))
    assert proc.poll() is None, "process died on shrink"
    assert "@" in narrow and "events" not in narrow and "Level 1" not in narrow, "narrow layout must keep only the board"
    set_winsize(100, 30)  # zoom back out: everything returns
    wide = plain_of(drain(1.5))
    assert "Level 1" in wide and "events" in wide, "wide layout must restore status and event list"
    print("PASS: resize down keeps board only; resize up restores status and event list")
    os.write(master, b"\x03")  # ctrl-c
    exited = drain(1.5)
    code = proc.wait(timeout=5)
    os.close(master)

    everything = initial + moved + exited
    text = everything.decode("utf-8", "ignore")
    plain = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", text)
    assert b"\x1b[?1049h" in everything, "alternate screen never entered"
    framed = everything[everything.find(b"\x1b[?1049h"):]
    assert b"\x1b[2K" not in framed, "whole-line erase bug present"
    assert "@" in plain, "board worker glyph never rendered"
    assert "Level 1" in plain, "status view never rendered"
    assert plain.index("Level 1") < plain.index("####"), "stats must render above the board"
    assert "> move do" in plain, "partial typed buffer never rendered"
    assert b"\x1b[7m" in everything, "visible block cursor never rendered"
    assert b"\x1b[?25l" not in everything, "terminal cursor was hidden"
    assert b"\x1b[?1049l" in everything, "alternate screen never left"
    assert code == 0, f"exit code {code}"
    print("PASS: real PTY TUI renders board/status, arrow ignored by default, typed move lands in daemon, ctrl-c restores terminal, exit 0")
finally:
    try:
        req("POST", "/shutdown", None)
    except Exception:
        pass
    daemon.terminate()
