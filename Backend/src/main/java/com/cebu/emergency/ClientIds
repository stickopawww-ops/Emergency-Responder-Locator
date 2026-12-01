package com.cebu.emergency;

import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Validates the browser-generated client ID that acts as the "password" for a citizen's incident history.
 *
 * UUID.fromString is far too lenient for this: it accepts "1-1-1-1-1" and is case-insensitive, so short
 * guessable IDs were accepted and "ABC..." and "abc..." were stored as two different histories.
 * We require the canonical 8-4-4-4-12 layout, version 4 (what crypto.randomUUID() produces), and store the
 * lower-case canonical form.
 */
final class ClientIds {
    private static final Pattern CANONICAL =
        Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    private ClientIds() {}

    static String normalize(String input) {
        String value = input == null ? "" : input.trim();
        if (!CANONICAL.matcher(value).matches()) {
            throw new IllegalArgumentException("A valid client ID is required.");
        }
        UUID uuid = UUID.fromString(value);
        if (uuid.version() != 4) {
            throw new IllegalArgumentException("A valid client ID is required.");
        }
        return uuid.toString();
    }
}
