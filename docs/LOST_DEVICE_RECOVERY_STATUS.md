# AnywherePC Lost Device Recovery — implementation status

## Implemented

- Owner-controlled Android recovery foreground service with a persistent notification and an immediate Stop action.
- Separate consent toggles for continuous GPS location sharing, Bluetooth advertising/scanning, and sharing approximate GPS context with owners of devices detected over Bluetooth.
- Native Android location updates while the service is active; reports are queued locally when offline and uploaded after connectivity returns.
- Coordinates are reverse-geocoded on the device where Android Geocoder is available. Area names are optional; raw coordinates and accuracy remain available when geocoding is unavailable.
- Bluetooth Low Energy advertises a rotating random 128-bit identifier. The permanent device ID is never broadcast.
- The scanner filters for the AnywherePC BLE service, throttles repeat detections, records RSSI and detection time, and optionally attaches scanner coordinates only when the separate encounter-location consent is enabled.
- BLE publish and encounter operations are queued for retry when offline. Beacon publication timestamps and encounter timestamps are preserved so delayed reports are labelled correctly.
- Owner dashboard shows location history, readable area name, map links, GPS accuracy, readable area names, delayed/offline labels, and Bluetooth encounter history. BLE encounters without coordinates are explicitly described as proximity-only.
- Android manifest and Capacitor registration include runtime permissions and foreground-service types for supported Android versions.
- Edge Function `device-location-report` is ACTIVE (version 8). It preserves the original GPS capture timestamp and resolved area name for delayed/offline uploads, validates timestamp and accuracy ranges, and records token last-use time. It authenticates the per-device token, validates coordinates and capture timestamps, and distinguishes delayed offline reports.
- Edge Function `device-ble-recovery` is ACTIVE (version 7). Its expired-beacon cleanup now runs only after a valid device token is verified. Its source is tracked in `supabase/functions/device-ble-recovery/index.ts`. It authenticates per-device tokens, registers expiring random beacon hashes, records matched encounters, preserves original detection time, and purges expired beacon mappings opportunistically.
- RLS remains enabled on location and BLE tables. Beacon writes and device reports are handled through token-authenticated Edge Functions.

## Current Android usage

1. Register this phone and start its normal AnywherePC monitoring agent first so its encrypted per-device credentials are available to the native app.
2. In the dashboard, select this phone's own registered device.
3. Open Lost-device recovery and choose the permissions to enable. Each consent is independent.
4. Tap Start recovery and grant the Android permissions requested. Keep the persistent recovery notification visible; use its Stop recovery action or the dashboard Stop button to end the session.
5. Other enrolled Android phones can participate by enabling BLE recovery. A scanner can attach its approximate GPS to an encounter only if its owner separately enables that option.

## Platform and verification limits

- The native Android implementation has been committed and CI builds are being run. It still requires physical testing with at least two compatible Android phones to confirm BLE advertising, active scanning, OEM background behavior, location permissions, and delayed queue replay.
- Android Geocoder may not return an area name in all locations or when offline. The system retains coordinates and accuracy if it cannot resolve a name.
- Bluetooth proximity is not GPS. RSSI is approximate and cannot reliably identify an exact street, room, or distance.
- A fully powered-off phone cannot run AnywherePC GPS or BLE. Offline recovery is possible only while the target still has power and Bluetooth enabled; queued reports upload when a participating phone reconnects.
- Background execution and scan frequency remain subject to Android version, battery optimization, manufacturer policies, and user permission.
- This feature is not a substitute for emergency services, law enforcement, or a certified powered-off finding network.
