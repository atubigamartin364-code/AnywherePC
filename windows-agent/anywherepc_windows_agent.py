#!/usr/bin/env python3
"""AnywherePC Windows heartbeat agent. Monitoring only; no remote-control code."""
import getpass, json, os, platform, socket, time, urllib.request, urllib.error
from datetime import datetime, timezone

try:
    import psutil
except ImportError:
    raise SystemExit('Missing dependency. Run: py -m pip install psutil')

SUPABASE_URL = os.environ.get('SUPABASE_URL', '').rstrip('/')
SUPABASE_KEY = os.environ.get('SUPABASE_ANON_KEY', '')
DEVICE_ID = os.environ.get('ANYWHEREPC_DEVICE_ID', '')
EMAIL = os.environ.get('ANYWHEREPC_EMAIL', '')
INTERVAL = int(os.environ.get('ANYWHEREPC_INTERVAL', '60'))


def request_json(url, method='GET', headers=None, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode('utf-8', 'replace')
        raise RuntimeError(f'HTTP {exc.code}: {detail}') from exc


def login():
    password = getpass.getpass('Supabase account password: ')
    result = request_json(
        SUPABASE_URL + '/auth/v1/token?grant_type=password', 'POST',
        {'apikey': SUPABASE_KEY, 'Content-Type': 'application/json'},
        {'email': EMAIL, 'password': password})
    return result['access_token'], result.get('refresh_token'), time.time() + int(result.get('expires_in', 3600))


def refresh_access_token(refresh_token):
    result = request_json(
        SUPABASE_URL + '/auth/v1/token?grant_type=refresh_token', 'POST',
        {'apikey': SUPABASE_KEY, 'Content-Type': 'application/json'},
        {'refresh_token': refresh_token})
    return (result['access_token'], result.get('refresh_token', refresh_token),
            time.time() + int(result.get('expires_in', 3600)))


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
        'charging_status': ('charging' if battery.power_plugged else 'not_charging') if battery else 'not_available',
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
        'agent_version': '1.0.0',
        'metrics_updated_at': datetime.now(timezone.utc).isoformat()
    }


def main():
    global SUPABASE_URL, SUPABASE_KEY, DEVICE_ID, EMAIL
    SUPABASE_URL = SUPABASE_URL or input('Supabase project URL: ').strip().rstrip('/')
    SUPABASE_KEY = SUPABASE_KEY or getpass.getpass('Supabase publishable/anon key: ')
    DEVICE_ID = DEVICE_ID or input('Registered Windows device UUID: ').strip()
    EMAIL = EMAIL or input('AnywherePC account email: ').strip()
    if not all((SUPABASE_URL, SUPABASE_KEY, DEVICE_ID, EMAIL)):
        raise SystemExit('All four settings are required.')
    token, refresh, expires_at = login()
    print('AnywherePC Windows monitoring agent started. Press Ctrl+C to stop.')
    while True:
        try:
            if time.time() >= expires_at - 120:
                token, refresh, expires_at = refresh_access_token(refresh)
            body = telemetry()
            request_json(SUPABASE_URL + '/functions/v1/device-heartbeat', 'POST', {
                'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + token,
                'Content-Type': 'application/json'}, body)
            print(f"Heartbeat successful | CPU {body['cpu_usage_percent']}% | RAM {body['used_ram_mb']} MB | {body['network_type']}")
        except Exception as exc:
            print('Heartbeat error:', exc)
        time.sleep(INTERVAL)

if __name__ == '__main__':
    main()
