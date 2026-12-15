#!/usr/bin/env python3
"""
Sky Dive: Pool Drop — Zero-dependency Python 3 asyncio HTTP + WebSocket Server.
Handles private 4-player rooms (4-letter code), ready-up lobby, host-controlled
mode/round start, 20 Hz player state relay, landing results collection with grace
timeout, and no-cache static file serving (localhost or Render free tier).
"""
import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import pathlib
import random
import string
import struct
import time

ROOT = pathlib.Path(__file__).resolve().parent
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
MAX_PLAYERS = 4
GRACE_TIMEOUT_SEC = 18.0
VALID_MODES = ("PARACHUTE", "FREEFALL")

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}

rooms = {}


def ws_encode(text: str) -> bytes:
    data = text.encode("utf-8")
    n = len(data)
    if n < 126:
        return bytes([0x81, n]) + data
    if n < 65536:
        return bytes([0x81, 126]) + struct.pack("!H", n) + data
    return bytes([0x81, 127]) + struct.pack("!Q", n) + data


def ws_encode_pong(payload: bytes) -> bytes:
    n = len(payload)
    if n < 126:
        return bytes([0x8A, n]) + payload
    return bytes([0x8A, 0])


async def ws_read_frame(reader: asyncio.StreamReader):
    hdr = await reader.readexactly(2)
    opcode = hdr[0] & 0x0F
    masked = (hdr[1] & 0x80) != 0
    length = hdr[1] & 0x7F
    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]
    if length > 65536:
        raise ValueError("Frame too large")
    mask = await reader.readexactly(4) if masked else b"\x00\x00\x00\x00"
    payload = bytearray(await reader.readexactly(length))
    if masked:
        for i in range(length):
            payload[i] ^= mask[i & 3]
    return opcode, bytes(payload)


class Client:
    def __init__(self, writer: asyncio.StreamWriter):
        self.id = "".join(random.choices(string.ascii_lowercase + string.digits, k=8))
        self.writer = writer
        self.room = None
        self.name = "Jumper"
        self.color = "#38bdf8"
        self.ready = False
        self.status = "ROOF"
        self.closed = False

    async def send(self, obj: dict):
        if self.closed:
            return
        try:
            self.writer.write(ws_encode(json.dumps(obj, separators=(",", ":"))))
            await self.writer.drain()
        except Exception:
            self.closed = True


class Room:
    def __init__(self, code: str, mode: str, host_id: str):
        self.code = code
        self.mode = mode if mode in VALID_MODES else "PARACHUTE"
        self.host_id = host_id
        self.state = "lobby"  # 'lobby' | 'playing' | 'results'
        self.seed = random.randint(10000, 9999999)
        self.round_num = 0
        self.clients = {}
        self.round_players = {}  # id -> snapshot {id, name, color} for active round
        self.results = {}        # id -> result dict for active round
        self.grace_task = None
        self.round_started_at = 0.0

    def cancel_grace(self):
        if self.grace_task and not self.grace_task.done():
            self.grace_task.cancel()
        self.grace_task = None

    async def broadcast(self, obj: dict, exclude_id: str = None):
        dead = []
        for cid, c in list(self.clients.items()):
            if cid == exclude_id:
                continue
            await c.send(obj)
            if c.closed:
                dead.append(cid)
        for cid in dead:
            self.clients.pop(cid, None)

    def roster(self):
        return [
            {
                "id": c.id,
                "name": c.name,
                "color": c.color,
                "ready": c.ready,
                "status": c.status,
            }
            for c in self.clients.values()
        ]

    def lobby_payload(self, mtype: str = "lobbyUpdate"):
        return {
            "type": mtype,
            "code": self.code,
            "hostId": self.host_id,
            "state": self.state,
            "mode": self.mode,
            "seed": self.seed,
            "round": self.round_num,
            "players": self.roster(),
        }

    def all_ready(self) -> bool:
        return len(self.clients) >= 1 and all(c.ready for c in self.clients.values())

    def ranked_results(self):
        entries = list(self.results.values())
        # Fill any active connected player in this round who hasn't landed yet as DNF
        for pid, pinfo in self.round_players.items():
            if pid not in self.results:
                entries.append({
                    "id": pid,
                    "name": pinfo["name"],
                    "color": pinfo["color"],
                    "win": False,
                    "bullseye": False,
                    "dist": 999.0,
                    "time": 99.0,
                    "dnf": True,
                })

        def sort_key(e):
            if e.get("win"):
                return (0, float(e.get("dist", 999.0)), float(e.get("time", 99.0)))
            if not e.get("dnf"):
                return (1, float(e.get("dist", 999.0)), float(e.get("time", 99.0)))
            return (2, 999.0, 99.0)

        entries.sort(key=sort_key)
        return entries

    async def finalize_round(self):
        if self.state != "playing":
            return
        self.cancel_grace()
        self.state = "results"
        ranked = self.ranked_results()
        await self.broadcast({
            "type": "roundResults",
            "code": self.code,
            "hostId": self.host_id,
            "mode": self.mode,
            "seed": self.seed,
            "round": self.round_num,
            "results": ranked,
        })

    def all_active_landed(self) -> bool:
        active_ids = [cid for cid in self.clients.keys() if cid in self.round_players]
        if not active_ids:
            return True
        return all(cid in self.results for cid in active_ids)

    def schedule_grace_timeout(self):
        if self.grace_task and not self.grace_task.done():
            return

        async def _grace():
            try:
                await asyncio.sleep(GRACE_TIMEOUT_SEC)
                if self.state == "playing":
                    await self.finalize_round()
            except asyncio.CancelledError:
                pass

        self.grace_task = asyncio.create_task(_grace())


def gen_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    for _ in range(80):
        c = "".join(random.choices(alphabet, k=4))
        if c not in rooms:
            return c
    return "DROP"


async def leave_room(client: Client):
    r = client.room
    if not r:
        return
    r.clients.pop(client.id, None)
    client.room = None
    client.ready = False
    client.status = "ROOF"
    if not r.clients:
        r.cancel_grace()
        rooms.pop(r.code, None)
        return
    if r.host_id == client.id:
        r.host_id = next(iter(r.clients))
    await r.broadcast({
        "type": "playerLeft",
        "id": client.id,
        "hostId": r.host_id,
        "state": r.state,
        "mode": r.mode,
        "seed": r.seed,
        "round": r.round_num,
        "players": r.roster(),
    })
    if r.state == "playing" and r.all_active_landed():
        await r.finalize_round()


async def start_room_round(r: Room, msg: dict):
    r.cancel_grace()
    req_mode = str(msg.get("mode") or "").upper()
    if req_mode in VALID_MODES:
        r.mode = req_mode
    req_seed = msg.get("seed")
    if isinstance(req_seed, int) and 1 <= req_seed <= 2_147_483_647:
        r.seed = req_seed
    else:
        r.seed = random.randint(10000, 9999999)
    r.round_num += 1
    r.state = "playing"
    r.results = {}
    r.round_started_at = time.monotonic()
    r.round_players = {
        c.id: {"id": c.id, "name": c.name, "color": c.color}
        for c in r.clients.values()
    }
    for c in r.clients.values():
        c.status = "ROOF"
    await r.broadcast({
        "type": "roundStarted",
        "code": r.code,
        "hostId": r.host_id,
        "seed": r.seed,
        "mode": r.mode,
        "round": r.round_num,
        "players": r.roster(),
    })


async def handle_ws(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    client = Client(writer)
    await client.send({"type": "welcome", "id": client.id})
    try:
        while True:
            op, payload = await ws_read_frame(reader)
            if op == 0x8:
                break
            if op == 0x9:
                writer.write(ws_encode_pong(payload))
                await writer.drain()
                continue
            if op != 0x1:
                continue
            try:
                msg = json.loads(payload.decode("utf-8"))
            except Exception:
                continue
            if not isinstance(msg, dict):
                continue
            mtype = msg.get("type")

            if mtype == "createRoom":
                await leave_room(client)
                client.name = str(msg.get("name") or "Jumper").strip()[:16] or "Jumper"
                client.color = str(msg.get("color") or "#38bdf8")[:16]
                client.ready = False
                client.status = "ROOF"
                mode = str(msg.get("mode") or "PARACHUTE").upper()
                code = gen_code()
                r = Room(code=code, mode=mode, host_id=client.id)
                r.clients[client.id] = client
                rooms[code] = r
                client.room = r
                await client.send(r.lobby_payload("roomJoined"))

            elif mtype == "joinRoom":
                await leave_room(client)
                code = str(msg.get("code") or "").strip().upper()[:4]
                r = rooms.get(code)
                if not r:
                    await client.send({"type": "error", "message": f"Room {code or '----'} not found."})
                    continue
                if len(r.clients) >= MAX_PLAYERS:
                    await client.send({"type": "error", "message": f"Room {code} is full (max {MAX_PLAYERS} players)."})
                    continue
                if r.state == "playing":
                    await client.send({"type": "error", "message": "Round in progress — join once they land!"})
                    continue
                client.name = str(msg.get("name") or "Jumper").strip()[:16] or "Jumper"
                client.color = str(msg.get("color") or "#fb7185")[:16]
                client.ready = False
                client.status = "ROOF"
                r.clients[client.id] = client
                client.room = r
                await client.send(r.lobby_payload("roomJoined"))
                await r.broadcast(
                    {
                        "type": "playerJoined",
                        "player": {
                            "id": client.id,
                            "name": client.name,
                            "color": client.color,
                            "ready": False,
                            "status": "ROOF",
                        },
                        "code": r.code,
                        "hostId": r.host_id,
                        "state": r.state,
                        "mode": r.mode,
                        "seed": r.seed,
                        "round": r.round_num,
                        "players": r.roster(),
                    },
                    exclude_id=client.id,
                )

            elif mtype == "leaveRoom":
                await leave_room(client)

            elif mtype == "setReady" and client.room:
                r = client.room
                if r.state != "lobby":
                    continue
                client.ready = bool(msg.get("ready"))
                await r.broadcast(r.lobby_payload("lobbyUpdate"))

            elif mtype == "configure" and client.room:
                r = client.room
                if client.id != r.host_id or r.state not in ("lobby", "results"):
                    continue
                mode = str(msg.get("mode") or "").upper()
                if mode in VALID_MODES:
                    r.mode = mode
                await r.broadcast(r.lobby_payload("lobbyUpdate"))

            elif mtype in ("startRound", "nextRound") and client.room:
                r = client.room
                if client.id != r.host_id:
                    await client.send({"type": "error", "message": "Only the host can start the drop."})
                    continue
                if r.state == "lobby":
                    if not r.all_ready():
                        await client.send({"type": "error", "message": "All players must be READY before starting!"})
                        continue
                    await start_room_round(r, msg)
                elif r.state == "results":
                    await start_room_round(r, msg)

            elif mtype == "returnToLobby" and client.room:
                r = client.room
                if client.id != r.host_id:
                    continue
                r.cancel_grace()
                r.state = "lobby"
                for c in r.clients.values():
                    c.ready = False
                    c.status = "ROOF"
                await r.broadcast(r.lobby_payload("lobbyUpdate"))

            elif mtype == "syncLobby" and client.room:
                await client.send(client.room.lobby_payload("lobbyUpdate"))

            elif mtype == "state" and client.room:
                r = client.room
                if r.state != "playing":
                    continue
                st = str(msg.get("status") or client.status)[:16]
                client.status = st
                relay = {
                    "type": "state",
                    "id": client.id,
                    "x": float(msg.get("x", 0.0)),
                    "y": float(msg.get("y", 120.0)),
                    "z": float(msg.get("z", 0.0)),
                    "yaw": float(msg.get("yaw", 0.0)),
                    "pose": str(msg.get("pose") or "idle")[:16],
                    "chuteOpen": bool(msg.get("chuteOpen", False)),
                    "chuteProg": float(msg.get("chuteProg", 0.0)),
                    "tiltX": float(msg.get("tiltX", 0.0)),
                    "tiltZ": float(msg.get("tiltZ", 0.0)),
                    "status": st,
                }
                await r.broadcast(relay, exclude_id=client.id)

            elif mtype == "landed" and client.room:
                r = client.room
                if r.state != "playing" or client.id in r.results:
                    continue
                win = bool(msg.get("win", False))
                dist = max(0.0, min(999.0, float(msg.get("dist", 999.0))))
                elapsed = max(0.0, min(999.0, float(msg.get("time", time.monotonic() - r.round_started_at))))
                bullseye = win and dist < 1.0
                client.status = "SPLASH!" if win else "SPLAT!"
                entry = {
                    "id": client.id,
                    "name": client.name,
                    "color": client.color,
                    "win": win,
                    "bullseye": bullseye,
                    "dist": round(dist, 2),
                    "time": round(elapsed, 2),
                    "dnf": False,
                }
                r.results[client.id] = entry
                await r.broadcast({
                    "type": "playerLanded",
                    "id": client.id,
                    "name": client.name,
                    "color": client.color,
                    "win": win,
                    "bullseye": bullseye,
                    "dist": entry["dist"],
                    "time": entry["time"],
                    "x": float(msg.get("x", 0.0)),
                    "y": float(msg.get("y", 0.0)),
                    "z": float(msg.get("z", 0.0)),
                    "status": client.status,
                })
                if r.all_active_landed():
                    await r.finalize_round()
                else:
                    r.schedule_grace_timeout()
    except Exception:
        pass
    finally:
        await leave_room(client)
        try:
            writer.close()
        except Exception:
            pass


async def handle_conn(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        req_line = await asyncio.wait_for(reader.readline(), timeout=10)
        if not req_line:
            writer.close()
            return
        parts = req_line.decode("latin-1").strip().split()
        if len(parts) < 2:
            writer.close()
            return
        method, raw_path = parts[0], parts[1]
        path = raw_path.split("?", 1)[0]
        headers = {}
        while True:
            line = await reader.readline()
            if not line or line in (b"\r\n", b"\n"):
                break
            if b":" in line:
                k, v = line.decode("latin-1").split(":", 1)
                headers[k.strip().lower()] = v.strip()

        if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
            key = headers.get("sec-websocket-key", "")
            accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
            )
            writer.write(resp.encode())
            await writer.drain()
            await handle_ws(reader, writer)
            return

        if path == "/health":
            body = json.dumps({"ok": True, "rooms": len(rooms)}).encode("utf-8")
            hdr = (
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
                f"Content-Length: {len(body)}\r\nCache-Control: no-cache\r\n\r\n"
            )
            writer.write(hdr.encode() + body)
            await writer.drain()
            writer.close()
            return

        rel = "index.html" if path == "/" else path.lstrip("/")
        fpath = (ROOT / rel).resolve()
        if not str(fpath).startswith(str(ROOT)) or not fpath.is_file():
            writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nCache-Control: no-cache\r\n\r\nNot Found")
            await writer.drain()
            writer.close()
            return

        data = fpath.read_bytes()
        ctype = MIME.get(fpath.suffix.lower()) or mimetypes.guess_type(str(fpath))[0] or "application/octet-stream"
        hdr = (
            f"HTTP/1.1 200 OK\r\nContent-Type: {ctype}\r\n"
            f"Content-Length: {len(data)}\r\nCache-Control: no-cache\r\n\r\n"
        )
        writer.write(hdr.encode() + (b"" if method == "HEAD" else data))
        await writer.drain()
        writer.close()
    except Exception:
        try:
            writer.close()
        except Exception:
            pass


async def main():
    port = int(os.environ.get("PORT", "8095"))
    server = await asyncio.start_server(handle_conn, "0.0.0.0", port)
    print(f"[INFO] Sky Dive: Pool Drop listening on http://0.0.0.0:{port} (ws: /ws)", flush=True)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
