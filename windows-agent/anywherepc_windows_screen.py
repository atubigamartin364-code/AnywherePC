#!/usr/bin/env python3
"""Experimental, owner-approved Windows screen sender. Video-only; no remote input."""
import asyncio, getpass, json, os, urllib.parse, urllib.request, urllib.error

URL = os.environ.get('SUPABASE_URL', '').rstrip('/')
KEY = os.environ.get('SUPABASE_ANON_KEY', '')
EMAIL = os.environ.get('ANYWHEREPC_EMAIL', '')
try:
    import mss, numpy as np
    from aiortc import RTCPeerConnection, RTCSessionDescription, VideoStreamTrack
    from aiortc.sdp import candidate_from_sdp
    from av import VideoFrame
except ImportError:
    raise SystemExit('Install: py -m pip install -r requirements-screen.txt')


def api(path, token, method='GET', body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(URL + path, data=data, method=method, headers={
        'apikey': KEY, 'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json', 'Prefer': 'return=minimal'})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            raw = res.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f'Supabase HTTP {exc.code}: {exc.read().decode(errors="replace")}') from exc


def login():
    password = getpass.getpass('AnywherePC password: ')
    req = urllib.request.Request(URL + '/auth/v1/token?grant_type=password',
        data=json.dumps({'email': EMAIL, 'password': password}).encode(), method='POST',
        headers={'apikey': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=20) as res:
        auth = json.loads(res.read())
    return auth['access_token'], auth['user']['id']


class DesktopTrack(VideoStreamTrack):
    def __init__(self):
        super().__init__()
        self.capture = mss.mss()

    async def recv(self):
        pts, time_base = await self.next_timestamp()
        shot = self.capture.grab(self.capture.monitors[1])
        # MSS returns BGRA; convert to RGB for PyAV.
        rgb = np.asarray(shot)[:, :, 2::-1].copy()
        frame = VideoFrame.from_ndarray(rgb, format='rgb24')
        frame.pts, frame.time_base = pts, time_base
        return frame

    def stop(self):
        try:
            self.capture.close()
        finally:
            super().stop()


async def run():
    global URL, KEY, EMAIL
    URL = URL or input('Supabase project URL: ').strip().rstrip('/')
    KEY = KEY or getpass.getpass('Supabase publishable/anon key: ')
    EMAIL = EMAIL or input('AnywherePC account email: ').strip()
    if not all((URL, KEY, EMAIL)):
        raise SystemExit('Missing Supabase configuration.')
    token, owner_id = login()
    print('Screen sender ready. Approve each session at this Windows console. Ctrl+C stops.')
    peers, declined = {}, set()

    async def close_peer(sid):
        item = peers.pop(sid, None)
        if item:
            await item['pc'].close()
            if item.get('track'):
                item['track'].stop()
            print('Session closed:', sid)

    try:
        while True:
            q = urllib.parse.urlencode({'owner_id': 'eq.' + owner_id,
                'status': 'eq.active', 'select': 'id,device_name', 'limit': '50'})
            sessions = api('/rest/v1/remote_access_sessions?' + q, token) or []
            active = {s['id'] for s in sessions}
            for sid in list(peers):
                if sid not in active:
                    await close_peer(sid)
            for session in sessions:
                sid = session['id']
                if sid in peers:
                    continue
                q = urllib.parse.urlencode({'session_id': 'eq.' + sid,
                    'message_type': 'eq.offer', 'select': 'id,payload,created_at',
                    'order': 'created_at.asc', 'limit': '1'})
                offers = api('/rest/v1/remote_signaling_messages?' + q, token) or []
                if not offers:
                    continue
                offer = offers[0]
                if offer['id'] in declined:
                    continue
                approved = await asyncio.to_thread(input,
                    f"Approve screen sharing for {session.get('device_name') or sid}? [y/N] ")
                if approved.strip().lower() != 'y':
                    declined.add(offer['id'])
                    print('Declined; capture was not started.')
                    continue

                pc = RTCPeerConnection()
                item = {'pc': pc, 'seen': {offer['id']}, 'track': None}
                peers[sid] = item
                track = DesktopTrack()
                item['track'] = track
                pc.addTrack(track)

                @pc.on('icecandidate')
                async def on_ice(candidate, session_id=sid):
                    if candidate is None:
                        return
                    value = candidate.to_sdp()
                    if not value.startswith('candidate:'):
                        value = 'candidate:' + value
                    # Run blocking HTTPS outside the event loop.
                    await asyncio.to_thread(api, '/rest/v1/remote_signaling_messages', token, 'POST', {
                        'session_id': session_id, 'sender_id': owner_id,
                        'message_type': 'ice', 'payload': {'candidate': value,
                        'sdpMid': candidate.sdpMid, 'sdpMLineIndex': candidate.sdpMLineIndex}})

                await pc.setRemoteDescription(RTCSessionDescription(
                    sdp=offer['payload']['sdp'], type=offer['payload']['type']))
                answer = await pc.createAnswer()
                await pc.setLocalDescription(answer)
                await asyncio.to_thread(api, '/rest/v1/remote_signaling_messages', token, 'POST', {
                    'session_id': sid, 'sender_id': owner_id, 'message_type': 'answer',
                    'payload': {'type': pc.localDescription.type, 'sdp': pc.localDescription.sdp}})
                print('Approved; negotiating screen stream:', sid)

            # Poll all session ICE rows and deduplicate by message ID. This avoids
            # losing candidates that share a timestamp with the initial offer.
            for sid, item in list(peers.items()):
                q = urllib.parse.urlencode({'session_id': 'eq.' + sid,
                    'message_type': 'eq.ice', 'sender_id': 'neq.' + owner_id,
                    'select': 'id,payload', 'order': 'created_at.asc', 'limit': '200'})
                rows = api('/rest/v1/remote_signaling_messages?' + q, token) or []
                for row in rows:
                    if row['id'] in item['seen']:
                        continue
                    item['seen'].add(row['id'])
                    payload = row.get('payload') or {}
                    raw = payload.get('candidate')
                    if not raw:
                        continue
                    candidate = candidate_from_sdp(raw.removeprefix('candidate:'))
                    candidate.sdpMid = payload.get('sdpMid')
                    candidate.sdpMLineIndex = payload.get('sdpMLineIndex')
                    await item['pc'].addIceCandidate(candidate)
            await asyncio.sleep(2)
    finally:
        for sid in list(peers):
            await close_peer(sid)


if __name__ == '__main__':
    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        pass
