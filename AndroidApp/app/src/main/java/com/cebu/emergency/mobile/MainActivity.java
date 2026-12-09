package com.cebu.emergency.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String PREFERENCES = "responder_session";
    private static final String TOKEN_KEY = "bearer_token";
    private static final String RESPONDER_ID_KEY = "responder_id";
    private static final int LOCATION_PERMISSION_REQUEST = 41;
    private static final long LOCATION_TIMEOUT_MILLIS = 15000L;

    private final ExecutorService databaseExecutor = Executors.newSingleThreadExecutor();
    private final Handler locationHandler = new Handler(Looper.getMainLooper());
    private EditText fullNameInput;
    private EditText phoneInput;
    private EditText passwordInput;
    private EditText unitNameInput;
    private EditText baseStationInput;
    private EditText loginPhoneInput;
    private EditText loginPasswordInput;
    private EditText reportDescriptionInput;
    private EditText reportPhoneInput;
    private Spinner unitTypeInput;
    private Spinner reportCategoryInput;
    private Spinner reportPriorityInput;
    private Button registerButton;
    private Button loginButton;
    private Button submitReportButton;
    private Button attachLocationButton;
    private Button logoutButton;
    private Button resumeRegistrationDraftButton;
    private Button refreshDirectoryButton;
    private Button callEmergencyButton;
    private TextView statusText;
    private TextView reportCacheText;
    private TextView reportLocationText;
    private TextView directoryText;
    private LinearLayout registrationPanel;
    private LinearLayout loginPanel;
    private LinearLayout directoryPanel;
    private LinearLayout reportPanel;
    private ResponderApiClient apiClient;
    private SharedPreferences sessionPreferences;
    private String pendingRegistrationChallengeId;
    private String pendingRegistrationPhone;
    private String pendingRegistrationDevelopmentCode;
    private LocationManager locationManager;
    private LocationListener locationListener;
    private Runnable locationTimeout;
    private Location reportLocation;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        apiClient = new ResponderApiClient(BuildConfig.API_BASE_URL);
        sessionPreferences = getSharedPreferences(PREFERENCES, MODE_PRIVATE);
        bindViews();
        findViewById(R.id.registerTab).setOnClickListener(view -> showPanel(registrationPanel));
        findViewById(R.id.loginTab).setOnClickListener(view -> showPanel(loginPanel));
        findViewById(R.id.unitsTab).setOnClickListener(view -> {
            showPanel(directoryPanel);
            loadCachedDirectory();
            refreshResponderDirectory();
        });
        findViewById(R.id.reportTab).setOnClickListener(view -> {
            showPanel(reportPanel);
            loadCachedReports();
        });
        registerButton.setOnClickListener(view -> {
            if (pendingRegistrationChallengeId != null) {
                showCodeDialog(
                        "Verify phone number",
                        pendingRegistrationPhone,
                        pendingRegistrationDevelopmentCode,
                        pendingRegistrationChallengeId,
                        (dialog, code) -> submitRegistrationVerification(dialog, code));
            } else {
                submitRegistration();
            }
        });
        loginButton.setOnClickListener(view -> submitLogin());
        findViewById(R.id.forgotPasswordButton).setOnClickListener(view -> beginPasswordRecovery());
        logoutButton.setOnClickListener(view -> logout());
        submitReportButton.setOnClickListener(view -> saveEmergencyReport());
        attachLocationButton.setOnClickListener(view -> requestReportLocation());
        resumeRegistrationDraftButton.setOnClickListener(view -> restorePendingRegistrationDraft(true));
        refreshDirectoryButton.setOnClickListener(view -> refreshResponderDirectory());
        callEmergencyButton.setOnClickListener(view -> openEmergencyDialer());
        findViewById(R.id.syncReportsButton).setOnClickListener(view -> {
            statusText.setText("Queued reports will sync when a network is available.");
            EmergencyReportSyncWorker.enqueue(this);
        });

        showPanel(registrationPanel);
        restoreResponderSession();
        loadCachedReports();
        schedulePendingReports();
        restorePendingRegistrationDraft(false);
    }

    private void bindViews() {
        registrationPanel = findViewById(R.id.registrationPanel);
        loginPanel = findViewById(R.id.loginPanel);
        directoryPanel = findViewById(R.id.directoryPanel);
        reportPanel = findViewById(R.id.reportPanel);
        fullNameInput = findViewById(R.id.fullNameInput);
        phoneInput = findViewById(R.id.phoneInput);
        passwordInput = findViewById(R.id.passwordInput);
        unitTypeInput = findViewById(R.id.unitTypeInput);
        unitNameInput = findViewById(R.id.unitNameInput);
        baseStationInput = findViewById(R.id.baseStationInput);
        loginPhoneInput = findViewById(R.id.loginPhoneInput);
        loginPasswordInput = findViewById(R.id.loginPasswordInput);
        reportCategoryInput = findViewById(R.id.reportCategoryInput);
        reportDescriptionInput = findViewById(R.id.reportDescriptionInput);
        reportPhoneInput = findViewById(R.id.reportPhoneInput);
        reportPriorityInput = findViewById(R.id.reportPriorityInput);
        registerButton = findViewById(R.id.registerButton);
        loginButton = findViewById(R.id.loginButton);
        submitReportButton = findViewById(R.id.submitReportButton);
        attachLocationButton = findViewById(R.id.attachLocationButton);
        logoutButton = findViewById(R.id.logoutButton);
        resumeRegistrationDraftButton = findViewById(R.id.resumeRegistrationDraftButton);
        refreshDirectoryButton = findViewById(R.id.refreshDirectoryButton);
        callEmergencyButton = findViewById(R.id.callEmergencyButton);
        statusText = findViewById(R.id.statusText);
        reportCacheText = findViewById(R.id.reportCacheText);
        reportLocationText = findViewById(R.id.reportLocationText);
        directoryText = findViewById(R.id.directoryText);
    }

    private void showPanel(LinearLayout selected) {
        registrationPanel.setVisibility(selected == registrationPanel ? View.VISIBLE : View.GONE);
        loginPanel.setVisibility(selected == loginPanel ? View.VISIBLE : View.GONE);
        directoryPanel.setVisibility(selected == directoryPanel ? View.VISIBLE : View.GONE);
        reportPanel.setVisibility(selected == reportPanel ? View.VISIBLE : View.GONE);
    }

    private void submitRegistration() {
        String fullName = fullNameInput.getText().toString().trim();
        String phoneDigits = phoneInput.getText().toString().replaceAll("\\D", "");
        String password = passwordInput.getText().toString();
        if (fullName.isEmpty()) {
            fullNameInput.setError("Enter your full name.");
            fullNameInput.requestFocus();
            return;
        }
        if (!phoneDigits.matches("\\d{10}")) {
            phoneInput.setError("Enter a valid 10-digit mobile number.");
            phoneInput.requestFocus();
            return;
        }
        if (password.length() < 8) {
            passwordInput.setError("Password must be at least 8 characters.");
            passwordInput.requestFocus();
            return;
        }

        String phone = "+63" + phoneDigits;
        String unitType = unitTypeInput.getSelectedItem().toString();
        String unitName = unitNameInput.getText().toString().trim();
        String baseStation = baseStationInput.getText().toString().trim();
        ResponderApiClient.Registration registration = new ResponderApiClient.Registration(
                fullName,
                phone,
                password,
                unitType,
                unitName,
                baseStation);
        PendingRegistration draft = new PendingRegistration(
                phone, fullName, unitType, unitName, baseStation, System.currentTimeMillis());

        hideKeyboard();
        setRegistrationSubmitting(true);
        statusText.setText("Submitting registration...");
        apiClient.register(registration, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    setRegistrationSubmitting(false);
                    pendingRegistrationChallengeId = response.optString("challengeId", null);
                    pendingRegistrationPhone = phone;
                    pendingRegistrationDevelopmentCode = response.optString("developmentCode", "");
                    if (pendingRegistrationChallengeId == null
                            || pendingRegistrationChallengeId.isEmpty()) {
                        statusText.setText("The backend did not return a verification challenge.");
                        return;
                    }
                    databaseExecutor.execute(() -> MobileDatabase.getInstance(getApplicationContext())
                            .mobileDao().deletePendingRegistration(phone));
                    resumeRegistrationDraftButton.setVisibility(View.GONE);
                    showCodeDialog(
                            "Verify phone number",
                            phone,
                            pendingRegistrationDevelopmentCode,
                            pendingRegistrationChallengeId,
                            (dialog, code) -> submitRegistrationVerification(dialog, code));
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    setRegistrationSubmitting(false);
                    statusText.setText(message);
                });
            }

            @Override
            public void onNetworkError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    setRegistrationSubmitting(false);
                    passwordInput.setText("");
                    saveRegistrationDraft(draft, message);
                });
            }
        });
    }

    private void saveRegistrationDraft(PendingRegistration draft, String networkError) {
        databaseExecutor.execute(() -> {
            MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().savePendingRegistration(draft);
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                resumeRegistrationDraftButton.setVisibility(View.VISIBLE);
                statusText.setText(networkError + "\nRegistration details saved offline. For your security, the password was cleared and was not saved. Re-enter it when you reconnect, then tap Register.");
            });
        });
    }

    private void restorePendingRegistrationDraft(boolean showStatus) {
        databaseExecutor.execute(() -> {
            PendingRegistration draft = MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().pendingRegistration();
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                if (draft == null) {
                    resumeRegistrationDraftButton.setVisibility(View.GONE);
                    if (showStatus) {
                        statusText.setText("There is no saved registration draft.");
                    }
                    return;
                }
                fullNameInput.setText(draft.fullName);
                phoneInput.setText(draft.phone.replaceFirst("^\\+63", ""));
                unitNameInput.setText(draft.unitName == null ? "" : draft.unitName);
                baseStationInput.setText(draft.baseStation == null ? "" : draft.baseStation);
                passwordInput.setText("");
                for (int index = 0; index < unitTypeInput.getCount(); index++) {
                    if (draft.unitType.equalsIgnoreCase(unitTypeInput.getItemAtPosition(index).toString())) {
                        unitTypeInput.setSelection(index);
                        break;
                    }
                }
                resumeRegistrationDraftButton.setVisibility(View.GONE);
                statusText.setText("Saved registration draft loaded. Re-enter the password and submit when online.");
            });
        });
    }

    private void submitRegistrationVerification(AlertDialog dialog, String code) {
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        statusText.setText("Verifying phone number...");
        apiClient.verify(pendingRegistrationChallengeId, code, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    dialog.dismiss();
                    pendingRegistrationChallengeId = null;
                    pendingRegistrationPhone = null;
                    pendingRegistrationDevelopmentCode = null;
                    passwordInput.setText("");
                    statusText.setText(
                            "Phone verified. Your responder account is waiting for admin approval.");
                    new AlertDialog.Builder(MainActivity.this)
                            .setTitle("Phone verified")
                            .setMessage("Your account is registered and waiting for admin approval.")
                            .setPositiveButton("Sign in", (alert, which) -> showPanel(loginPanel))
                            .setNegativeButton("OK", null)
                            .show();
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    statusText.setText(message);
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                });
            }
        });
    }

    private void submitLogin() {
        String digits = loginPhoneInput.getText().toString().replaceAll("\\D", "");
        String password = loginPasswordInput.getText().toString();
        if (!digits.matches("\\d{10}")) {
            loginPhoneInput.setError("Enter a valid 10-digit mobile number.");
            loginPhoneInput.requestFocus();
            return;
        }
        if (password.isEmpty()) {
            loginPasswordInput.setError("Enter your password.");
            loginPasswordInput.requestFocus();
            return;
        }
        hideKeyboard();
        loginButton.setEnabled(false);
        statusText.setText("Checking responder account...");
        apiClient.login("+63" + digits, password, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    loginButton.setEnabled(true);
                    String challengeId = response.optString("challengeId", "");
                    if (challengeId.isEmpty()) {
                        statusText.setText("The backend did not return a sign-in challenge.");
                        return;
                    }
                    showCodeDialog(
                            "Verify sign in",
                            response.optString("maskedPhone", "+63" + digits),
                            response.optString("developmentCode", ""),
                            challengeId,
                            (dialog, code) -> verifyResponderLogin(dialog, challengeId, code));
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    loginButton.setEnabled(true);
                    statusText.setText(message);
                });
            }
        });
    }

    private void verifyResponderLogin(AlertDialog dialog, String challengeId, String code) {
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        statusText.setText("Verifying sign in...");
        apiClient.verifyLogin(challengeId, code, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    dialog.dismiss();
                    loginPasswordInput.setText("");
                    saveSession(response);
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    statusText.setText(message);
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                });
            }
        });
    }

    private void beginPasswordRecovery() {
        String digits = loginPhoneInput.getText().toString().replaceAll("\\D", "");
        if (!digits.matches("\\d{10}")) {
            loginPhoneInput.setError("Enter your 10-digit mobile number first.");
            loginPhoneInput.requestFocus();
            return;
        }
        String phone = "+63" + digits;
        statusText.setText("Requesting a password reset code...");
        apiClient.requestPasswordReset(phone, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    String challengeId = response.optString("challengeId", "");
                    if (challengeId.isEmpty()) {
                        statusText.setText("The backend did not return a recovery challenge.");
                        return;
                    }
                    showCodeDialog(
                            "Password recovery",
                            "If this number is eligible, enter the code sent to " + phone + ".",
                            response.optString("developmentCode", ""),
                            challengeId,
                            (dialog, code) -> verifyPasswordReset(dialog, challengeId, code));
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> statusText.setText(message));
            }
        });
    }

    private void verifyPasswordReset(AlertDialog dialog, String challengeId, String code) {
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
        statusText.setText("Verifying recovery code...");
        apiClient.verifyPasswordReset(challengeId, code, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    dialog.dismiss();
                    String resetToken = response.optString("resetToken", "");
                    if (resetToken.isEmpty()) {
                        statusText.setText("The backend did not return a password reset token.");
                        return;
                    }
                    showNewPasswordDialog(resetToken);
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    statusText.setText(message);
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                });
            }
        });
    }

    private void showNewPasswordDialog(String resetToken) {
        EditText newPassword = new EditText(this);
        newPassword.setHint("New password (8+ characters and a number)");
        newPassword.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        newPassword.setFilters(new InputFilter[] {new InputFilter.LengthFilter(100)});
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Set a new password")
                .setView(newPassword)
                .setPositiveButton("Update", null)
                .setNegativeButton("Cancel", null)
                .create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                .setOnClickListener(view -> {
                    String password = newPassword.getText().toString();
                    if (password.length() < 8 || !password.matches(".*\\d.*")) {
                        newPassword.setError("Use at least 8 characters and one number.");
                        return;
                    }
                    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
                    apiClient.completePasswordReset(
                            resetToken, password, new ResponderApiClient.Callback() {
                                @Override
                                public void onSuccess(JSONObject response) {
                                    runOnUiThread(() -> {
                                        if (isFinishing() || isDestroyed()) {
                                            return;
                                        }
                                        dialog.dismiss();
                                        statusText.setText("Password updated. Sign in with your new password.");
                                        loginPasswordInput.setText("");
                                    });
                                }

                                @Override
                                public void onError(String message) {
                                    runOnUiThread(() -> {
                                        if (isFinishing() || isDestroyed()) {
                                            return;
                                        }
                                        statusText.setText(message);
                                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
                                    });
                                }
                            });
                }));
        dialog.show();
    }

    private void showCodeDialog(
            String title,
            String recipient,
            String developmentCode,
            String challengeId,
            CodeHandler handler) {
        EditText codeInput = new EditText(this);
        codeInput.setHint("6-digit code");
        codeInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        codeInput.setFilters(new InputFilter[] {new InputFilter.LengthFilter(6)});
        String message = recipient;
        if (developmentCode != null && !developmentCode.isEmpty()) {
            message = "Development verification code: " + developmentCode
                    + "\n\nDevelopment mode only. No SMS was sent.";
        }
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage(message)
                .setView(codeInput)
                .setPositiveButton("Verify", null)
                .setNegativeButton("Cancel", (alert, which) ->
                        statusText.setText("Verification was not completed."))
                .create();
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                .setOnClickListener(view -> {
                    String code = codeInput.getText().toString().trim();
                    if (!code.matches("\\d{6}")) {
                        codeInput.setError("Enter all six digits.");
                        return;
                    }
                    handler.submit(dialog, code);
                }));
        dialog.show();
    }

    private void saveSession(JSONObject response) {
        try {
            String token = response.getString("token");
            JSONObject responder = response.getJSONObject("responder");
            long responderId = responder.getLong("id");
            sessionPreferences.edit()
                    .putString(TOKEN_KEY, token)
                    .putLong(RESPONDER_ID_KEY, responderId)
                    .apply();
            cacheResponder(responder);
            statusText.setText("Signed in as " + responder.optString("fullName", "responder") + ".");
            logoutButton.setVisibility(View.VISIBLE);
            showPanel(loginPanel);
        } catch (JSONException exception) {
            statusText.setText("The backend returned an incomplete responder session.");
        }
    }

    private void restoreResponderSession() {
        String token = sessionPreferences.getString(TOKEN_KEY, null);
        if (token == null || token.isEmpty()) {
            return;
        }
        logoutButton.setVisibility(View.VISIBLE);
        statusText.setText("Checking saved responder session...");
        apiClient.getResponder(token, new ResponderApiClient.Callback() {
            @Override
            public void onSuccess(JSONObject response) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    cacheResponder(response);
                    statusText.setText("Signed in as "
                            + response.optString("fullName", "responder") + ".");
                    logoutButton.setVisibility(View.VISIBLE);
                });
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    if (message.toLowerCase().contains("unauthorized")
                            || message.toLowerCase().contains("session")) {
                        sessionPreferences.edit().clear().apply();
                        logoutButton.setVisibility(View.GONE);
                        statusText.setText("Saved session expired. Please sign in again.");
                    } else {
                        long responderId = sessionPreferences.getLong(RESPONDER_ID_KEY, -1L);
                        displayCachedResponder(responderId);
                        statusText.setText("Offline. Showing the last cached responder profile.");
                    }
                });
            }
        });
    }

    private void cacheResponder(JSONObject responder) {
        try {
            CachedResponder cached = new CachedResponder();
            cached.responderId = responder.getLong("id");
            cached.fullName = responder.optString("fullName", "");
            cached.unitType = responder.optString("unitType", null);
            cached.unitName = responder.optString("unitName", null);
            cached.baseStation = responder.optString("baseStation", null);
            cached.approvalStatus = responder.optString("approvalStatus", null);
            cached.availability = responder.optString("availability", null);
            cached.cachedAtMillis = System.currentTimeMillis();
            databaseExecutor.execute(() ->
                    MobileDatabase.getInstance(getApplicationContext()).mobileDao().saveResponder(cached));
        } catch (JSONException ignored) {
            statusText.setText("Could not cache the responder profile.");
        }
    }

    private void displayCachedResponder(long responderId) {
        if (responderId < 0) {
            return;
        }
        databaseExecutor.execute(() -> {
            CachedResponder cached = MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().responder(responderId);
            if (cached != null) {
                runOnUiThread(() -> statusText.setText("Offline profile: " + cached.fullName
                        + " (" + safe(cached.unitType) + "), last cached "
                        + DateFormat.getDateTimeInstance().format(new Date(cached.cachedAtMillis)) + "."));
            }
        });
    }

    private void logout() {
        String token = sessionPreferences.getString(TOKEN_KEY, null);
        sessionPreferences.edit().clear().apply();
        logoutButton.setVisibility(View.GONE);
        statusText.setText("Signed out.");
        if (token != null && !token.isEmpty()) {
            apiClient.logout(token, new ResponderApiClient.Callback() {
                @Override
                public void onSuccess(JSONObject response) {
                    // The local session is already cleared; the backend revocation is best effort
                    // while offline.
                }

                @Override
                public void onError(String message) {
                    // Keep the user signed out locally if the device has no connection.
                }
            });
        }
    }

    private void loadCachedDirectory() {
        databaseExecutor.execute(() -> {
            List<CachedResponderUnit> units = MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().responderUnits();
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    if (units.isEmpty()) {
                        directoryText.setText("No responder directory is saved on this device yet. Connect to the internet and refresh.");
                    } else {
                        showResponderDirectory(units);
                    }
                }
            });
        });
    }

    private void refreshResponderDirectory() {
        directoryText.setText("Refreshing the public responder directory...");
        apiClient.getResponderDirectory(new ResponderApiClient.DirectoryCallback() {
            @Override
            public void onSuccess(JSONArray responders) {
                try {
                    long cachedAtMillis = System.currentTimeMillis();
                    List<CachedResponderUnit> units = new ArrayList<>();
                    for (int index = 0; index < responders.length(); index++) {
                        JSONObject responder = responders.getJSONObject(index);
                        CachedResponderUnit unit = new CachedResponderUnit();
                        unit.responderId = responder.getLong("id");
                        unit.fullName = responder.optString("fullName", "");
                        unit.unitType = responder.optString("unitType", null);
                        unit.unitName = responder.optString("unitName", null);
                        unit.baseStation = responder.optString("baseStation", null);
                        unit.availability = responder.optString("availability", null);
                        unit.cachedAtMillis = cachedAtMillis;
                        units.add(unit);
                    }
                    databaseExecutor.execute(() -> {
                        MobileDatabase database = MobileDatabase.getInstance(getApplicationContext());
                        database.runInTransaction(() -> {
                            database.mobileDao().deleteResponderUnits();
                            if (!units.isEmpty()) {
                                database.mobileDao().saveResponderUnits(units);
                            }
                        });
                        runOnUiThread(() -> {
                            if (!isFinishing() && !isDestroyed()) {
                                showResponderDirectory(units);
                            }
                        });
                    });
                } catch (JSONException exception) {
                    runOnUiThread(() -> {
                        if (!isFinishing() && !isDestroyed()) {
                            directoryText.setText("The responder directory response was invalid. Any saved directory remains available offline.");
                        }
                    });
                }
            }

            @Override
            public void onError(String message) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        directoryText.setText(message + "\n\nShowing the last directory saved on this device, if available.");
                        loadCachedDirectory();
                    }
                });
            }

            @Override
            public void onNetworkError(String message) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        directoryText.setText(message);
                        loadCachedDirectory();
                    }
                });
            }
        });
    }

    private void showResponderDirectory(List<CachedResponderUnit> units) {
        if (units.isEmpty()) {
            directoryText.setText("No approved, on-duty responder units were returned by the backend.");
            return;
        }
        StringBuilder text = new StringBuilder();
        long cachedAtMillis = units.get(0).cachedAtMillis;
        text.append("Saved on this device: ")
                .append(DateFormat.getDateTimeInstance().format(new Date(cachedAtMillis)))
                .append("\n\n");
        for (CachedResponderUnit unit : units) {
            String displayName = unit.unitName == null || unit.unitName.trim().isEmpty()
                    ? unit.fullName : unit.unitName;
            text.append(displayName);
            if (unit.unitType != null && !unit.unitType.trim().isEmpty()) {
                text.append(" - ").append(unit.unitType);
            }
            if (unit.baseStation != null && !unit.baseStation.trim().isEmpty()) {
                text.append("\nBase station: ").append(unit.baseStation);
            }
            if (unit.availability != null && !unit.availability.trim().isEmpty()) {
                text.append("\nAvailability: ").append(unit.availability.replace('_', ' '));
            }
            text.append("\n\n");
        }
        directoryText.setText(text.toString().trim());
    }

    private void openEmergencyDialer() {
        Intent dialIntent = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:911"));
        try {
            startActivity(dialIntent);
        } catch (ActivityNotFoundException exception) {
            statusText.setText("No phone dialer is available on this device.");
        }
    }

    private void saveEmergencyReport() {
        String description = reportDescriptionInput.getText().toString().trim();
        String enteredPhone = reportPhoneInput.getText().toString().replaceAll("\\D", "");
        if (!enteredPhone.isEmpty() && !enteredPhone.matches("\\d{10}")) {
            reportPhoneInput.setError("Enter a valid 10-digit mobile number or leave blank.");
            reportPhoneInput.requestFocus();
            return;
        }
        String requesterPhone = enteredPhone.isEmpty() ? null : "+63" + enteredPhone;
        String priority = reportPriorityInput.getSelectedItemPosition() == 1 ? "HIGH" : "NORMAL";
        EmergencyReport report = new EmergencyReport(
                UUID.randomUUID().toString(),
                reportCategoryInput.getSelectedItem().toString(),
                description.isEmpty() ? null : description,
                requesterPhone,
                priority,
                System.currentTimeMillis());
        if (reportLocation != null) {
            report.latitude = reportLocation.getLatitude();
            report.longitude = reportLocation.getLongitude();
        }
        submitReportButton.setEnabled(false);
        statusText.setText("Saving report on this device...");
        databaseExecutor.execute(() -> {
            MobileDatabase.getInstance(getApplicationContext()).mobileDao().saveReport(report);
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                submitReportButton.setEnabled(true);
                reportDescriptionInput.setText("");
                reportLocation = null;
                reportLocationText.setText("No location attached.");
                statusText.setText("Emergency report saved locally. Sync will retry when connected.");
                EmergencyReportSyncWorker.enqueue(this);
                loadCachedReports();
            });
        });
    }

    private void requestReportLocation() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                        != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            }, LOCATION_PERMISSION_REQUEST);
            return;
        }
        beginLocationCapture();
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != LOCATION_PERMISSION_REQUEST) {
            return;
        }
        boolean granted = false;
        for (int result : grantResults) {
            if (result == PackageManager.PERMISSION_GRANTED) {
                granted = true;
                break;
            }
        }
        if (granted) {
            beginLocationCapture();
        } else {
            statusText.setText("Location permission was denied. You can still save the report without a location.");
        }
    }

    private void beginLocationCapture() {
        boolean fineLocationGranted =
                checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        List<String> providers = new ArrayList<>();
        if (fineLocationGranted) {
            providers.add(LocationManager.GPS_PROVIDER);
        }
        providers.add(LocationManager.NETWORK_PROVIDER);

        locationListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location location) {
                long locationAgeMillis = System.currentTimeMillis() - location.getTime();
                if (locationAgeMillis < 0 || locationAgeMillis > 120000L) {
                    return;
                }
                finishLocationCapture();
                reportLocation = new Location(location);
                String accuracy = location.hasAccuracy()
                        ? String.format(java.util.Locale.US, " (accuracy about +/- %.0f m)", location.getAccuracy())
                        : "";
                reportLocationText.setText(String.format(
                        java.util.Locale.US,
                        "Location attached: %.5f, %.5f%s",
                        location.getLatitude(),
                        location.getLongitude(),
                        accuracy));
                statusText.setText("Location attached to this report. It will be sent when the report syncs.");
            }

            @Override
            public void onProviderEnabled(String provider) {
            }

            @Override
            public void onProviderDisabled(String provider) {
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onStatusChanged(String provider, int status, Bundle extras) {
            }
        };

        boolean requested = false;
        try {
            for (String provider : providers) {
                if (locationManager.isProviderEnabled(provider)) {
                    locationManager.requestLocationUpdates(
                            provider, 0L, 0f, locationListener, Looper.getMainLooper());
                    requested = true;
                }
            }
        } catch (SecurityException exception) {
            finishLocationCapture();
            statusText.setText("Location permission is unavailable. You can still save the report without a location.");
            return;
        } catch (IllegalArgumentException exception) {
            finishLocationCapture();
            statusText.setText("This device cannot provide a location right now.");
            return;
        }

        if (!requested) {
            finishLocationCapture();
            statusText.setText("Turn on device location to attach coordinates. You can still save the report without them.");
            return;
        }

        reportLocationText.setText("Getting a location fix (up to 15 seconds)...");
        statusText.setText("Waiting for device location...");
        locationTimeout = () -> {
            finishLocationCapture();
            statusText.setText("Location unavailable. You can retry or save the report without coordinates.");
            reportLocationText.setText("No location attached.");
        };
        locationHandler.postDelayed(locationTimeout, LOCATION_TIMEOUT_MILLIS);
    }

    private void finishLocationCapture() {
        if (locationTimeout != null) {
            locationHandler.removeCallbacks(locationTimeout);
            locationTimeout = null;
        }
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (SecurityException exception) {
                statusText.setText("Location permission changed while reading coordinates.");
            }
        }
        locationListener = null;
    }

    @Override
    protected void onDestroy() {
        finishLocationCapture();
        databaseExecutor.shutdown();
        super.onDestroy();
    }

    private void loadCachedReports() {
        databaseExecutor.execute(() -> {
            List<EmergencyReport> reports = MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().allReports();
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                if (reports.isEmpty()) {
                    reportCacheText.setText("No saved emergency reports.");
                    return;
                }
                StringBuilder summary = new StringBuilder("Saved reports:\n");
                int limit = Math.min(reports.size(), 20);
                for (int i = 0; i < limit; i++) {
                    EmergencyReport report = reports.get(i);
                    summary.append("• ").append(report.category)
                            .append(" — ").append(report.syncStatus);
                    if (report.lastError != null && !report.lastError.isEmpty()) {
                        summary.append(" (").append(report.lastError).append(')');
                    }
                    summary.append('\n');
                }
                reportCacheText.setText(summary.toString());
            });
        });
    }

    private void schedulePendingReports() {
        databaseExecutor.execute(() -> {
            if (!MobileDatabase.getInstance(getApplicationContext())
                    .mobileDao().queuedReports().isEmpty()) {
                EmergencyReportSyncWorker.enqueue(getApplicationContext());
            }
        });
    }

    private void setRegistrationSubmitting(boolean submitting) {
        registerButton.setEnabled(!submitting);
        registerButton.setText(submitting ? "Submitting..." : "Register");
    }

    private void hideKeyboard() {
        View focusedView = getCurrentFocus();
        if (focusedView != null) {
            InputMethodManager inputMethodManager =
                    (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            inputMethodManager.hideSoftInputFromWindow(focusedView.getWindowToken(), 0);
        }
    }

    private static String safe(String value) {
        return value == null || value.isEmpty() ? "responder unit" : value;
    }

    private interface CodeHandler {
        void submit(AlertDialog dialog, String code);
    }
}
