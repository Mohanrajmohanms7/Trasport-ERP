package com.transport.erp.util;

/**
 * Validates and normalizes a company logo value before saving.
 * Accepts:
 * - null -> caller keeps existing logo unchanged
 * - "" / blank -> clears the logo
 * - data:image/(png|jpeg|jpg|webp);base64,... (max ~260 KB raw -> ~350k chars)
 * - safe relative path / stored filename (no javascript:, data:text, etc.)
 */
public final class CompanyLogo {

    private static final int MAX_DATA_URL_LENGTH = 350_000;

    private CompanyLogo() {}

    public static String normalizeForSave(String raw) {
        if (raw == null) return null;
        String v = raw.trim();
        if (v.isEmpty()) return "";
        if (v.startsWith("data:")) {
            if (!v.matches("^data:image/(png|jpeg|jpg);base64,[A-Za-z0-9+/=\\r\\n]+$")) {
                throw new IllegalArgumentException("Logo must be a PNG or JPG image.");
            }
            if (v.length() > MAX_DATA_URL_LENGTH) {
                throw new IllegalArgumentException("Logo image is too large (max ~250 KB after resize).");
            }
            return v;
        }
        String lower = v.toLowerCase();
        if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) {
            throw new IllegalArgumentException("Invalid logo URL.");
        }
        return v;
    }
}
