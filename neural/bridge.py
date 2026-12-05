#!/usr/bin/env python3
"""
Локальный мост между генератором и нейросетью ACE-Step 1.5.

Что делает:
  * раздаёт страницы генератора (index.html, neural.html) по адресу http://127.0.0.1:8765
  * пересылает запросы страницы в REST API ACE-Step (по умолчанию http://127.0.0.1:8001)
    — страница и API оказываются на одном адресе, браузер не блокирует запросы;
  * сохраняет готовые треки в папку проекта output/<эпоха>/.

Нужен только Python 3.9+, сторонние пакеты не требуются.

Запуск:
  python neural/bridge.py                      # мост на 8765, ACE-Step на 8001
  python neural/bridge.py --ace http://127.0.0.1:8001 --port 8765 --no-browser
Если в ACE-Step задан ключ ACESTEP_API_KEY, задайте ту же переменную окружения перед запуском моста.
"""
import argparse
import json
import mimetypes
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # корень репозитория: index.html, neural.html
OUTPUT = ROOT / 'output'
STATIC = {'index.html', 'neural.html', 'engine.js', 'app.js', 'neural.js'}
ACE_PATHS = ('/release_task', '/query_result', '/health', '/v1/')
SAFE_NAME = re.compile(r'[^A-Za-z0-9_.\-]+')
MAX_BODY = 64 * 1024 * 1024

mimetypes.add_type('text/javascript', '.js')


def clean(name, fallback):
    name = SAFE_NAME.sub('_', str(name or '')).strip('._')
    return name[:120] or fallback


class Bridge(BaseHTTPRequestHandler):
    server_version = 'BeatgenBridge/1.0'
    ace = 'http://127.0.0.1:8001'
    api_key = os.environ.get('ACESTEP_API_KEY', '')

    # ---------- общие ответы ----------
    def send_json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def read_body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_BODY:
            raise ValueError('слишком большой запрос')
        return self.rfile.read(n) if n else b''

    def log_message(self, fmt, *args):
        if '/query_result' in (args[0] if args else ''):
            return
        sys.stderr.write('[мост] ' + (fmt % args) + '\n')

    # ---------- маршруты ----------
    def do_GET(self):
        path = urllib.parse.urlsplit(self.path).path
        if path == '/':
            self.send_response(302)
            self.send_header('Location', '/neural.html')
            self.end_headers()
            return
        if path == '/bridge/status':
            return self.status()
        if path.startswith('/ace/'):
            return self.proxy('GET')
        if path.startswith('/output/'):
            return self.file(OUTPUT / path[len('/output/'):], OUTPUT)
        name = path.lstrip('/')
        if name in STATIC:
            return self.file(ROOT / name, ROOT)
        self.send_json(404, {'error': 'не найдено'})

    def do_POST(self):
        path = urllib.parse.urlsplit(self.path).path
        try:
            if path.startswith('/ace/'):
                return self.proxy('POST')
            if path == '/bridge/save':
                return self.save()
        except ValueError as e:
            return self.send_json(400, {'error': str(e)})
        self.send_json(404, {'error': 'не найдено'})

    # ---------- статика ----------
    def file(self, p, base):
        try:
            p = p.resolve()
            if base.resolve() not in p.parents and p != base.resolve():
                return self.send_json(403, {'error': 'нет доступа'})
            data = p.read_bytes()
        except (OSError, ValueError):
            return self.send_json(404, {'error': 'не найдено'})
        self.send_response(200)
        self.send_header('Content-Type', mimetypes.guess_type(str(p))[0] or 'application/octet-stream')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(data)

    # ---------- ACE-Step ----------
    def ace_request(self, method, path_qs, body=None, ctype=None, timeout=600):
        url = self.ace.rstrip('/') + path_qs
        req = urllib.request.Request(url, data=body, method=method)
        if ctype:
            req.add_header('Content-Type', ctype)
        if self.api_key:
            req.add_header('Authorization', 'Bearer ' + self.api_key)
        return urllib.request.urlopen(req, timeout=timeout)

    def proxy(self, method):
        parts = urllib.parse.urlsplit(self.path)
        sub = parts.path[len('/ace'):]
        if not sub.startswith(ACE_PATHS):
            return self.send_json(403, {'error': 'этот адрес ACE-Step мост не пересылает'})
        path_qs = sub + ('?' + parts.query if parts.query else '')
        body = self.read_body() if method == 'POST' else None
        try:
            with self.ace_request(method, path_qs, body, self.headers.get('Content-Type')) as r:
                data = r.read()
                code, ctype = r.status, r.headers.get('Content-Type', 'application/octet-stream')
        except urllib.error.HTTPError as e:
            data, code, ctype = e.read(), e.code, e.headers.get('Content-Type', 'application/json')
        except (urllib.error.URLError, OSError) as e:
            return self.send_json(502, {'error': 'ACE-Step не отвечает по адресу ' + self.ace + ': ' + str(getattr(e, 'reason', e))})
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def status(self):
        info = {'bridge': True, 'ace_url': self.ace, 'ace': False, 'output': str(OUTPUT)}
        try:
            with self.ace_request('GET', '/health', timeout=4) as r:
                j = json.loads(r.read() or b'{}')
                info['ace'] = (j.get('data') or {}).get('status') == 'ok' or r.status == 200
        except Exception as e:  # noqa: BLE001 — любой сбой значит «не готов»
            info['ace_error'] = str(getattr(e, 'reason', e))
        self.send_json(200, info)

    # ---------- сохранение в папку проекта ----------
    def save(self):
        req = json.loads(self.read_body() or b'{}')
        src = str(req.get('url') or '')
        if not src.startswith('/v1/audio?'):
            raise ValueError('ожидается адрес вида /v1/audio?path=…')
        folder = clean(req.get('folder'), 'misc')
        name = clean(req.get('name'), 'track_' + time.strftime('%Y%m%d_%H%M%S'))
        ext = os.path.splitext(urllib.parse.parse_qs(urllib.parse.urlsplit(src).query).get('path', [''])[0])[1].lower()
        if ext and not name.lower().endswith(ext):
            name += ext
        target_dir = OUTPUT / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        target = target_dir / name
        i = 2
        while target.exists():
            target = target_dir / (Path(name).stem + '_' + str(i) + Path(name).suffix)
            i += 1
        try:
            with self.ace_request('GET', src, timeout=120) as r:
                target.write_bytes(r.read())
        except (urllib.error.URLError, OSError) as e:
            return self.send_json(502, {'error': 'не удалось забрать файл у ACE-Step: ' + str(getattr(e, 'reason', e))})
        meta = req.get('meta')
        if isinstance(meta, dict):
            target.with_suffix(target.suffix + '.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf-8')
        self.send_json(200, {'saved': str(target), 'url': '/output/' + folder + '/' + target.name})


def main():
    ap = argparse.ArgumentParser(description='Мост между генератором аранжировок и ACE-Step 1.5')
    ap.add_argument('--ace', default=os.environ.get('ACESTEP_URL', 'http://127.0.0.1:8001'), help='адрес REST API ACE-Step')
    ap.add_argument('--port', type=int, default=8765, help='порт моста')
    ap.add_argument('--no-browser', action='store_true', help='не открывать браузер')
    a = ap.parse_args()
    Bridge.ace = a.ace
    srv = ThreadingHTTPServer(('127.0.0.1', a.port), Bridge)
    url = 'http://127.0.0.1:%d/neural.html' % a.port
    print('Мост запущен: ' + url)
    print('ACE-Step ожидается по адресу ' + a.ace + ' (запустите start_api_server.bat в папке ACE-Step)')
    print('Готовые треки сохраняются в ' + str(OUTPUT))
    print('Остановить: Ctrl+C')
    if not a.no_browser:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == '__main__':
    main()
