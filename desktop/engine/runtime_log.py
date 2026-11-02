"""Bounded loopback receiver for XLProLogMessage::serialize(), not a command channel."""

from collections import deque
import json
import re
import socket
import struct
import threading
import time

MAX_LOG_BYTES = 8 * 1024 * 1024
MAX_MESSAGES = 400
LEVELS = ("debug", "info", "warning", "critical", "fatal")


def decode_message(data):
    """Decode one Qt log datagram; reject malformed sizes, levels and trailing bytes."""
    if len(data) < 37 or len(data) > 65507:
        raise ValueError("Invalid runtime datagram size.")
    timestamp, level = struct.unpack_from(">qB", data)
    if level >= len(LEVELS) or not 0 <= timestamp <= 253402300799999:
        raise ValueError("Invalid runtime timestamp or severity.")
    offset = 9
    fields = []
    for _ in range(4):
        if offset + 4 > len(data):
            raise ValueError("Missing runtime field length.")
        length = struct.unpack_from(">I", data, offset)[0]
        offset += 4
        if length == 0xFFFFFFFF:
            length = 0
        if offset + length > len(data):
            raise ValueError("Truncated runtime field.")
        text = data[offset:offset + length].decode("utf-8", errors="replace")
        text = re.sub(r"\x1b\[[0-9;]*m", "", text)
        text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]", "", text)
        text = re.sub(r"(?i)(Bearer\s+)[^\s\"<>]+", r"\1[masqué]", text)
        text = re.sub(
            r"(?i)((?:access_token|refresh_token|password|client_secret)\s*[=:]\s*[\"']?)[^\s\"'&,]+",
            r"\1[masqué]", text,
        )
        fields.append(text[:4000])
        offset += length
    if offset + 12 != len(data):
        raise ValueError("Invalid runtime datagram trailer.")
    line, _thread_id = struct.unpack_from(">iQ", data, offset)
    return dict(timestamp=timestamp, level=LEVELS[level], message=fields[0],
                category=fields[1], function=fields[2], file=fields[3], line=line)


class RuntimeLog:
    """Receive best-effort local UDP logs and retain two bounded, fixed-path files."""

    def __init__(self, home):
        self.home = home
        self.folder = home / "runtime-logs"
        self.current = self.folder / "current.jsonl"
        self.previous = self.folder / "previous.jsonl"
        self.lock = threading.RLock()
        self.messages = deque(maxlen=MAX_MESSAGES)
        self.alerts = deque(maxlen=200)
        self.recent_datagrams = deque(maxlen=100)
        self.counts = dict.fromkeys(LEVELS, 0)
        self.invalid = 0
        self.error = None
        self.expected = False
        self.session = 0
        self.last_received = None
        self.socket = None
        self.thread = None
        self.stopped = threading.Event()

    def _check_paths(self):
        for path in (self.current, self.previous, self.folder, *self.folder.parents):
            if path.is_symlink() or path.is_junction():
                raise OSError(f"Linked runtime log path refused: {path}")

    def start(self):
        """Bind an exclusive ephemeral loopback port before launching XLPro4."""
        self._check_paths()
        self.folder.mkdir(exist_ok=True)
        self.socket = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            self.socket.bind(("127.0.0.1", 0))
            self.socket.settimeout(0.5)
        except OSError:
            self.socket.close()
            self.socket = None
            raise
        self.endpoint = f"http://127.0.0.1:{self.socket.getsockname()[1]}"
        self.thread = threading.Thread(target=self._receive, daemon=True)
        self.thread.start()

    def begin_session(self):
        """Reset the displayed session, preserving one previous bounded log."""
        with self.lock:
            self._check_paths()
            if self.current.exists():
                self._rotate()
            self.messages.clear()
            self.alerts.clear()
            self.recent_datagrams.clear()
            self.counts = dict.fromkeys(LEVELS, 0)
            self.invalid = 0
            self.last_received = None
            self.expected = True
            self.session += 1

    def _rotate(self):
        for attempt in range(5):
            try:
                self.current.replace(self.previous)
                return
            except PermissionError:
                if attempt == 4:
                    raise
                time.sleep(0.05 * (attempt + 1))

    def accept(self, data):
        """Decode and persist a local event; duplicate UDP deliveries are ignored."""
        with self.lock:
            if data in self.recent_datagrams:
                return
            event = decode_message(data)
            self._check_paths()
            encoded = (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")
            if self.current.exists() and self.current.stat().st_size + len(encoded) > MAX_LOG_BYTES:
                self._rotate()
            with self.current.open("ab") as output:
                output.write(encoded)
            self.recent_datagrams.append(data)
            self.messages.append(event)
            if event["level"] in ("warning", "critical", "fatal"):
                self.alerts.append(event)
            self.counts[event["level"]] += 1
            self.last_received = event["timestamp"]

    def _receive(self):
        while not self.stopped.is_set():
            try:
                data, peer = self.socket.recvfrom(65535)
                if peer[0] != "127.0.0.1":
                    continue
                try:
                    self.accept(data)
                except ValueError:
                    with self.lock:
                        self.invalid += 1
            except socket.timeout:
                continue
            except OSError as error:
                with self.lock:
                    self.error = str(error)
                return

    def snapshot(self):
        """Return bounded read-only state for the authenticated dashboard."""
        with self.lock:
            return dict(messages=list(self.messages), alerts=list(self.alerts), counts=dict(self.counts),
                        invalid=self.invalid, error=self.error, expected=self.expected,
                        session=self.session, lastReceived=self.last_received,
                        listening=bool(self.thread and self.thread.is_alive()))

    def close(self):
        """Stop the receiver without closing or terminating XLPro4."""
        self.stopped.set()
        if self.thread:
            self.thread.join(timeout=2)
        if self.socket:
            self.socket.close()
