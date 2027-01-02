import os, re, shlex, subprocess, time, xml.etree.ElementTree as ET
os.makedirs('shots', exist_ok=True)
F = 'data=Mnw1fDE6R%2BluaWUsMDg6MDAsMDg6NTAsNw%3D%3D'
WEB, OLD = f'https://coursebell.app/import/#{F}', f'coursebell://import?{F}'
n = 0
def adb(*a):
    return subprocess.run(['adb', *a], capture_output=True, timeout=90).stdout.decode(errors='replace')
def sh(c): return adb('shell', c)
def nodes():
    sh('uiautomator dump /sdcard/u.xml'); x = adb('exec-out', 'cat', '/sdcard/u.xml')
    try: return list(ET.fromstring(x).iter('node'))
    except ET.ParseError: return []
def texts(ns): return [t for e in ns for t in (e.get('text'), e.get('content-desc')) if t]
def shot(name):
    global n; n += 1
    open(f'shots/{n:02}-{name}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
    print(f'[{n:02} {name}]', [t[:90] for t in texts(nodes())][:30], flush=True)
def find(pat, tries=12):
    for _ in range(tries):
        for e in nodes():
            if any(re.fullmatch(pat, t or '', re.I | re.S) for t in (e.get('text'), e.get('content-desc'))): return e
        time.sleep(1)
def tap(pat, tries=12):
    e = find(pat, tries)
    if e is None: print('NOT FOUND', pat, flush=True); return False
    a, b, c, d = map(int, re.findall(r'\d+', e.get('bounds')))
    sh(f'input tap {(a+c)//2} {(b+d)//2}'); time.sleep(1.5); return True
def view(url, pkg=''): print(sh(f'am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d {shlex.quote(url)} {pkg}').strip().replace('\n', ' | '), flush=True)

print('features', [l for l in sh('pm list features').split() if 'camera' in l], flush=True)
print(adb('install', '-r', 'app-release.apk'))
for p in ('CAMERA', 'POST_NOTIFICATIONS'): sh(f'pm grant app.coursebell android.permission.{p}')
print(sh('pm get-app-links app.coursebell'))
# Stands in for the site's assetlinks.json, which isn't live and doesn't list this build's debug key.
sh('pm set-app-links --package app.coursebell 2 coursebell.app; pm set-app-links-user-selection --user 0 --package app.coursebell true coursebell.app')
sh('pm set-app-link app.coursebell always')

import base64
def img(name):
    shot(name); f = f'shots/{n:02}-{name}.png'
    from PIL import Image; i = Image.open(f).convert('RGB'); i.resize((300, i.height * 300 // i.width)).save('/tmp/o.jpg', quality=60)
    print('IMG', name, base64.b64encode(open('/tmp/o.jpg', 'rb').read()).decode(), flush=True)
view(WEB); find('Import Schedule'); tap('Import'); tap('OK'); time.sleep(3); img('onboarding')
for _ in range(8):
    if not (tap('Next', 2) or tap('Get Started.*|Start.*|Continue|Done', 2)): break
time.sleep(2); img('home')
for e in nodes():
    if re.fullmatch('.*, (Schedule|Share|Today)', e.get('content-desc') or ''): print('TAB', e.get('bounds'), e.get('content-desc'))
for y in (2044, 2100, 2160):
    sh(f'input tap 675 {y}'); time.sleep(3); print('TAP', y, texts(nodes())[:3], flush=True)
img('share')
tap('Import'); time.sleep(6); img('scanner')
print(re.findall(r'Client Package Name.*', sh('dumpsys media.camera'))[:4])
