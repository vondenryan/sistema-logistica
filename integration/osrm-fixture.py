"""Serve the existing OSRM fixture only during integration verification."""
import runpy
from http.server import ThreadingHTTPServer
from pathlib import Path

root = Path(__file__).resolve().parents[1]
fixture = runpy.run_path(str(root / "workspaces/pessoa-3/scripts/smoke-integration.py"))


class IntegratedOsrmFixture(fixture["OsrmFixture"]):
    def do_GET(self):
        if self.path.partition("?")[0].endswith(";0,0"):
            self.send_response(400)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"code":"NoSegment"}')
            return
        super().do_GET()


with ThreadingHTTPServer(("0.0.0.0", 19090), IntegratedOsrmFixture) as server:
    server.serve_forever()
