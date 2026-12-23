package com.mediease.health;

import com.mediease.common.db.Rows;
import com.mediease.common.id.Ids;
import com.mediease.common.text.TextInputs;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The reminders the app keeps for a booking: one for the visit, and one for a follow-up the
 * doctor suggests. Called by appointments, in their transaction. The patient sees them with
 * their other reminders and may edit or delete them. Titles and notes are cut to fit.
 */
@Component
public class AppointmentReminders {

    private static final int TITLE = 120;
    private static final int NOTES = 500;

    private final JdbcClient jdbc;
    private final Clock clock;

    AppointmentReminders(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** Adds the visit reminder for a new booking. */
    @Transactional
    public void booked(String patientId, String memberId, String appointmentId, String title, LocalDate date,
                       LocalTime time, String notes) {
        insert(patientId, memberId, appointmentId, "appointment", title, date, time, notes);
    }

    /** Moves the visit reminder to the new date and time, and opens it again. */
    @Transactional
    public void moved(String appointmentId, LocalDate date, LocalTime time) {
        jdbc.sql("""
                        update reminders set date = :date, time = :time, done = false, version = version + 1
                        where appointment_id = :appointment and type = 'appointment'""")
                .param("appointment", appointmentId)
                .param("date", date)
                .param("time", time)
                .update();
    }

    /** Marks the visit reminder done. */
    @Transactional
    public void completed(String appointmentId) {
        jdbc.sql("""
                        update reminders set done = true, version = version + 1
                        where appointment_id = :appointment and type = 'appointment' and not done""")
                .param("appointment", appointmentId)
                .update();
    }

    /** Removes every reminder of the booking, as when it is cancelled or declined. */
    @Transactional
    public void cancelled(String appointmentId) {
        jdbc.sql("delete from reminders where appointment_id = :appointment")
                .param("appointment", appointmentId)
                .update();
    }

    /** Replaces the follow-up reminder of a visit (an all-day reminder on the suggested date). */
    @Transactional
    public void followUp(String patientId, String memberId, String appointmentId, String title, LocalDate date,
                         String notes) {
        jdbc.sql("delete from reminders where appointment_id = :appointment and type = 'follow-up'")
                .param("appointment", appointmentId)
                .update();
        insert(patientId, memberId, appointmentId, "follow-up", title, date, null, notes);
    }

    private void insert(String patientId, String memberId, String appointmentId, String type, String title,
                        LocalDate date, LocalTime time, String notes) {
        String text = TextInputs.clip(title, TITLE);
        jdbc.sql("""
                        insert into reminders (id, patient_id, member_id, appointment_id, type, title, date, time, notes,
                                               repeat, done, created_at)
                        values (:id, :patient, :member, :appointment, :type, :title, :date, :time, :notes, 'none', false, :now)""")
                .param("id", Ids.newId("rm"))
                .param("patient", patientId)
                .param("member", memberId)
                .param("appointment", appointmentId)
                .param("type", type)
                .param("title", text == null ? "Appointment" : text)
                .param("date", date)
                .param("time", time == null ? null : time.withSecond(0).withNano(0))
                .param("notes", TextInputs.clip(notes, NOTES))
                .param("now", Rows.timestamp(clock.instant()))
                .update();
    }
}
