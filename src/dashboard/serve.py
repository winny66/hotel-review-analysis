#!/usr/bin/env python3
"""Server locale per la dashboard. Uso:  python3 dashboard/serve.py [porta]
Serve la cartella del progetto (dashboard/ + data/) e genera /dashboard/runs.json
con i run trovati in data/output (file *_results.json)."""
import http.server, json, os, re, sys, webbrowser
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(self):
        if self.path in ('/', ''):
            self.send_response(302); self.send_header('Location', '/dashboard/'); self.end_headers(); return
        if self.path.split('?')[0] == '/dashboard/runs.json':
            out = os.path.join(ROOT, 'data', 'output')
            runs = sorted(m.group(1) for f in os.listdir(out) if (m := re.match(r'(.+)_results\.json$', f))) if os.path.isdir(out) else []
            runs.sort(key=lambda r: (r != 'full', r))
            b = json.dumps(runs).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
    def log_message(self, *a): pass

if __name__ == '__main__':
    url = f'http://localhost:{PORT}/dashboard/'
    print('Dashboard su', url, ' (Ctrl+C per fermare)')
    try: webbrowser.open(url)
    except Exception: pass
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
