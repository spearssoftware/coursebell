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

view(WEB); ok = find('Import Schedule') is not None; shot('cold-web-link'); print('COLD', ok)
tap('Import'); shot('imported'); tap('OK')
for _ in range(8):
    if find('Get Started|Start|Done|Let.s Go.*', 1) is not None: tap('Get Started|Start|Done|Let.s Go.*')
    elif not tap('Next|Continue', 2): break
shot('after-onboarding')
time.sleep(3); tap('.*, Schedule'); time.sleep(2); tap('Monday.*'); shot('monday'); tap('Navigate up')
view(WEB); ok = find('Import Schedule') is not None; shot('warm-web-link'); print('WARM', ok); tap('Cancel')
for how, key in (('home', 3), ('back', 4), ('home2', 3), ('home3', 3)):
    for kind, u in (('web', WEB), ('old', OLD)):
        sh(f'input keyevent {key}'); time.sleep(2); sh('logcat -c'); view(u); ok = find('Import Schedule', 6) is not None; shot(f'background-{how}-{kind}'); print('BACKGROUND', how, kind, ok)
        if not ok: print(sh('logcat -d -t 400 | grep -iE "ReactNative|dialog|coursebell" | tail -30')); print(sh('dumpsys window | grep -i mCurrentFocus')); sh('input keyevent 3'); time.sleep(1); sh('monkey -p app.coursebell 1'); time.sleep(3); shot('reopened')
        tap('Cancel', 3)
view(OLD); ok = find('Import Schedule') is not None; shot('old-link'); print('OLD', ok); tap('Cancel')
time.sleep(3); tap('.*, Share'); time.sleep(2); tap('Share Link'); time.sleep(2); shot('share-sheet'); sh('input keyevent 4')
tap('Import'); t = time.time()
gone = find('Camera unavailable', 20) is not None; shot('scanner'); print('SCANNER unavailable:', gone, round(time.time() - t), 's; camera clients:', re.findall(r'(?:Client Package Name|Device \\d+ is open|Camera ID):? ?.*', sh('dumpsys media.camera'))[:8])
if gone: tap('.*, Settings'); tap('.*, Share'); shot('tab-return')
print(sh('logcat -d | grep -iE "camera could not|FATAL EXCEPTION|ReactNativeJS|openCamera|CONNECT device" | tail -15'))
sh('am force-stop app.coursebell')

adb('emu', 'sms', 'send', '5550001', OLD); time.sleep(3)
adb('emu', 'sms', 'send', '5550002', WEB); time.sleep(3)
print(sh('content query --uri content://sms/inbox --projection address:body'))
for num, url in (('5550001', OLD), ('5550002', WEB)):
    sh('input keyevent 3'); sh(f'am start -W -a android.intent.action.SENDTO -d sms:{num}'); time.sleep(4); shot('sms-' + num)
    e = find('.*' + re.escape(url[:20]) + '.*', 5)
    if e is None: print('no message for', num); continue
    a, b, c, d = map(int, re.findall(r'\d+', e.get('bounds'))); sh(f'input tap {(a+c)//2} {(b+d)//2}'); time.sleep(5)
    shot('sms-tapped-' + num); print('SMS', num, 'opened app:', 'app.coursebell' in sh('dumpsys activity activities | grep -i resumed'))
    sh('am force-stop app.coursebell')
