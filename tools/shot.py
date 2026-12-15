# ============================================================
# tools/shot.py · 用 CDP 截一张真实时间的网页图
#
# chrome-headless-shell 的 --screenshot + --virtual-time-budget
# 会把 rAF 时间轴压扁，正在淡入的面板会截到一半；
# 这里改成起一个带调试端口的实例，等真实时间过去再截图。
#
# 用法：python tools/shot.py <url> <out.png> [wait_seconds] [width] [height]
# ============================================================

import base64
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request

import websocket

CHROME = os.path.expandvars(
    r'%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1248\chrome-headless-shell-win64\chrome-headless-shell.exe')
PORT = 9333


def get(path, method='GET'):
    req = urllib.request.Request('http://127.0.0.1:%d%s' % (PORT, path), method=method)
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read().decode('utf-8'))


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    url, out = sys.argv[1], sys.argv[2]
    wait = float(sys.argv[3]) if len(sys.argv) > 3 else 2.5
    w = int(sys.argv[4]) if len(sys.argv) > 4 else 390
    h = int(sys.argv[5]) if len(sys.argv) > 5 else 700

    proc = subprocess.Popen([
        CHROME, '--headless', '--disable-gpu', '--hide-scrollbars',
        '--remote-debugging-port=%d' % PORT,
        '--window-size=%d,%d' % (w, h),
        'about:blank'
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    try:
        for _ in range(50):
            try:
                get('/json/version')
                break
            except Exception:
                time.sleep(0.1)

        page = get('/json/new?%s' % urllib.parse.quote(url, safe=''), method='PUT')
        ws = websocket.create_connection(page['webSocketDebuggerUrl'], timeout=20)
        mid = [0]

        def send(method, params=None):
            mid[0] += 1
            ws.send(json.dumps({'id': mid[0], 'method': method, 'params': params or {}}))
            while True:
                msg = json.loads(ws.recv())
                if msg.get('id') == mid[0]:
                    return msg.get('result', {})

        send('Page.enable')
        send('Runtime.enable')
        # 新标签页默认不在最前，不激活的话截到的是 about:blank 白屏
        try:
            send('Page.bringToFront')
        except Exception:
            pass
        time.sleep(wait)
        shot = send('Page.captureScreenshot', {'format': 'png'})
        open(out, 'wb').write(base64.b64decode(shot['data']))
        print('ok →', out)
        ws.close()
    finally:
        proc.terminate()

    return 0


if __name__ == '__main__':
    sys.exit(main())
