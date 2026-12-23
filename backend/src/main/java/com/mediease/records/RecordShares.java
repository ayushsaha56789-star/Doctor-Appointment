package com.mediease.records;

import com.mediease.common.error.ApiException;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Shares records with a doctor on the patient's behalf, as booking does with the records the
 * patient picks. The doctor then sees them like any other shared record, and the patient can
 * stop sharing them on the record.
 */
@Component
public class RecordShares {

    private final JdbcClient jdbc;

    RecordShares(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Adds the doctor to each record's shares; records already shared with them are left alone.
     * Every id must be one of the patient's own records (their family's included), otherwise
     * nothing is shared and it fails with 400 validation-failed on {@code sharedRecordIds}.
     * Joins the caller's transaction and writes no activity.
     */
    @Transactional
    public void grant(String patientId, String doctorId, Collection<String> recordIds) {
        if (recordIds == null || recordIds.isEmpty()) {
            return;
        }
        Set<String> ids = new LinkedHashSet<>();
        recordIds.stream().filter(Objects::nonNull).forEach(ids::add);
        Integer owned = ids.isEmpty() ? Integer.valueOf(0) : jdbc.sql(
                        "select count(*) from medical_records where id in (:ids) and patient_id = :patient")
                .param("ids", ids)
                .param("patient", patientId)
                .query(Integer.class)
                .single();
        if (ids.isEmpty() || owned != ids.size()) {
            throw ApiException.invalidFields(Map.of("sharedRecordIds", "Choose records from your own list."));
        }
        for (String id : ids) {
            int added = jdbc.sql("""
                            insert into record_shares (record_id, doctor_id) values (:id, :doctor)
                            on conflict (record_id, doctor_id) do nothing""")
                    .param("id", id)
                    .param("doctor", doctorId)
                    .update();
            if (added == 1) {
                jdbc.sql("update medical_records set version = version + 1 where id = :id").param("id", id).update();
            }
        }
    }
}
