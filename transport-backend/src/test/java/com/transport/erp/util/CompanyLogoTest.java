package com.transport.erp.util;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class CompanyLogoTest {

    @Test
    void nullAndBlankBehaveAsKeepAndClear() {
        assertNull(CompanyLogo.normalizeForSave(null));
        assertEquals("", CompanyLogo.normalizeForSave("   "));
    }

    @Test
    void acceptsPngAndJpegDataUrls() {
        String png = "data:image/png;base64,iVBORw0KGgo=";
        String jpg = "data:image/jpeg;base64,/9j/4AAQ";
        assertEquals(png, CompanyLogo.normalizeForSave(png));
        assertEquals(jpg, CompanyLogo.normalizeForSave(jpg));
    }

    @Test
    void rejectsUnsupportedDataTypesAndJavascriptUrls() {
        assertThrows(IllegalArgumentException.class,
                () -> CompanyLogo.normalizeForSave("data:image/svg+xml;base64,PHN2Zz4="));
        assertThrows(IllegalArgumentException.class,
                () -> CompanyLogo.normalizeForSave("data:image/webp;base64,UklGRg=="));
        assertThrows(IllegalArgumentException.class,
                () -> CompanyLogo.normalizeForSave("javascript:alert(1)"));
    }

    @Test
    void rejectsOversizedDataUrl() {
        String big = "data:image/png;base64," + "A".repeat(350_001);
        assertThrows(IllegalArgumentException.class, () -> CompanyLogo.normalizeForSave(big));
    }
}
