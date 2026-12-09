package com.cebu.emergency;

import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
class EmergencyAlertEventListener {
    private final EmergencyAlertWebSocketHandler handler;

    EmergencyAlertEventListener(EmergencyAlertWebSocketHandler handler) {
        this.handler = handler;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onIncidentChange(IncidentAlertEvent event) {
        handler.handleIncidentEvent(event);
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void onResponderLocation(ResponderLocationEvent event) {
        handler.handleResponderLocationEvent(event);
    }
}
