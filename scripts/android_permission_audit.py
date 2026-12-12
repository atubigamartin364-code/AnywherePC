#!/usr/bin/env python3
"""Fail-closed audit for sensitive Android permissions and exported components.

This is a regression guard, not a malware scanner or a Google Play Protect approval.
Review any newly required permission with a documented user-facing purpose first.
"""
import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

A = "{http://schemas.android.com/apk/res/android}"
ANDROID = "http://schemas.android.com/apk/res/android"

# These capabilities can materially increase device/data risk and are not part of
# AnywherePC's declared feature set. Any future need requires a separate policy review.
BLOCKED_PERMISSIONS = {
    "android.permission.READ_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.SEND_SMS",
    "android.permission.WRITE_SMS",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
    "android.permission.PROCESS_OUTGOING_CALLS",
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.QUERY_ALL_PACKAGES",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
}

def audit(path: Path) -> list[str]:
    root = ET.parse(path).getroot()
    errors = []
    permissions = sorted({
        node.get(A + "name", "")
        for node in root.findall("uses-permission")
        if node.get(A + "name")
    })
    blocked = sorted(set(permissions) & BLOCKED_PERMISSIONS)
    print(f"\nManifest: {path}")
    print("Declared permissions:")
    for permission in permissions:
        print(f"  - {permission}")
    if blocked:
        errors.append(f"{path}: prohibited high-risk permissions declared: {', '.join(blocked)}")

    # Google specifically flags sideloaded apps with sensitive service bindings.
    sensitive_bindings = {
        "android.permission.BIND_ACCESSIBILITY_SERVICE",
        "android.permission.BIND_NOTIFICATION_LISTENER_SERVICE",
    }
    app = root.find("application")
    if app is not None:
        for tag in ("activity", "activity-alias", "service", "receiver", "provider"):
            for component in app.findall(tag):
                component_name = component.get(A + "name", "(unnamed)")
                binding = component.get(A + "permission")
                if binding in sensitive_bindings:
                    errors.append(f"{path}: sensitive service binding declared on {tag}: {component_name} ({binding})")
                if tag == "service":
                    for meta in component.findall("meta-data"):
                        if meta.get(A + "name") == "android.accessibilityservice":
                            errors.append(f"{path}: accessibility service metadata declared on {component_name}")
                exported = component.get(A + "exported")
                if exported == "true":
                    name = component.get(A + "name", "(unnamed)")
                    protection = component.get(A + "permission")
                    # Third-party SDK components are reviewed through dependency
                    # inventory; this gate strictly constrains app-owned components.
                    app_owned = name.startswith(".") or name.startswith("com.dwsetechnologies.anywherepc.")
                    if not app_owned:
                        print(f"  external exported component (review dependency): {tag} {name} permission={protection}")
                        continue
                    if tag == "receiver" and name.endswith("AnywherePCAdminReceiver"):
                        if protection != "android.permission.BIND_DEVICE_ADMIN":
                            errors.append(f"{path}: exported device-admin receiver lacks BIND_DEVICE_ADMIN protection")
                    elif tag == "activity" and name.endswith(".MainActivity"):
                        # Main launcher activity is intentionally public.
                        pass
                    else:
                        errors.append(f"{path}: unexpected exported app-owned {tag}: {name}")
    return errors

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", action="append", required=True, help="Manifest XML to audit")
    args = parser.parse_args()
    errors = []
    for item in args.manifest:
        path = Path(item)
        if not path.is_file():
            errors.append(f"Manifest not found: {path}")
        else:
            errors.extend(audit(path))
    if errors:
        print("\nANDROID SECURITY MANIFEST AUDIT FAILED:", file=sys.stderr)
        for error in errors:
            print(f" - {error}", file=sys.stderr)
        raise SystemExit(1)
    print("\nAndroid manifest audit passed. This does not certify the APK as malware-free.")

if __name__ == "__main__":
    main()
