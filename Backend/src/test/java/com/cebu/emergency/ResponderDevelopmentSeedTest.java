package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.security.crypto.password.PasswordEncoder;

class ResponderDevelopmentSeedTest {
    @Test
    void refreshesExistingDemoResponderSoItCanSignIn() throws Exception {
        ResponderRepository responders = org.mockito.Mockito.mock(ResponderRepository.class);
        PasswordEncoder passwordEncoder = org.mockito.Mockito.mock(PasswordEncoder.class);
        Responder existing = new Responder();
        existing.phone = "+639991112222";
        existing.passwordHash = "old-hash";
        existing.fullName = "Old Name";
        existing.unitType = "Old Type";
        existing.unitName = "Old Unit";
        existing.baseStation = "Old Station";
        existing.approvalStatus = "REJECTED";
        existing.rejectionReason = "Old rejection";
        existing.availability = "AVAILABLE";
        existing.phoneVerified = false;
        existing.active = false;

        when(responders.findAll()).thenReturn(List.of());
        when(responders.count()).thenReturn(1L);
        when(responders.existsByUnitName("Ginatilan Ambulance 2")).thenReturn(true);
        when(responders.findByPhone("+639991112222")).thenReturn(Optional.of(existing));
        when(passwordEncoder.encode("ResponderDemo2026!")).thenReturn("refreshed-hash");
        when(responders.save(any(Responder.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ApplicationRunner runner = new BackendConfiguration().seedDevelopmentResponders(
            responders, passwordEncoder, "+639991112222", "ResponderDemo2026!");
        runner.run(new DefaultApplicationArguments(new String[0]));

        assertEquals("Development Responder", existing.fullName);
        assertEquals("refreshed-hash", existing.passwordHash);
        assertEquals("Medical", existing.unitType);
        assertEquals("Development Responder", existing.unitName);
        assertEquals("Cebu City", existing.baseStation);
        assertEquals("APPROVED", existing.approvalStatus);
        assertNull(existing.rejectionReason);
        assertEquals("OFF_DUTY", existing.availability);
        assertTrue(existing.phoneVerified);
        assertTrue(existing.active);
        verify(responders).save(existing);
    }
}
