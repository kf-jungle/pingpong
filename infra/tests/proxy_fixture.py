"""격리된 네트워크에서 TLS, REST, WebSocket 프레임과 Nginx 오류를 검증한다."""

import base64
import hashlib
import http.client
import http.server
import json
import os
import socket
import ssl
import sys
import time

from collector import ADDRESS, EVENT, ApiMinute

API_HOST = "api.ping-pong.tech"
ORIGIN = "https://ping-pong.tech"
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def accept_key(key):
    return base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()


class Upstream(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == "/api/v1/failure":
            # 업스트림이 응답 없이 끊어져 프록시가 503으로 바꾸는 상황이다.
            self.close_connection = True
            return
        if self.headers.get("Upgrade") == "websocket":
            assert self.headers["Connection"].lower() == "upgrade"
            self.send_response(101)
            self.send_header("Upgrade", "websocket")
            self.send_header("Connection", "Upgrade")
            self.send_header("Sec-WebSocket-Accept", accept_key(self.headers["Sec-WebSocket-Key"]))
            self.end_headers()
            # 클라이언트가 보낸 짧은 텍스트 프레임 하나를 그대로 돌려준다.
            self.connection.settimeout(4)
            kind, size = self.rfile.read(2)
            assert kind == 0x81 and 128 < size < 254
            mask = self.rfile.read(4)
            data = self.rfile.read(size - 128)
            self.wfile.write(bytes([kind, len(data)]) + bytes(x ^ mask[i % 4] for i, x in enumerate(data)))
            self.close_connection = True
            return
        payload = json.dumps([self.path, self.headers["X-Forwarded-Proto"],
                              self.headers["X-Forwarded-For"]]).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def check_ws(context, path):
    key = base64.b64encode(os.urandom(16)).decode()
    with socket.create_connection(("127.0.0.1", 443), 4) as raw, \
            context.wrap_socket(raw, server_hostname=API_HOST) as conn:
        conn.sendall((
            f"GET {path} HTTP/1.1\r\nHost: {API_HOST}\r\nOrigin: {ORIGIN}\r\n"
            f"Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode())
        with conn.makefile("rb") as reader:
            assert reader.readline().startswith(b"HTTP/1.1 101 ")
            assert http.client.parse_headers(reader)["Sec-WebSocket-Accept"] == accept_key(key)
            mask = os.urandom(4)
            conn.sendall(b"\x81\x84" + mask + bytes(x ^ m for x, m in zip(b"ping", mask)))
            assert reader.read(6) == b"\x81\x04ping"
    print(path, "101, TLS 양방향 프레임 확인")


def check():
    context = ssl.create_default_context(cafile="/ca.pem")
    client = http.client.HTTPSConnection(API_HOST, 443, context=context, timeout=5)

    def request(path, method="GET", origin=ORIGIN):
        client.request(method, path, headers={"Origin": origin, "X-Forwarded-For": "192.0.2.1"})
        response = client.getresponse()
        return response.status, response.headers, response.read()

    route = "/api/v1/check?lang=ko"
    for attempt in range(20):
        try:
            status, headers, body = request(route)
            if status not in (502, 503):
                break
        except ConnectionRefusedError:
            client.close()
        time.sleep(0.2)
    else:
        raise RuntimeError("TLS 프록시 기동 실패")
    assert status == 200 and json.loads(body) == [route, "https", "127.0.0.1"]
    assert headers["Access-Control-Allow-Origin"] == ORIGIN
    assert headers["Access-Control-Allow-Credentials"] == "true"
    assert request(route, origin="https://other.invalid")[0] == 403
    assert request(route, method="OPTIONS")[0] == 204
    assert request("/api/v1/failure")[0] == 503
    for hidden in ("/actuator/health", "/internal/voice-commands", "/ws/unknown"):
        assert request(hidden)[0] == 404
    plain = http.client.HTTPConnection(API_HOST, timeout=5)
    plain.request("GET", route)
    redirect = plain.getresponse()
    assert redirect.status == 308 and redirect.headers["Location"] == f"https://{API_HOST}{route}"
    redirect.read()
    plain.close()
    print("HTTPS 전환, API 경로, CORS, 내부 경로 차단 확인")
    for path in ("/ws/me", "/ws/rooms/room-1"):
        check_ws(context, path)
    for attempt in range(100):
        status, headers, body = request(route)
        if status == 429:
            break
        assert status == 200
    assert status == 429 and headers["Content-Type"].startswith("application/json")
    assert json.loads(body)["code"] == "TOO_MANY_REQUESTS" and json.loads(body)["message"]
    assert headers["Access-Control-Allow-Origin"] == ORIGIN
    assert headers["Retry-After"] == "1"
    time.sleep(1)
    assert request(route)[0] == 200
    client.close()
    print("429 TOO_MANY_REQUESTS, 재시도 200 확인")
    # 첫 요청·차단된 출처·503·연속 200·429·재시도. 다른 경로와 OPTIONS는 제외한다.
    return 5 + attempt


def check_metrics(enabled):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(ADDRESS)
        sock.settimeout(0.3)
        expected = check()
        minute = ApiMinute()
        while True:
            try:
                packet = sock.recv(4096)
            except socket.timeout:
                break
            assert enabled and EVENT.fullmatch(packet), "허용하지 않은 프록시 로그"
            minute.add(packet)
        if enabled:
            assert sum(minute.counts.values()) == expected
            assert minute.errors == 1 and minute.limited == 1
            print("숫자만 전송, API 요청 수·503·429 집계 확인")
        else:
            assert not minute.counts
            print("기본 설정에서 프록시 로그 비활성 확인")


if __name__ == "__main__":
    if sys.argv[1] == "serve":
        http.server.ThreadingHTTPServer(("127.0.0.1", 8080), Upstream).serve_forever()
    else:
        check_metrics(sys.argv[1] == "metrics")
