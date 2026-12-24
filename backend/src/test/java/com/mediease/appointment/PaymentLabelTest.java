package com.mediease.appointment;

import static com.mediease.appointment.AppointmentService.BAD_UPI_ID;
import static com.mediease.appointment.AppointmentService.FULL_NUMBER;
import static com.mediease.appointment.AppointmentService.methodLabelProblem;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** How a payment may be labelled: never with a full card or account number. */
class PaymentLabelTest {

    @Test
    void theLabelsTheAppWritesAreAccepted() {
        assertThat(methodLabelProblem("upi", "UPI · QR")).isNull();
        assertThat(methodLabelProblem("upi", "UPI · asha.rao@okdemo")).isNull();
        assertThat(methodLabelProblem("card", "Visa •••• 4242")).isNull();
        assertThat(methodLabelProblem("netbanking", "Net banking · HDFC Bank")).isNull();
        assertThat(methodLabelProblem("wallet", "Wallet · Paytm")).isNull();
        assertThat(methodLabelProblem("card", null)).isNull();
    }

    @Test
    void aUpiIdMayBeAMobileNumber() {
        assertThat(methodLabelProblem("upi", "UPI · 9876543210@ybl")).isNull();
        assertThat(methodLabelProblem("upi", "UPI · 9876543210@paytm")).isNull();
        assertThat(methodLabelProblem("upi", "UPI · 919876543210@upi")).isNull();
    }

    @Test
    void aFullCardNumberIsRefusedHoweverItIsWritten() {
        for (String number : new String[] {"4242424242424242", "4242 4242 4242 4242", "4242-4242-4242-4242",
                "4242.4242.4242.4242", "4242/4242/4242/4242", "4242,4242,4242,4242", "4242_4242_4242_4242",
                "4242 4242 4242 4242", "4242 4242 4242 4242", "４２４２４２４２４２"}) {
            assertThat(methodLabelProblem("card", "Card " + number)).as(number).isEqualTo(FULL_NUMBER);
            assertThat(methodLabelProblem("netbanking", "Net banking · " + number)).as(number).isEqualTo(FULL_NUMBER);
        }
        assertThat(methodLabelProblem("upi", "UPI · 4242424242424242@ybl")).isEqualTo(FULL_NUMBER);
    }

    @Test
    void aUpiLabelMustBeAUpiId() {
        assertThat(methodLabelProblem("upi", "Visa •••• 4242")).isEqualTo(BAD_UPI_ID);
        assertThat(methodLabelProblem("upi", "UPI · name")).isEqualTo(BAD_UPI_ID);
        assertThat(methodLabelProblem("upi", "UPI · <img src=x onerror=alert(1)>")).isEqualTo(BAD_UPI_ID);
        assertThat(methodLabelProblem("upi", "UPI · ９８７６@ybl")).isEqualTo(BAD_UPI_ID);
    }
}
