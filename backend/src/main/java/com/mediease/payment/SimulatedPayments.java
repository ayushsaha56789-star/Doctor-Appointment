package com.mediease.payment;

import com.mediease.common.id.Ids;
import com.mediease.policy.Policies.Price;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Payment rows for appointments. <strong>Every payment is simulated</strong>: no payment gateway
 * is connected, no money moves, and each row has {@code simulated = true} and a {@code SIM-}
 * reference. Callers keep the appointment's own {@code payment_status} in step.
 */
@Component
public class SimulatedPayments {

    /** Shown for visits paid at the clinic, as in the prototype. */
    public static final String PAID_AT_CLINIC = "Paid at clinic (simulated)";

    private final JdbcClient jdbc;

    SimulatedPayments(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Who a payment is for. */
    public record Party(String appointmentId, String patientId, String doctorId) {
    }

    /** A successful simulated payment of {@code price.total()}; returns the payment id. */
    public String charge(Party party, Price price, String method, String methodLabel, Instant at) {
        String id = Ids.newId("pay");
        jdbc.sql("""
                        insert into payments (id, appointment_id, patient_id, doctor_id, fee, platform_fee, discount, coupon,
                                              amount, method, method_label, status, txn_ref, created_at, simulated)
                        values (:id, :appointment, :patient, :doctor, :fee, :platformFee, :discount, :coupon,
                                :amount, :method, :label, 'success', :txnRef, :at, true)
                        """)
                .param("id", id)
                .param("appointment", party.appointmentId())
                .param("patient", party.patientId())
                .param("doctor", party.doctorId())
                .param("fee", price.fee())
                .param("platformFee", price.platformFee())
                .param("discount", price.discount())
                .param("coupon", price.coupon())
                .param("amount", price.total())
                .param("method", method)
                .param("label", methodLabel)
                .param("txnRef", Ids.simulatedTxnRef())
                .param("at", Timestamp.from(at))
                .update();
        return id;
    }

    /**
     * Marks the appointment's successful payment as refunded with {@code amount}. Returns false when
     * there is no such payment (nothing was paid online).
     */
    public boolean refund(String appointmentId, int amount, Instant at) {
        return jdbc.sql("""
                        update payments
                           set status = 'refunded', refunded_at = :at, refund_amount = :amount, version = version + 1
                         where appointment_id = :appointment and status = 'success'
                        """)
                .param("at", Timestamp.from(at))
                .param("amount", amount)
                .param("appointment", appointmentId)
                .update() > 0;
    }

    /** The id of the appointment's payment that is not a failed attempt, if any. */
    public Optional<String> paymentId(String appointmentId) {
        return jdbc.sql("select id from payments where appointment_id = :appointment and status <> 'failed'")
                .param("appointment", appointmentId)
                .query(String.class)
                .optional();
    }
}
