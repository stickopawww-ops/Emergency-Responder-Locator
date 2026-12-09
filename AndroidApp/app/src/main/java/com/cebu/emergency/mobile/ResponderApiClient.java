package com.cebu.emergency.mobile;

import org.json.JSONException;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class ResponderApiClient {
    private static final ExecutorService NETWORK_EXECUTOR = Executors.newSingleThreadExecutor();
    private final String baseUrl;

    ResponderApiClient(String baseUrl) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
    }

    void register(Registration registration, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("fullName", registration.fullName);
            body.put("phone", registration.phone);
            body.put("password", registration.password);
            body.put("unitType", registration.unitType);
            body.put("unitName", registration.unitName);
            body.put("baseStation", registration.baseStation);
        } catch (JSONException exception) {
            callback.onError("Could not prepare registration.");
            return;
        }
        post("api/auth/responders/register", body, callback);
    }

    void verify(String challengeId, String code, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("challengeId", challengeId);
            body.put("code", code);
        } catch (JSONException exception) {
            callback.onError("Could not prepare verification.");
            return;
        }
        post("api/auth/responders/verify", body, callback);
    }

    void login(String phone, String password, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("phone", phone);
            body.put("password", password);
        } catch (JSONException exception) {
            callback.onError("Could not prepare sign in.");
            return;
        }
        post("api/auth/responders/login", body, callback);
    }

    void verifyLogin(String challengeId, String code, Callback callback) {
        postVerify("api/auth/responders/login/verify", challengeId, code, callback);
    }

    void requestPasswordReset(String phone, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("phone", phone);
        } catch (JSONException exception) {
            callback.onError("Could not prepare the password recovery request.");
            return;
        }
        post("api/auth/responders/password-reset/request", body, callback);
    }

    void verifyPasswordReset(String challengeId, String code, Callback callback) {
        postVerify("api/auth/responders/password-reset/verify", challengeId, code, callback);
    }

    void completePasswordReset(String resetToken, String newPassword, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("resetToken", resetToken);
            body.put("newPassword", newPassword);
        } catch (JSONException exception) {
            callback.onError("Could not prepare the password update.");
            return;
        }
        post("api/auth/responders/password-reset/complete", body, callback);
    }

    void getResponder(String token, Callback callback) {
        request("GET", "api/responder/me", null, token, callback);
    }

    void getResponderDirectory(DirectoryCallback callback) {
        NETWORK_EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(baseUrl + "api/responders").openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setRequestProperty("Accept", "application/json");

                int statusCode = connection.getResponseCode();
                InputStream stream = statusCode >= 200 && statusCode < 300
                        ? connection.getInputStream()
                        : connection.getErrorStream();
                String responseText = readResponse(stream);
                if (statusCode < 200 || statusCode >= 300) {
                    callback.onError(errorMessage(responseText));
                    return;
                }
                callback.onSuccess(new JSONArray(responseText));
            } catch (IOException exception) {
                callback.onNetworkError("Cannot connect to the backend at " + baseUrl
                        + ". Showing any responder units saved on this device.");
            } catch (JSONException exception) {
                callback.onError("The backend returned an invalid responder directory.");
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        });
    }

    void logout(String token, Callback callback) {
        request("POST", "api/responder/logout", new JSONObject(), token, callback);
    }

    private void postVerify(String path, String challengeId, String code, Callback callback) {
        JSONObject body = new JSONObject();
        try {
            body.put("challengeId", challengeId);
            body.put("code", code);
        } catch (JSONException exception) {
            callback.onError("Could not prepare verification.");
            return;
        }
        post(path, body, callback);
    }

    private void post(String path, JSONObject body, Callback callback) {
        request("POST", path, body, null, callback);
    }

    private void request(
            String method,
            String path,
            JSONObject body,
            String bearerToken,
            Callback callback) {
        NETWORK_EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(baseUrl + path).openConnection();
                connection.setRequestMethod(method);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setRequestProperty("Accept", "application/json");
                if (bearerToken != null && !bearerToken.isEmpty()) {
                    connection.setRequestProperty("Authorization", "Bearer " + bearerToken);
                }
                if (body != null) {
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    connection.setDoOutput(true);
                    byte[] requestBody = body.toString().getBytes(StandardCharsets.UTF_8);
                    try (OutputStream output = connection.getOutputStream()) {
                        output.write(requestBody);
                    }
                }

                int statusCode = connection.getResponseCode();
                InputStream stream = statusCode >= 200 && statusCode < 300
                        ? connection.getInputStream()
                        : connection.getErrorStream();
                String responseText = readResponse(stream);
                if (statusCode < 200 || statusCode >= 300) {
                    callback.onError(errorMessage(responseText));
                    return;
                }
                callback.onSuccess(responseText.trim().isEmpty()
                        ? new JSONObject()
                        : new JSONObject(responseText));
            } catch (IOException exception) {
                callback.onNetworkError("Cannot connect to the backend at " + baseUrl
                        + ". Check the server and network address.");
            } catch (JSONException exception) {
                callback.onError("The backend returned an invalid response.");
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        });
    }

    private static String errorMessage(String responseText) {
        try {
            return new JSONObject(responseText).optString(
                    "message", "The request could not be completed.");
        } catch (JSONException exception) {
            return "The request could not be completed.";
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

    interface Callback {
        void onSuccess(JSONObject response);

        void onError(String message);

        default void onNetworkError(String message) {
            onError(message);
        }
    }

    interface DirectoryCallback {
        void onSuccess(JSONArray responders);

        void onError(String message);

        void onNetworkError(String message);
    }

    static final class Registration {
        final String fullName;
        final String phone;
        final String password;
        final String unitType;
        final String unitName;
        final String baseStation;

        Registration(
                String fullName,
                String phone,
                String password,
                String unitType,
                String unitName,
                String baseStation) {
            this.fullName = fullName;
            this.phone = phone;
            this.password = password;
            this.unitType = unitType;
            this.unitName = unitName;
            this.baseStation = baseStation;
        }
    }
}
