package com.cebu.emergency.mobile;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import androidx.work.BackoffPolicy;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.TimeUnit;

public final class EmergencyReportSyncWorker extends Worker {
    private static final String UNIQUE_WORK_NAME = "emergency-report-sync";

    public EmergencyReportSyncWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    static void enqueue(Context context) {
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(EmergencyReportSyncWorker.class)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build();
        WorkManager.getInstance(context.getApplicationContext()).enqueueUniqueWork(
                UNIQUE_WORK_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request);
    }

    @NonNull
    @Override
    public Result doWork() {
        MobileDao dao = MobileDatabase.getInstance(getApplicationContext()).mobileDao();
        List<EmergencyReport> queued = dao.queuedReports();
        for (EmergencyReport report : queued) {
            if (isStopped()) {
                return Result.retry();
            }
            try {
                SyncResult result = synchronize(report);
                if (result.serverId != null) {
                    dao.updateReport(report.clientId, EmergencyReport.SYNCED, result.serverId, null);
                } else {
                    dao.updateReport(report.clientId, EmergencyReport.FAILED, null, result.error);
                }
            } catch (IOException exception) {
                return Result.retry();
            } catch (JSONException exception) {
                dao.updateReport(report.clientId, EmergencyReport.FAILED, null,
                        "The server returned an invalid response.");
            }
        }
        return Result.success();
    }

    private SyncResult synchronize(EmergencyReport report) throws IOException, JSONException {
        String baseUrl = BuildConfig.API_BASE_URL.endsWith("/")
                ? BuildConfig.API_BASE_URL : BuildConfig.API_BASE_URL + "/";

        // Check before POST so a process death after server acceptance does not normally
        // create a duplicate when WorkManager retries with the stable client UUID.
        HttpResult existing = execute("GET",
                baseUrl + "api/incidents/by-client/" + report.clientId, null);
        if (existing.statusCode >= 500) {
            throw new IOException("Backend temporarily unavailable.");
        }
        if (existing.statusCode < 200 || existing.statusCode >= 300) {
            return SyncResult.failed(errorMessage(existing.body));
        }
        JSONArray incidents = new JSONArray(existing.body);
        for (int i = 0; i < incidents.length(); i++) {
            JSONObject incident = incidents.optJSONObject(i);
            if (incident != null && report.clientId.equals(incident.optString("clientId"))) {
                return SyncResult.synced(nullableId(incident));
            }
        }

        JSONObject body = new JSONObject();
        body.put("clientId", report.clientId);
        body.put("category", report.category);
        if (report.description != null && !report.description.trim().isEmpty()) {
            body.put("description", report.description);
        }
        if (report.requesterPhone != null && !report.requesterPhone.isEmpty()) {
            body.put("requesterPhone", report.requesterPhone);
        }
        body.put("priority", report.priority);
        if (report.latitude != null && report.longitude != null) {
            body.put("latitude", report.latitude);
            body.put("longitude", report.longitude);
        }

        HttpResult created = execute("POST", baseUrl + "api/incidents", body);
        if (created.statusCode >= 500) {
            throw new IOException("Backend temporarily unavailable.");
        }
        if (created.statusCode < 200 || created.statusCode >= 300) {
            return SyncResult.failed(errorMessage(created.body));
        }
        return SyncResult.synced(nullableId(new JSONObject(created.body)));
    }

    private static Long nullableId(JSONObject json) {
        return json.has("id") && !json.isNull("id") ? json.optLong("id") : null;
    }

    private static String errorMessage(String response) {
        try {
            return new JSONObject(response).optString("message", "The server rejected this report.");
        } catch (JSONException exception) {
            return "The server rejected this report.";
        }
    }

    private static HttpResult execute(String method, String urlText, JSONObject body)
            throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(urlText).openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(15000);
            connection.setRequestProperty("Accept", "application/json");
            if (body != null) {
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setDoOutput(true);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream() : connection.getErrorStream();
            return new HttpResult(status, readResponse(stream));
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private static String readResponse(InputStream stream) throws IOException {
        if (stream == null) {
            return "";
        }
        StringBuilder response = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                response.append(line);
            }
        }
        return response.toString();
    }

    private static final class HttpResult {
        final int statusCode;
        final String body;

        HttpResult(int statusCode, String body) {
            this.statusCode = statusCode;
            this.body = body;
        }
    }

    private static final class SyncResult {
        final Long serverId;
        final String error;

        private SyncResult(Long serverId, String error) {
            this.serverId = serverId;
            this.error = error;
        }

        static SyncResult synced(Long serverId) {
            return new SyncResult(serverId, null);
        }

        static SyncResult failed(String error) {
            return new SyncResult(null, error);
        }
    }
}
