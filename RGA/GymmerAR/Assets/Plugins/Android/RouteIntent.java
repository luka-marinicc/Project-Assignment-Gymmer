package com.gymmer.gymmerar;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;

/** Android part of RouteReceiver.cs. The handoff contract is in README.md. */
public final class RouteIntent {
    private static final String ACTION = "com.gymmer.gymmerar.action.START_ROUTE";

    private RouteIntent() {}

    /** Returns the URI of a new route, or null. Each intent is returned once. */
    public static String take(Activity activity) {
        Intent intent = activity.getIntent();
        if (intent == null || !ACTION.equals(intent.getAction())) {
            return null;
        }

        intent.setAction(Intent.ACTION_MAIN);
        // Android repeats the old intent when the user reopens a closed app from the recent apps.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            return null;
        }

        return String.valueOf(intent.getData());
    }

    /** Reads the file. Stops soon after maxBytes, so a longer result means that the file is too large. */
    public static byte[] read(Activity activity, String uri, int maxBytes) throws IOException {
        Uri file = Uri.parse(uri);
        // Any app can send the intent. A file:// URI could point to the private files of this app.
        if (!"content".equals(file.getScheme())) {
            throw new IOException("Not a content URI");
        }

        try (InputStream input = activity.getContentResolver().openInputStream(file)) {
            if (input == null) {
                throw new FileNotFoundException("The provider returned no file");
            }

            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[16 * 1024];
            int count;
            while (output.size() <= maxBytes && (count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }

            return output.toByteArray();
        }
    }

    public static void showMessage(Activity activity, String message) {
        activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
    }
}
