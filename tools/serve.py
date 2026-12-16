"""Mac でアプリを試すためのサーバー（キャッシュしないので、直した内容がすぐ反映される）
使い方: python3 tools/serve.py  → http://localhost:8765
"""
import http.server, os, functools

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    handler = functools.partial(NoCache, directory=ROOT)
    http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler).serve_forever()
