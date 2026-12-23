package com.mediease.records;

import com.mediease.common.db.Rows;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Keeps record files in PostgreSQL ({@code record_files}, bytea), next to the record. Free to run
 * and backed up with the database; fine for a demo's file sizes. A SHA-256 of each file is kept
 * so a copy can be checked against the original.
 */
@Component
class DbRecordFileStore implements RecordFileStore {

    private final JdbcClient jdbc;

    DbRecordFileStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void put(String recordId, byte[] content, Instant now) {
        jdbc.sql("""
                        insert into record_files (record_id, content, sha256, created_at)
                        values (:id, :content, :sha256, :now)
                        on conflict (record_id) do update
                            set content = excluded.content, sha256 = excluded.sha256, created_at = excluded.created_at
                        """)
                .param("id", recordId)
                .param("content", content)
                .param("sha256", sha256(content))
                .param("now", Rows.timestamp(now))
                .update();
    }

    @Override
    public Optional<byte[]> get(String recordId) {
        return jdbc.sql("select content from record_files where record_id = :id")
                .param("id", recordId)
                .query((rs, n) -> rs.getBytes("content"))
                .optional();
    }

    @Override
    public void delete(String recordId) {
        jdbc.sql("delete from record_files where record_id = :id").param("id", recordId).update();
    }

    @Override
    public long usedBytes(String patientId) {
        return jdbc.sql("""
                        select coalesce(sum(octet_length(f.content)), 0)
                        from record_files f join medical_records r on r.id = f.record_id
                        where r.patient_id = :patient""")
                .param("patient", patientId)
                .query(Long.class)
                .single();
    }

    @Override
    public long size(String recordId) {
        return jdbc.sql("select coalesce(sum(octet_length(content)), 0) from record_files where record_id = :id")
                .param("id", recordId)
                .query(Long.class)
                .single();
    }

    static String sha256(byte[] content) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
