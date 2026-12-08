#!/usr/bin/env python3
"""AnywherePC Windows heartbeat agent with owner-approved ring and screen-lock commands."""

import getpass
import json
import os
import platform
import socket
import sys
import time
import threading
import uuid
from pathlib import Path
from urllib.parse import urlsplit
import urllib.request
import urllib.error
import keyring
from datetime import datetime, timezone

try:
    import psutil
except ImportError:
    raise SystemExit('Missing dependency. Run: py -m pip install psutil')

SUPABASE_URL = os.environ.get('SUPABASE_URL', '').rstrip('/')
SUPABASE_KEY = os.environ.get('SUPABASE_ANON_KEY', '')
DEVICE_ID = os.environ.get('ANYWHEREPC_DEVICE_ID', '')
DEVICE_TOKEN = os.environ.get('ANYWHEREPC_DEVICE_TOKEN', '')
INTERVAL = max(15, min(900, int(os.environ.get('ANYWHEREPC_INTERVAL', '60'))))


def request_json(url, method='GET', headers=None, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(
        url, data=data, method=method, headers=headers or {}
    )

    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode('utf-8', 'replace')
        raise RuntimeError(f'HTTP {exc.code}: {detail}') from exc


def telemetry():
    vm = psutil.virtual_memory()
    disk = psutil.disk_usage(os.environ.get('SystemDrive', 'C:') + '\\')
    battery = psutil.sensors_battery()
    net = psutil.net_if_stats()
    addresses = psutil.net_if_addrs()
    active_names = [name for name, stats in net.items() if stats.isup]
    connected = bool(active_names)

    local_ip = None
    for name in active_names:
        for address in addresses.get(name, []):
            if address.family == socket.AF_INET:
                candidate = address.address
                if candidate and not candidate.startswith(('127.', '169.254.')):
                    local_ip = candidate
                    break
        if local_ip:
            break

    interface_names = ' '.join(active_names).lower()
    if any(tag in interface_names for tag in ('wi-fi', 'wifi', 'wlan', 'wireless')):
        network_type = 'wifi'
    elif any(tag in interface_names for tag in ('ethernet', 'local area connection')):
        network_type = 'ethernet'
    else:
        network_type = 'other' if connected else 'disconnected'

    return {
        'device_id': DEVICE_ID,
        'battery_level': round(battery.percent) if battery else None,
        'charging_status': (
            'charging' if battery.power_plugged else 'not_charging'
        ) if battery else 'not_available',
        'battery_temperature': None,
        'battery_health': 'not_reported',
        'total_ram_mb': round(vm.total / 1048576),
        'used_ram_mb': round(vm.used / 1048576),
        'available_ram_mb': round(vm.available / 1048576),
        'storage_total_mb': round(disk.total / 1048576),
        'storage_used_mb': round(disk.used / 1048576),
        'storage_free_mb': round(disk.free / 1048576),
        'cpu_usage_percent': psutil.cpu_percent(interval=1),
        'cpu_model': platform.processor() or platform.machine(),
        'network_type': network_type,
        'network_connected': connected,
        'local_ip': local_ip,
        'uptime_seconds': int(time.time() - psutil.boot_time()),
        'operating_system': platform.platform(),
        'device_type': 'windows',
        'agent_version': '2.2.0',
        'metrics_updated_at': datetime.now(timezone.utc).isoformat()
    }



def poll_commands():
    headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + DEVICE_TOKEN,
        'Content-Type': 'application/json'
    }
    endpoint = SUPABASE_URL + '/functions/v1/device-command-poll'
    result = request_json(endpoint, 'POST', headers, {'device_id': DEVICE_ID})
    for command in result.get('commands', []):
        command_id = command.get('id')
        kind = command.get('command_type')
        status = 'completed'
        try:
            if kind == 'ring':
                import winsound
                winsound.Beep(1200, 3500)
            elif kind == 'lock_screen':
                if os.name != 'nt':
                    raise RuntimeError('Screen locking is supported only on Windows.')
                import ctypes
                if not ctypes.windll.user32.LockWorkStation():
                    raise RuntimeError('Windows refused the lock request.')
            elif kind != 'refresh_status':
                status = 'failed'
        except Exception as exc:
            print('Command execution failed:', exc)
            status = 'failed'
        if command_id:
            request_json(endpoint, 'POST', headers, {
                'device_id': DEVICE_ID,
                'action': 'complete',
                'command_id': command_id,
                'status': status
            })
            print('Owner command:', kind, status)



def poll_study_reminders():
    """Fetch this account's due reminders through the device-token-authenticated Edge Function."""
    headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + DEVICE_TOKEN,
        'Content-Type': 'application/json'
    }
    endpoint = SUPABASE_URL + '/functions/v1/device-study-reminders'
    result = request_json(endpoint, 'POST', headers, {'device_id': DEVICE_ID})
    reminders = result.get('reminders', [])
    if not reminders:
        return

    state_dir = Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'AnywherePC'
    state_dir.mkdir(parents=True, exist_ok=True)
    state_file = state_dir / 'study_notifications.json'
    try:
        seen = json.loads(state_file.read_text(encoding='utf-8'))
        if not isinstance(seen, dict):
            seen = {}
    except (OSError, ValueError):
        seen = {}

    try:
        from winotify import Notification
    except ImportError:
        print('Study reminders are due, but Windows notifications are unavailable.')
        print('Install once with: py -m pip install winotify')
        return

    changed = False
    for reminder in reminders:
        reminder_id = str(reminder.get('id', ''))
        alarm_at = str(reminder.get('alarm_at', ''))
        if not reminder_id or not alarm_at:
            continue
        key = reminder_id + '|' + alarm_at
        if key in seen:
            continue
        title = str(reminder.get('title') or 'AnywherePC study reminder')[:120]
        kind = str(reminder.get('kind') or 'Reminder')[:40]
        body = kind + (' · An assignment file is attached.' if reminder.get('attached_path') else ' · Open AnywherePC to view details.')
        try:
            toast = Notification(app_id='DWSE Technologies.AnywherePC',
                                  title=title, msg=body, duration='long')
            toast.show()
            seen[key] = datetime.now(timezone.utc).isoformat()
            changed = True
            print('Study reminder notification:', title)
        except Exception as exc:
            print('Could not display Windows study notification:', exc)

    if changed:
        # Retain only the latest 500 local notification keys.
        seen = dict(list(seen.items())[-500:])
        state_file.write_text(json.dumps(seen), encoding='utf-8')



def activity_storage():
    root = Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'AnywherePC'
    root.mkdir(parents=True, exist_ok=True)
    return root, root / 'privacy_settings.json', root / 'activity_summary.json'


def activity_consent():
    root, settings_path, _ = activity_storage()
    override = os.environ.get('ANYWHEREPC_ACTIVITY_HISTORY', '').strip().lower()
    if override in ('1', 'true', 'yes', 'on'):
        return True
    if override in ('0', 'false', 'no', 'off'):
        return False
    try:
        settings = json.loads(settings_path.read_text(encoding='utf-8'))
        if 'activity_history' in settings:
            return settings['activity_history'] is True
    except (OSError, ValueError):
        pass
    # Background startup must never block on an interactive prompt. Activity History
    # remains disabled unless the user explicitly enables it in a future settings UI.
    settings_path.write_text(json.dumps({'activity_history': False}), encoding='utf-8')
    return False


def foreground_process_name():
    if os.name != 'nt':
        return None
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return None
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if not pid.value or pid.value == os.getpid():
            return None
        name = psutil.Process(pid.value).name()
        if name.lower() in {'explorer.exe', 'python.exe', 'py.exe', 'powershell.exe', 'cmd.exe', 'conhost.exe'}:
            return None
        return os.path.basename(name)[:100]
    except Exception:
        return None


def load_activity_state():
    _, _, state_path = activity_storage()
    today = datetime.now(timezone.utc).date().isoformat()
    try:
        state = json.loads(state_path.read_text(encoding='utf-8'))
        if not isinstance(state, dict) or state.get('date') != today:
            raise ValueError('New activity day')
    except (OSError, ValueError):
        state = {'date': today, 'apps': {}, 'last_sync': 0}
    if not isinstance(state.get('apps'), dict):
        state['apps'] = {}
    return state


def save_activity_state(state):
    _, _, state_path = activity_storage()
    state_path.write_text(json.dumps(state, separators=(',', ':')), encoding='utf-8')


def record_foreground_usage(seconds, state):
    app = foreground_process_name()
    if app:
        item = state['apps'].setdefault(app, {'foreground_seconds': 0, 'last_used_at': None})
        item['foreground_seconds'] = min(86400, int(item.get('foreground_seconds', 0)) + max(1, int(seconds)))
        item['last_used_at'] = datetime.now(timezone.utc).isoformat()
    return state


def sync_activity_summary(state):
    if not state.get('apps'):
        return False
    headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + DEVICE_TOKEN,
        'Content-Type': 'application/json'
    }
    apps = [
        {'app': name, 'foreground_ms': int(item.get('foreground_seconds', 0)) * 1000,
         'last_used_at': item.get('last_used_at')}
        for name, item in state.get('apps', {}).items()
    ]
    endpoint = SUPABASE_URL + '/functions/v1/device-activity-sync'
    result = request_json(endpoint, 'POST', headers, {
        'device_id': DEVICE_ID, 'consent': True, 'apps': apps
    })
    print('Activity summary synced:', result.get('saved_apps', 0), 'applications.')
    return True


def valid_supabase_url(value):
    value = (value or '').strip().rstrip('/')
    try:
        parsed = urlsplit(value)
        return parsed.scheme == 'https' and bool(parsed.netloc) and bool(parsed.hostname)
    except ValueError:
        return False


def valid_supabase_key(value):
    value = (value or '').strip()
    # Supabase publishable keys use sb_publishable_; legacy anon keys are JWTs.
    return value.startswith('sb_publishable_') or value.startswith('eyJ')


def valid_device_uuid(value):
    try:
        uuid.UUID(str(value).strip())
        return True
    except (ValueError, TypeError, AttributeError):
        return False


def main():
    global SUPABASE_URL, SUPABASE_KEY, DEVICE_ID, DEVICE_TOKEN

    root, _, _ = activity_storage()
    root.mkdir(parents=True, exist_ok=True)

    # A per-user Windows mutex prevents duplicate heartbeat agents when the
    # dashboard button is pressed repeatedly or the login startup task runs.
    if os.name == 'nt':
        import ctypes
        mutex = ctypes.windll.kernel32.CreateMutexW(
            None, False, 'Local\\DWSE_Technologies_AnywherePC_Agent'
        )
        if not mutex:
            raise SystemExit('Could not create the AnywherePC agent lock.')
        if ctypes.windll.kernel32.GetLastError() == 183:
            raise SystemExit(0)

    # PyInstaller's windowed build has no console. Persist diagnostics locally
    # so automatic sign-in startup remains silent but supportable.
    log_handle = open(root / 'agent.log', 'a', encoding='utf-8', buffering=1)
    if sys.stdout is None:
        sys.stdout = log_handle
    if sys.stderr is None:
        sys.stderr = log_handle
    config_path = root / 'agent_config.json'
    try:
        # utf-8-sig also reads files saved by Windows PowerShell 5.1 (UTF-8 BOM).
        config = json.loads(config_path.read_text(encoding='utf-8-sig'))
        if not isinstance(config, dict):
            config = {}
    except (OSError, ValueError):
        config = {}

    SUPABASE_URL = (SUPABASE_URL or config.get('supabase_url') or '').strip().rstrip('/')
    while not valid_supabase_url(SUPABASE_URL):
        print('The saved Supabase URL is missing or invalid. Enter the project URL only.')
        SUPABASE_URL = input('Supabase project URL: ').strip().rstrip('/')

    SUPABASE_KEY = (SUPABASE_KEY or config.get('supabase_anon_key') or '').strip()
    while not valid_supabase_key(SUPABASE_KEY):
        print('The saved key is missing or invalid. Use the sb_publishable_ key or legacy anon JWT.')
        SUPABASE_KEY = input('Supabase public/anon key (input is visible): ').strip()

    DEVICE_ID = (DEVICE_ID or config.get('device_id') or '').strip()
    while not valid_device_uuid(DEVICE_ID):
        print('The saved device ID is missing or invalid. Enter the UUID shown in the dashboard.')
        DEVICE_ID = input('Registered Windows device UUID: ').strip()
    DEVICE_ID = str(uuid.UUID(DEVICE_ID))

    DEVICE_TOKEN = DEVICE_TOKEN or keyring.get_password(
        'DWSE Technologies AnywherePC', DEVICE_ID
    ) or getpass.getpass('Device token (stored in Windows Credential Manager): ').strip()

    if not DEVICE_TOKEN:
        raise SystemExit('A device token is required.')

    config_path.write_text(json.dumps({
        'supabase_url': SUPABASE_URL,
        'supabase_anon_key': SUPABASE_KEY,
        'device_id': DEVICE_ID
    }), encoding='utf-8')
    try:
        keyring.set_password('DWSE Technologies AnywherePC', DEVICE_ID, DEVICE_TOKEN)
    except Exception as exc:
        raise SystemExit('Could not securely save the device token in Windows Credential Manager: ' + str(exc))

    print('AnywherePC Windows device-token authentication enabled.')
    legacy_win7 = os.name == 'nt' and platform.release() == '7'
    activity_enabled = activity_consent()
    if legacy_win7:
        print('Windows 7 compatibility mode: foreground-app Activity History is available with consent; desktop study notifications are disabled.')
    print('Activity History:', 'ON (foreground process names only)' if activity_enabled else 'OFF')
    print('Monitoring, reminders and optional Activity History started. Press Ctrl+C to stop.')

    activity_thread_stop = threading.Event()

    def activity_sampler():
        last_sample = time.monotonic()
        last_persist = time.time()
        last_sync = time.time()
        state = load_activity_state()
        while not activity_thread_stop.wait(5):
            now = time.monotonic()
            elapsed = max(1, min(10, int(now - last_sample)))
            last_sample = now
            try:
                record_foreground_usage(elapsed, state)
                wall = time.time()
                # Keep sampling responsive without writing to disk every five seconds.
                if wall - last_persist >= 60:
                    save_activity_state(state)
                    last_persist = wall
                if wall - last_sync >= 300:
                    save_activity_state(state)
                    if sync_activity_summary(state):
                        last_sync = wall
            except Exception as activity_error:
                print('Activity history sampler error:', activity_error)

    if activity_enabled:
        threading.Thread(target=activity_sampler, name='AnywherePC-ActivitySampler', daemon=True).start()
        print('Activity sampler: every 5 seconds; cloud sync: every 5 minutes.')

    consecutive_failures = 0
    while True:
        try:
            body = telemetry()

            request_json(
                SUPABASE_URL + '/functions/v1/device-heartbeat',
                'POST',
                {
                    'apikey': SUPABASE_KEY,
                    'Authorization': 'Bearer ' + DEVICE_TOKEN,
                    'Content-Type': 'application/json'
                },
                body
            )

            poll_commands()
            if not legacy_win7:
                poll_study_reminders()
            consecutive_failures = 0
            print(
                f"Heartbeat successful | "
                f"CPU {body['cpu_usage_percent']}% | "
                f"RAM {body['used_ram_mb']} MB | "
                f"{body['network_type']}"
            )
            delay = INTERVAL

        except Exception as exc:
            consecutive_failures = min(consecutive_failures + 1, 8)
            delay = min(900, INTERVAL * (2 ** min(consecutive_failures, 4)))
            print(f'Agent communication error (failure {consecutive_failures}):', exc)
            print(f'Retrying in {delay} seconds. The agent remains running.')

        time.sleep(delay)


if __name__ == '__main__':
    main()
