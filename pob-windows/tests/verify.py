"""Exercise the real Windows app in a throwaway directory with no game account."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import sys
from threading import Thread


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, payload):
        body = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if self.path != "/token" or b"code=fixture&" not in body or b"code_verifier=" not in body:
            return self.send_error(400)
        self.respond(dict(expires_in=60, access_token="fixture_only", token_type="bearer", scope="account:characters"))

    def do_GET(self):
        if self.path not in ("/characters", "/character") or self.headers.get("Authorization") != "Bearer fixture_only":
            return self.send_error(403)
        hero = {"name": "시험", "class": "Ranger", "league": "Standard", "level": 50}
        if self.path == "/characters":
            return self.respond(dict(characters=[hero]))
        hero.update(passives={"hashes": []}, jewels=[], equipment=[dict(
            inventoryId="Boots", name="", typeLine="Rough Greaves", baseType="Rough Greaves",
            frameType=0, ilvl=3, id="qa-item"
        )], skills=[dict(typeLine="Lightning Arrow", socketedItems=[],
                         properties=[dict(name="Level", values=[["1", 0]])])])
        self.respond(dict(character=hero))


if __name__ == "__main__":
    app, test = map(Path, sys.argv[1:])
    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        script = Path(__file__).with_name("character.lua").read_text(encoding="utf-8")
        (app/"src/windows-qa.lua").write_text(script.replace("FIXTURE_PORT", str(server.server_port)), encoding="utf-8")
        with (app/"src/entry-windows.lua").open("a", encoding="utf-8") as entry:
            entry.write('\ndofile("windows-qa.lua")\n')
        try:
            subprocess.run([app/"PoE2Builds.exe", "--verify", test], cwd=app, check=True, timeout=100)
            if not (app/"ui-pass.txt").exists():
                raise RuntimeError("Windows app exited before completing UI checks")
        finally:
            server.shutdown()
            for name in ('ui-progress.txt', 'lua-progress.txt'):
                trace=app/name
                if trace.exists():
                    print(trace.read_text(encoding="utf-8",errors="replace")[-2000:],flush=True)
