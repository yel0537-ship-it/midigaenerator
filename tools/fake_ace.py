#!/usr/bin/env python3
"""
Имитация REST API ACE-Step 1.5 для проверки моста и страницы «Нейросеть» без видеокарты.
Отвечает так же, как настоящий сервер (release_task → query_result → /v1/audio), но вместо музыки
отдаёт короткий синтезированный WAV. Только стандартная библиотека Python.

  python tools/fake_ace.py            # слушает 127.0.0.1:8001
"""
import io
import json
import math
import struct
import sys
import tempfile
import time
import urllib.parse
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TASKS = {}
DIR = Path(tempfile.gettempdir()) / 'fake_ace'
DIR.mkdir(exist_ok=True)


def tone(path, freq, sec=3, sr=22050):
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h', int(8000 * math.sin(2 * math.pi * freq * i / sr) * (1 - i / (sec * sr)))) for i in range(sec * sr)))


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def js(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n) or b'{}')

    def do_GET(self):
        u = urllib.parse.urlsplit(self.path)
        if u.path == '/health':
            return self.js({'data': {'status': 'ok'}, 'code': 200, 'error': None})
        if u.path == '/v1/audio':
            p = Path(urllib.parse.parse_qs(u.query)['path'][0])
            if p.parent != DIR or not p.exists():
                return self.js({'detail': 'not found'}, 404)
            b = p.read_bytes()
            self.send_response(200); self.send_header('Content-Type', 'audio/wav'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
            return
        self.js({'detail': 'not found'}, 404)

    def do_POST(self):
        u = urllib.parse.urlsplit(self.path)
        if u.path == '/release_task':
            req = self.body()
            tid = uuid.uuid4().hex[:12]
            TASKS[tid] = {'t': time.time(), 'req': req}
            return self.js({'data': {'task_id': tid, 'status': 'queued', 'queue_position': 1}, 'code': 200, 'error': None})
        if u.path == '/query_result':
            out = []
            for tid in self.body().get('task_id_list', []):
                t = TASKS.get(tid)
                if not t:
                    out.append({'task_id': tid, 'status': 2, 'result': json.dumps([{'error': 'unknown task'}])}); continue
                if time.time() - t['t'] < 3:
                    out.append({'task_id': tid, 'status': 0, 'result': '[]'}); continue
                items = []
                for i in range(int(t['req'].get('batch_size', 2))):
                    p = DIR / ('%s_%d.wav' % (tid, i))
                    if not p.exists():
                        tone(p, 220 * (i + 1))
                    items.append({'file': '/v1/audio?path=' + urllib.parse.quote(str(p)), 'status': 1, 'seed_value': 1000 + i, 'prompt': t['req'].get('prompt')})
                out.append({'task_id': tid, 'status': 1, 'result': json.dumps(items)})
            return self.js({'data': out, 'code': 200, 'error': None})
        self.js({'detail': 'not found'}, 404)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
    print('Имитация ACE-Step на 127.0.0.1:%d' % port)
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
