import argparse
import base64
import json
import random
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

DATA_DIR = Path(__file__).parent / "data"
MAX_PAGE_SIZE = 100


def load_json(name):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


def parse_iso(value):
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def encode_cursor(offset):
    return base64.urlsafe_b64encode(f"offset:{offset}".encode()).decode()


def decode_cursor(cursor):
    return int(base64.urlsafe_b64decode(cursor.encode()).decode().split(":")[1])


def bounded_int(params, name, default, upper=None):
    value = int(params.get(name, [default])[0])
    if value < 1:
        raise ValueError(f"{name} must be positive")
    return min(value, upper) if upper else value


def smehub_companies(params):
    records = sorted(load_json("smehub_companies.json"), key=lambda r: r["company_id"])
    if "updated_since" in params:
        since = parse_iso(params["updated_since"][0])
        records = [r for r in records if parse_iso(r["last_modified"]) >= since]
    page = bounded_int(params, "page", 1)
    page_size = bounded_int(params, "page_size", 50, MAX_PAGE_SIZE)
    total_pages = -(-len(records) // page_size)
    start = (page - 1) * page_size
    return {
        "data": records[start:start + page_size],
        "meta": {"page": page, "page_size": page_size, "total": len(records), "total_pages": total_pages},
    }


def startupnest_startups(params):
    records = sorted(load_json("startupnest_startups.json"), key=lambda r: r["id"])
    if "updated_after" in params:
        after = int(params["updated_after"][0])
        records = [r for r in records if r["updated"] >= after]
    limit = bounded_int(params, "limit", 25, MAX_PAGE_SIZE)
    offset = decode_cursor(params["cursor"][0]) if "cursor" in params else 0
    end = offset + limit
    return {
        "items": records[offset:end],
        "next_cursor": encode_cursor(end) if end < len(records) else None,
    }


class Handler(BaseHTTPRequestHandler):
    fail_rate = 0.0

    def do_GET(self):
        url = urlparse(self.path)
        params = parse_qs(url.query)
        if url.path == "/health":
            return self.send_body(200, b"ok", "text/plain")
        if random.random() < self.fail_rate:
            return self.send_error_json(random.choice([429, 503]), "temporarily unavailable", retry_after=1)
        try:
            if url.path == "/smehub/api/v2/companies":
                return self.send_json(smehub_companies(params))
            if url.path == "/startupnest/v1/startups":
                return self.send_json(startupnest_startups(params))
            if url.path == "/freelancemarket/exports/freelancers.csv":
                body = (DATA_DIR / "freelancemarket_freelancers.csv").read_bytes()
                return self.send_body(200, body, "text/csv; charset=utf-8")
        except (ValueError, IndexError) as error:
            return self.send_error_json(400, str(error))
        self.send_error_json(404, "not found")

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_body(status, body, "application/json; charset=utf-8")

    def send_error_json(self, status, message, retry_after=None):
        headers = {"Retry-After": str(retry_after)} if retry_after else {}
        body = json.dumps({"error": message}).encode("utf-8")
        self.send_body(status, body, "application/json", headers)

    def send_body(self, status, body, content_type, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Mock APIs for SME Hub, StartupNest and FreelanceMarket")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8090)
    parser.add_argument("--fail-rate", type=float, default=0.0)
    args = parser.parse_args()
    Handler.fail_rate = args.fail_rate
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Mock sources listening on http://{args.host}:{args.port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
