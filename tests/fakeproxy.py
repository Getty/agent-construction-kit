"""A local HTTP server that plays claude-code-proxy's health answer for the tests.

The ported commands probe the proxy over HTTP themselves (no curl), so the tests give them a
real listener. What it answers follows flag files in the sandbox HOME, as the old fake curl's
did: `foreign` (another program: a page on every path), `proxy-started` or `proxy-up` (the
proxy: {"ok":true} on /healthz, 404 elsewhere); with none of them nothing answers (the
connection is dropped without a reply).
"""
import http.server
import socket
import threading


class FakeProxy:
    def __init__(self, home):
        self.home = home
        self.paths = []
        proxy = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                proxy.paths.append(self.path)
                if (proxy.home / "foreign").exists():
                    status, body = 200, b"<html>hello</html>"
                elif (proxy.home / "proxy-started").exists() or (proxy.home / "proxy-up").exists():
                    status, body = (200, b'{"ok":true}') if self.path == "/healthz" else (404, b"not found")
                else:
                    self.close_connection = True
                    try:
                        self.request.shutdown(socket.SHUT_RDWR)
                    except OSError:
                        pass
                    return
                self.send_response(status)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()


def free_port():
    """A port nothing listens on right now."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port
