import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

# Ensure backend/ is on sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

os.environ.setdefault("USE_IN_MEMORY_DB", "true")
os.environ.setdefault("JWT_SECRET", "local-dev-secret-change-me-in-production")

from src.handlers.router import handler  # noqa: E402


class WarmLinkRequestHandler(BaseHTTPRequestHandler):
    def _handle(self) -> None:
        parsed = urlparse(self.path)
        content_len = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else ""

        qs_raw = parse_qs(parsed.query, keep_blank_values=True)
        query_params = {k: v[0] if len(v) == 1 else v for k, v in qs_raw.items()}

        event = {
            "rawPath": parsed.path,
            "path": parsed.path,
            "httpMethod": self.command,
            "headers": {k: v for k, v in self.headers.items()},
            "queryStringParameters": query_params,
            "body": body,
            "isBase64Encoded": False,
            "requestContext": {
                "http": {"method": self.command},
                "requestId": "local-dev",
            },
        }

        res = handler(event)
        status_code = res.get("statusCode", 200)
        self.send_response(status_code)
        for k, v in (res.get("headers") or {}).items():
            self.send_header(k, v)
        self.end_headers()
        resp_body = res.get("body", "")
        if resp_body:
            self.wfile.write(resp_body.encode("utf-8"))

    def do_GET(self) -> None:
        self._handle()

    def do_POST(self) -> None:
        self._handle()

    def do_PUT(self) -> None:
        self._handle()

    def do_PATCH(self) -> None:
        self._handle()

    def do_DELETE(self) -> None:
        self._handle()

    def do_OPTIONS(self) -> None:
        self._handle()

    def log_message(self, format: str, *args) -> None:
        pass


def main() -> None:
    port = int(os.environ.get("PORT", "4000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), WarmLinkRequestHandler)
    print(f"WarmLink Python API listening on http://127.0.0.1:{port} (in-memory={os.environ.get('USE_IN_MEMORY_DB')})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
