package com.cebu.emergency;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class BackendConfigurationTest {
    @Test
    void assignsTheMappedRuralHealthUnitLocationOnlyWhenCoordinatesAreMissing() {
        Responder ruralHealthUnit = new Responder();
        ruralHealthUnit.baseStation = "Ginatilan Rural Health Unit";

        BackendConfiguration.setDevelopmentRhuLocation(ruralHealthUnit);

        assertEquals(9.5701768, ruralHealthUnit.latitude);
        assertEquals(123.3115652, ruralHealthUnit.longitude);

        ruralHealthUnit.latitude = 9.6;
        ruralHealthUnit.longitude = 123.4;
        BackendConfiguration.setDevelopmentRhuLocation(ruralHealthUnit);

        assertEquals(9.6, ruralHealthUnit.latitude);
        assertEquals(123.4, ruralHealthUnit.longitude);
    }

    @Test
    void doesNotAssignRuralHealthUnitCoordinatesToOtherStations() {
        Responder otherUnit = new Responder();
        otherUnit.baseStation = "Ginatilan Municipal Health Office";

        BackendConfiguration.setDevelopmentRhuLocation(otherUnit);

        assertEquals(null, otherUnit.latitude);
        assertEquals(null, otherUnit.longitude);
    }
}
