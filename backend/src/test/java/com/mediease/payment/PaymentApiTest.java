package com.mediease.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.ClinicTest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The patient's payments and receipts (B5). Every payment is simulated. */
class PaymentApiTest extends ClinicTest {

    @Test
    void paymentsAreListedWithTotalsFiltersAndTheVisitsDueAtTheClinic() throws Exception {
        Person patient = patient("Lata Menon");
        Person doctor = doctor(true);
        LocalDate day = today().plusDays(4);
        Map<String, Object> first = booking(doctor, day, "09:00", "in-person", "upi");
        first.put("coupon", "WELCOME50");
        Map<String, Object> upi = book(patient, first);
        Map<String, Object> body = booking(doctor, day, "09:30", "video", "card");
        body.put("methodLabel", "Card •••• 4242");
        Map<String, Object> card = book(patient, body);
        Map<String, Object> clinic = book(patient, booking(doctor, day, "10:00", "in-person", "pay-later"));
        postAs(patient.token(), "/api/patient/appointments/" + upi.get("id") + "/cancel", Map.of("reason", "Feeling better"))
                .andExpect(status().isOk());

        // ₹500 + ₹49 - ₹50 (the first booking's coupon), refunded; and ₹400 + ₹49 by card. The pay-at-clinic
        // visit has no payment yet.
        Map<String, Object> page = read(getAs(patient.token(), "/api/patient/payments").andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[*].appointmentCode").value(contains(card.get("code"), upi.get("code"))))
                .andExpect(jsonPath("$.summary.paid").value(499 + 449))
                .andExpect(jsonPath("$.summary.refunded").value(499))
                .andExpect(jsonPath("$.summary.net").value(449))
                .andExpect(jsonPath("$.summary.count").value(2))
                .andExpect(jsonPath("$.dueAtClinic", hasSize(1)))
                .andExpect(jsonPath("$.dueAtClinic[0].appointmentId").value(clinic.get("id")))
                .andExpect(jsonPath("$.dueAtClinic[0].doctorName").value(doctor.name()))
                .andExpect(jsonPath("$.dueAtClinic[0].time").value("10:00"))
                .andExpect(jsonPath("$.dueAtClinic[0].total").value(549))
                .andReturn());
        Map<?, ?> refunded = (Map<?, ?>) ((List<?>) page.get("items")).get(1);
        assertThat(refunded.get("status")).isEqualTo("refunded");
        assertThat(refunded.get("refundAmount")).isEqualTo(499);
        assertThat(refunded.get("refundedAt")).isNotNull();

        getAs(patient.token(), "/api/patient/payments?method=card")
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(card.get("id"))))
                // Filters narrow the list, not the totals.
                .andExpect(jsonPath("$.summary.count").value(2));
        getAs(patient.token(), "/api/patient/payments?status=refunded")
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(upi.get("id"))));
        getAs(patient.token(), "/api/patient/payments?q=4242")
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(card.get("id"))));
        getAs(patient.token(), "/api/patient/payments?q=" + ((String) upi.get("code")).toLowerCase())
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(upi.get("id"))));
        getAs(patient.token(), "/api/patient/payments?q=" + doctor.name().substring(0, 7).toUpperCase())
                .andExpect(jsonPath("$.total").value(2));
        getAs(patient.token(), "/api/patient/payments?q=100%25_off")
                .andExpect(jsonPath("$.total").value(0));
        getAs(patient.token(), "/api/patient/payments?sort=oldest")
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(upi.get("id"), card.get("id"))));
        getAs(patient.token(), "/api/patient/payments?sort=amount&size=1")
                .andExpect(jsonPath("$.items[*].appointmentId").value(contains(upi.get("id"))))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.size").value(1));
        getAs(patient.token(), "/api/patient/payments?method=&status=")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2));
    }

    @Test
    void aReceiptShowsTheSimulatedPaymentToItsPatientOnly() throws Exception {
        Person patient = patient("Farah Khan");
        String child = familyMember(patient, "Zoya Khan");
        Person doctor = doctor(true);
        Map<String, Object> body = booking(doctor, today().plusDays(5), "15:00", "in-person", "upi");
        body.put("memberId", child);
        body.put("coupon", "CARE10");
        Map<String, Object> booked = book(patient, body);
        String paymentId = (String) read(getAs(patient.token(), "/api/patient/appointments/" + booked.get("id"))
                .andReturn()).get("paymentId");

        getAs(patient.token(), "/api/patient/payments/" + paymentId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.appointmentId").value(booked.get("id")))
                .andExpect(jsonPath("$.appointmentCode").value(booked.get("code")))
                .andExpect(jsonPath("$.patientName").value("Zoya Khan"))
                .andExpect(jsonPath("$.doctorName").value(doctor.name()))
                .andExpect(jsonPath("$.fee").value(500))
                .andExpect(jsonPath("$.platformFee").value(49))
                .andExpect(jsonPath("$.discount").value(50))
                .andExpect(jsonPath("$.coupon").value("CARE10"))
                .andExpect(jsonPath("$.amount").value(499))
                .andExpect(jsonPath("$.method").value("upi"))
                .andExpect(jsonPath("$.methodLabel").value("UPI"))
                .andExpect(jsonPath("$.status").value("success"))
                .andExpect(jsonPath("$.txnRef").value(startsWith("SIM-")))
                .andExpect(jsonPath("$.simulated").value(true))
                .andExpect(jsonPath("$.refundAmount").doesNotExist());

        Person stranger = patient("Someone Else");
        getAs(stranger.token(), "/api/patient/payments/" + paymentId)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Payment not found."));
        getAs(stranger.token(), "/api/patient/payments")
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.summary.paid").value(0))
                .andExpect(jsonPath("$.dueAtClinic", hasSize(0)));
        getAs(doctor.token(), "/api/patient/payments").andExpect(status().isForbidden());
    }

    @Test
    void badFiltersAreRefused() throws Exception {
        Person patient = patient("Neha Gupta");
        getAs(patient.token(), "/api/patient/payments?sort=cheapest").andExpect(status().isBadRequest());
        getAs(patient.token(), "/api/patient/payments?method=cash").andExpect(status().isBadRequest());
        getAs(patient.token(), "/api/patient/payments?status=paid").andExpect(status().isBadRequest());
        getAs(patient.token(), "/api/patient/payments?size=51").andExpect(status().isBadRequest());
        getAs(patient.token(), "/api/patient/payments?q=" + "x".repeat(101)).andExpect(status().isBadRequest());
    }
}
