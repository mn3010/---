
from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import time
from urllib.parse import urlsplit

count = 10
start_time = time.time()

class SensorHandler(BaseHTTPRequestHandler):

    def send_status(self, connected=True, expected_devices=None):
        data = {
            "contact": False,
            "button_b": False,
            "count": count,
            "recording": True,
            "connected": connected,
            "uptime_ms": int((time.time() - start_time) * 1000)
        }
        if expected_devices is not None:
            data["expected_devices"] = expected_devices

        body = json.dumps(data).encode()

        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/status":
            self.send_status()
        else:
            self.send_error(404)

    def do_POST(self):
        global count

        url = urlsplit(self.path)
        if url.path == "/api/start":
            if url.query not in {"players=1", "players=2"}:
                self.send_error(400)
                return
            count = 0
            self.send_status(connected=False, expected_devices=int(url.query[-1]))

        elif self.path == "/api/reset":
            count = 0
            self.send_status()

        elif self.path == "/api/mock/contact":
            count += 1
            self.send_status()

        else:
            self.send_error(404)

print("仮のセンサーサーバーを起動しました")
print("http://localhost:8000")
print("初期接触回数: 10回")

HTTPServer(("127.0.0.1", 8000), SensorHandler).serve_forever()
