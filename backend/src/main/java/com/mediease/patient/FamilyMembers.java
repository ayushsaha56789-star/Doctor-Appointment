package com.mediease.patient;

import com.mediease.common.error.ApiException;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Checks that a family member named in a request belongs to the patient and has not been removed.
 * Used wherever something is done for a family member: records, reminders, medicines and bookings.
 */
@Component
public class FamilyMembers {

    private final JdbcClient jdbc;

    FamilyMembers(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Does nothing when {@code memberId} is null (the patient themselves). Otherwise returns the
     * member's name, or fails with 400 validation-failed on the {@code memberId} field.
     */
    public String requireActive(String patientId, String memberId) {
        if (memberId == null) {
            return null;
        }
        return jdbc.sql("select name from family_members where id = :id and owner_id = :owner and removed_at is null")
                .param("id", memberId)
                .param("owner", patientId)
                .query(String.class)
                .optional()
                .orElseThrow(() -> ApiException.invalidFields(Map.of("memberId", "Choose someone from your family list.")));
    }
}
