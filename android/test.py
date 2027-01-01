"""Drives the installed app on an emulator and saves screenshots."""
import re, subprocess, sys, time, os, xml.etree.ElementTree as ET
PKG = 'io.github.zmkraus32.roadtrip'
os.makedirs('shots', exist_ok=True)
fails, n = [], 0
def adb(*a, b=False):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=180)
    return r.stdout if b else r.stdout.decode(errors='replace')
def shot(name):
    global n; n += 1
    open(f'shots/{n:02d}-{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p', b=True))
def nodes():
    for _ in range(4):
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); x = adb('shell', 'cat', '/sdcard/ui.xml')
        try: return list(ET.fromstring(x[x.index('<?xml'):]).iter('node'))
        except Exception: time.sleep(2)
    return []
def find(rx, wait=20):
    end = time.time() + wait
    while time.time() < end:
        for k in nodes():
            if re.search(rx, k.get('text') or '') or re.search(rx, k.get('content-desc') or ''):
                b = list(map(int, re.findall(r'\d+', k.get('bounds'))))
                if b[2] > b[0] and b[3] > b[1]: return b
        time.sleep(1)
def tap(rx, wait=20):
    b = find(rx, wait)
    if b: adb('shell', 'input', 'tap', str((b[0]+b[2])//2), str((b[1]+b[3])//2)); time.sleep(2)
    return bool(b)
def check(name, ok):
    print(('PASS ' if ok else 'FAIL ') + name, flush=True)
    if not ok: fails.append(name); print('   on screen:', [t for k in nodes() if (t := k.get('text') or k.get('content-desc'))][-45:])
def listed(rx, wait):
    end = time.time() + wait
    while time.time() < end:
        if any(re.search(rx, k.get('text') or '') for k in nodes()): return True
        time.sleep(1)
    return False
def front(): return next((l.strip() for l in adb('shell', 'dumpsys', 'activity', 'activities').splitlines() if 'ResumedActivity' in l), '')
def start(): adb('shell', 'am', 'start', '-n', PKG + '/.MainActivity'); time.sleep(10)


# The emulator's own launcher sometimes stalls and covers the app. Freezes in this app are checked at the end.
adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); tap('^Wait$', 4)
check('app installs', 'Success' in adb('install', 'road-trip.apk')); adb('emu', 'geo', 'fix', '-80.23', '40.59'); adb('logcat', '-c')
start(); check('planner opens', bool(find('^Destination$', 60))); time.sleep(5); shot('open')
w = list(map(int, re.findall(r'\d+', adb('shell', 'wm', 'size'))))[-2:]
for _ in range(3): adb('shell', 'input', 'swipe', str(w[0]//2), str(w[1]*8//10), str(w[0]//2), str(w[1]*5//10), '400'); time.sleep(1)
check('example trip', tap('^Columbus to Acadia$')); check('route loads', listed('^ ?miles|[0-9,]+ miles', 60)); time.sleep(6); check('suggests stops', listed('^Suggest different stops$', 20)); shot('route')
check('finds stops', tap('^Find$') and listed('places in driving order', 20)); time.sleep(2); shot('find')
check('day plan', tap('^Days$') and listed('^Day 1', 20)); time.sleep(1); shot('days')
check('full map', tap('^Full map$') and bool(find('^Show info$', 10))); shot('map'); check('info comes back', tap('^Show info$') and tap('^Hide map$') and bool(find('^Show map$', 10))); shot('info'); tap('^Show map$'); time.sleep(2)
check('stamp book', tap('^Stamps$') and listed('trails stamped', 20)); shot('stamps')
check('journal', tap('^Journal$') and listed('^Acadia National Park$', 20)); shot('journal')
for _ in range(2): adb('shell', 'input', 'swipe', str(w[0]//2), str(w[1]*8//10), str(w[0]//2), str(w[1]*6//10), '600'); time.sleep(2)
check('photo picker opens', tap('Add photos') and 'MainActivity' not in front()); adb('shell', 'input', 'keyevent', '4'); time.sleep(3)
adb('shell', 'input', 'keyevent', '4'); time.sleep(2); check('back returns to Route', PKG in front() and bool(find('^Destination$', 10)))
check('backup saves', tap('^My trips$') and tap('^Back up$')); time.sleep(3)
check('backup lands in Downloads', '"app":"road-trip"' in adb('shell', 'cat /sdcard/Download/road-trip-*.json'))
check('share sheet opens', tap('^Share this trip$')); time.sleep(3); check('share leaves the page', 'MainActivity' not in front()); shot('share'); adb('shell', 'input', 'keyevent', '4'); time.sleep(2)
check('new trip', tap('^Start a new trip$')); tap('^Use my location$'); check('asks for location', bool(find('While using', 20))); tap('While using')
for _ in range(6): adb('emu', 'geo', 'fix', '-80.23', '40.59'); time.sleep(3)
check('location works', bool(find('^Near ', 60))); shot('located')
adb('shell', 'am', 'force-stop', PKG); adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable'); time.sleep(4)
start(); check('opens with no signal', bool(find('^Destination$', 40))); check('saved trip opens with no signal', tap('^My trips$') and tap('^Columbus to Acadia') and listed('^ ?miles|[0-9,]+ miles', 20)); time.sleep(3); shot('offline')
adb('shell', 'svc', 'wifi', 'enable'); adb('shell', 'svc', 'data', 'enable')
crash = [l for l in adb('logcat', '-d', '-b', 'crash').splitlines() if PKG in l]; check('no crashes', not crash); print('\n'.join(crash[:20]))
check('no freezes', f'ANR in {PKG}' not in adb('logcat', '-d'))
sys.exit(1 if fails else 0)
