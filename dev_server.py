"""Local server for Semp: serves the site and the /api/history function.
   python3 dev_server.py            -> real Yahoo data via yfinance (pip install -r requirements.txt)
   MOCK=1 python3 dev_server.py     -> made-up data, no internet needed
"""
import http.server, os, sys, importlib.util
ROOT = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("history", os.path.join(ROOT, "api", "history.py"))
history = importlib.util.module_from_spec(spec); spec.loader.exec_module(history)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_GET(self):
        if self.path.startswith("/api/history"):
            status, body, cache = history.respond(self.path.split("?", 1)[1] if "?" in self.path else "")
            self.send_response(status); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(body.encode()); return
        if self.path.split("?")[0].startswith(("/api/", "/.")) or self.path.endswith(".py"):
            self.send_error(404); return
        super().do_GET()

port = int(os.environ.get("PORT", 3000))
print(f"Semp running at http://localhost:{port}" + (" (mock data)" if os.environ.get("MOCK") else ""))
http.server.ThreadingHTTPServer(("", port), H).serve_forever()
