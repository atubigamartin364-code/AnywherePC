# AnywherePC Lost Device Recovery — implementation status

## Backend deployed

- Existing `device_locations` stores user-authorized GPS reports.
- Migration `anywherepc_ble_recovery_foundation` creates:
  - `device_ble_beacons`: short-lived, expiring BLE beacon hashes mapped to an enrolled device and owner.
  - `device_ble_encounters`: scanner/target attribution, server timestamp, optional RSSI and optional scanner coordinates.
- RLS is enabled. Beacon registry writes are service-role-only; authenticated owners can read encounter rows only when they own either participating device.
- Edge Function `device-ble-recovery` is ACTIVE (version 1), verifies the scanner/advertiser's per-device token hash, accepts `publish` and `encounter`, validates identifiers and coordinates, and expires published identifiers after at most 15 minutes.

## API contract

POST `/functions/v1/device-ble-recovery` with the device's existing device token as Bearer authorization and its device ID in the JSON body.

Publish:
```json
{"action":"publish","device_id":"<registered-device-uuid>","beacon_hash":"<32-128-hex-characters>","ttl_minutes":10}
```

Report a nearby encounter:
```json
{"action":"encounter","device_id":"<scanner-device-uuid>","beacon_hash":"<observed-hex-identifier>","rssi":-67,"latitude":5.6,"longitude":-0.2,"accuracy_m":30}
```

The server only records an encounter when the observed identifier matches an unexpired registered beacon. A scanner's coordinates are optional and must come from a separate, user-approved location permission. No coordinates means the record is only a nearby-device encounter, not a GPS position.

## Not yet complete / not certified

The Android BLE advertiser/scanner client, rotating identifier generation and rotation schedule, foreground notification/consent controls, offline encounter queue, owner-facing encounter timeline/map, and device-level radio tests are NOT implemented by this backend deployment. Do not describe Bluetooth recovery as operational until those client components are built and tested on multiple physical Android devices.

A powered-off phone cannot advertise BLE. A device without internet can advertise or scan locally only while powered and permitted; queued reports require a later connection to upload. BLE range is short and affected by walls, radio conditions, OS background limits and manufacturer battery management. A nearby encounter is not a guaranteed precise location.
