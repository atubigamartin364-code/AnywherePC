package com.dwsetechnologies.anywherepc;

import android.app.Activity;
import androidx.activity.result.ActivityResult;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;

/**
 * User-mediated media/file selection. Android's system picker grants access
 * only to items the device owner explicitly selects; no background gallery scan.
 */
@CapacitorPlugin(name = "MediaAccess")
public final class MediaAccessPlugin extends Plugin {
    @PluginMethod public void pickPhotosAndVideos(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/*", "video/*"});
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "handleMediaSelection");
    }

    @PluginMethod public void pickFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "handleMediaSelection");
    }

    @ActivityCallback private void handleMediaSelection(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Intent data = result.getData();
        JSArray files = new JSArray();
        if (data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                Uri uri = data.getClipData().getItemAt(i).getUri();
                appendFile(files, uri, data);
            }
        } else if (data.getData() != null) {
            appendFile(files, data.getData(), data);
        }
        JSObject response = new JSObject();
        response.put("cancelled", false);
        response.put("files", files);
        response.put("userSelectedOnly", true);
        call.resolve(response);
    }

    private void appendFile(JSArray files, Uri uri, Intent source) {
        if (uri == null) return;
        try {
            int flags = source.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            if ((flags & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) {
                try { getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                catch (SecurityException ignored) { /* Some providers grant transient access only. */ }
            }
            String name = null;
            long size = -1;
            try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (nameIndex >= 0) name = cursor.getString(nameIndex);
                    if (sizeIndex >= 0) size = cursor.getLong(sizeIndex);
                }
            } catch (Exception ignored) { }
            JSObject item = new JSObject();
            item.put("uri", uri.toString());
            item.put("name", name == null ? uri.getLastPathSegment() : name);
            item.put("mime_type", getContext().getContentResolver().getType(uri));
            item.put("size_bytes", size);
            files.put(item);
        } catch (Exception ignored) { }
    }
}
