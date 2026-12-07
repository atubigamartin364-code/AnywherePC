#!/usr/bin/env python3
"""AnywherePC Windows heartbeat agent with owner-approved ring and screen-lock commands."""

import getpass
import json
import os
import platform
import socket
import time
from pathlib import Path
import urllib.request
import urllib.error
from datetime import datetime, timezone

try:
    import psutil
except ImportError:
    raise SystemExit('Missing dependency. Run: py -m pip install psutil')

SUPABASE_URL = os.environ.get('SUPABASE_URL', '').rstrip('/')
SUPABASE_KEY = os.environ.get('SUPABASE_ANON_KEY', '')
DEVICE_ID = os.environ.get('ANYWHEREPC_DEVICE_ID', '')
DEVICE_TOKEN = os.environ.get('ANYWHEREPC_DEVICE_TOKEN', '')
INTERVAL = int(os.environ.get('ANYWHEREPC_INTERVAL', '60'))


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
    connected = any(x.isup for x in net.values())

    try:
        local_ip = socket.gethostbyname(socket.gethostname())
    except OSError:
        local_ip = None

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
        'network_type': 'ethernet_or_wifi' if connected else 'disconnected',
        'network_connected': connected,
        'local_ip': local_ip,
        'uptime_seconds': int(time.time() - psutil.boot_time()),
        'operating_system': platform.platform(),
        'device_type': 'windows',
        'agent_version': '2.1.0',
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


def main():
    global SUPABASE_URL, SUPABASE_KEY, DEVICE_ID, DEVICE_TOKEN

    SUPABASE_URL = SUPABASE_URL or input(
        'Supabase project URL: '
    ).strip().rstrip('/')

    SUPABASE_KEY = SUPABASE_KEY or getpass.getpass(
        'Supabase public/anon key: '
    ).strip()

    DEVICE_ID = DEVICE_ID or input(
        'Registered Windows device UUID: '
    ).strip()

    DEVICE_TOKEN = DEVICE_TOKEN or getpass.getpass(
        'Device token: '
    ).strip()

    if not all((SUPABASE_URL, SUPABASE_KEY, DEVICE_ID, DEVICE_TOKEN)):
        raise SystemExit('All four settings are required.')

    print('AnywherePC Windows device-token authentication enabled.')
    print('Monitoring and Windows study reminder polling started. Press Ctrl+C to stop.')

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
            poll_study_reminders()

            print(
                f"Heartbeat successful | "
                f"CPU {body['cpu_usage_percent']}% | "
                f"RAM {body['used_ram_mb']} MB | "
                f"{body['network_type']}"
            )

        except Exception as exc:
            print('Heartbeat error:', exc)

        time.sleep(INTERVAL)


if __name__ == '__main__':
    main()
