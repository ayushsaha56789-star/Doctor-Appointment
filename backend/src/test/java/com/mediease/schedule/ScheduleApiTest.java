package com.mediease.schedule;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.common.time.ClinicTime;
import com.mediease.support.ClinicTest;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class ScheduleApiTest extends ClinicTest {

    @Test
    void theDoctorReadsTheirHours() throws Exception {
        Person doctor = doctor(false);
        getAs(doctor.token(), "/api/doctor/schedule")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schedule.mon[0].start").value("00:00"))
                .andExpect(jsonPath("$.schedule.mon[0].end").value("24:00"))
                .andExpect(jsonPath("$.slotMinutes").value(30))
                .andExpect(jsonPath("$.instantBooking").value(false))
                .andExpect(jsonPath("$.acceptingNewPatients").value(true))
                .andExpect(jsonPath("$.blockedDates", hasSize(0)))
                .andExpect(jsonPath("$.leave", hasSize(0)))
                .andExpect(jsonPath("$.version").value(0));
        getAs(patient("Not A Doctor").token(), "/api/doctor/schedule").andExpect(status().isForbidden());
    }

    @Test
    void savingReplacesTheHoursAndKeepsBookingsOnDaysOff() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Gita Bose");
        LocalDate today = today();
        String held = insertAppointment(patient, doctor,
                today.plusDays(3).atTime(LocalTime.of(10, 0)).atZone(ClinicTime.INDIA).toInstant(), "confirmed", "paid");

        Map<String, Object> body = settings(Map.of(
                "mon", List.of(range("14:00", "18:00"), range("09:00", "13:00")),
                "sat", List.of()));
        body.put("slotMinutes", 20);
        body.put("blockedDates", List.of(today.plusDays(4).toString(), today.plusDays(3).toString(),
                today.plusDays(3).toString(), today.plusDays(10).toString(), today.minusDays(1).toString()));
        body.put("instantBooking", true);
        body.put("acceptingNewPatients", false);
        body.put("version", 0);

        putAs(doctor.token(), body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.schedule.mon", hasSize(2)))
                .andExpect(jsonPath("$.schedule.mon[0].start").value("09:00"))
                .andExpect(jsonPath("$.schedule.mon[1].start").value("14:00"))
                .andExpect(jsonPath("$.schedule.sat").doesNotExist())
                .andExpect(jsonPath("$.schedule.tue").doesNotExist())
                .andExpect(jsonPath("$.slotMinutes").value(20))
                .andExpect(jsonPath("$.instantBooking").value(true))
                .andExpect(jsonPath("$.acceptingNewPatients").value(false))
                .andExpect(jsonPath("$.blockedDates", hasSize(3)))
                .andExpect(jsonPath("$.blockedDates[0]").value(today.plusDays(3).toString()))
                .andExpect(jsonPath("$.leave", hasSize(2)))
                .andExpect(jsonPath("$.leave[0].from").value(today.plusDays(3).toString()))
                .andExpect(jsonPath("$.leave[0].to").value(today.plusDays(4).toString()))
                .andExpect(jsonPath("$.leave[0].days").value(2))
                .andExpect(jsonPath("$.leave[0].held").value(1))
                .andExpect(jsonPath("$.leave[1].days").value(1))
                .andExpect(jsonPath("$.leave[1].held").value(0))
                .andExpect(jsonPath("$.version").value(1));

        assertThat(row(held).get("status")).isEqualTo("confirmed");
        assertThat(activity(doctor.name())).anySatisfy(a -> {
            assertThat(a.get("action")).isEqualTo("doctor.updated");
            assertThat(a.get("details")).isEqualTo("Hours and booking settings");
        });
        putAs(doctor.token(), body)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("conflict"));
    }

    @Test
    void hoursAreChecked() throws Exception {
        Person doctor = doctor(false);
        putAs(doctor.token(), settings(Map.of("mon", List.of(range("10:00", "09:00")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['schedule.mon[0]']").value("End time must be after the start time."));
        putAs(doctor.token(), settings(Map.of("tue", List.of(range("09:00", "09:15")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['schedule.tue[0]']").value("A range must fit at least one 30-minute slot."));
        putAs(doctor.token(), settings(Map.of("wed", List.of(range("09:00", "12:00"), range("11:00", "13:00")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['schedule.wed[1]']").value("These hours overlap another range on this day."));
        putAs(doctor.token(), settings(Map.of("thu", List.of(range("", "10:00")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['schedule.thu[0]']").value("Enter both times."));
        putAs(doctor.token(), settings(Map.of("fri", List.of(range("9am", "10:00")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields['schedule.fri[0]']").exists());
        putAs(doctor.token(), settings(Map.of("funday", List.of(range("09:00", "10:00")))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.schedule").exists());

        Map<String, Object> slot = settings(Map.of("mon", List.of(range("09:00", "10:00"))));
        slot.put("slotMinutes", 25);
        putAs(doctor.token(), slot)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.slotMinutes").exists());
        Map<String, Object> farOff = settings(Map.of("mon", List.of(range("09:00", "10:00"))));
        farOff.put("blockedDates", List.of(today().plusDays(400).toString()));
        putAs(doctor.token(), farOff)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.blockedDates").value("Pick days off within the next year."));
        Map<String, Object> missing = settings(Map.of("mon", List.of(range("09:00", "10:00"))));
        missing.remove("instantBooking");
        putAs(doctor.token(), missing)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.instantBooking").exists());

        getAs(doctor.token(), "/api/doctor/schedule")
                .andExpect(jsonPath("$.version").value(0))
                .andExpect(jsonPath("$.schedule.sun[0].end").value("24:00"));
    }

    private ResultActions putAs(String token, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.put("/api/doctor/schedule")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }

    private static Map<String, Object> settings(Map<String, List<Map<String, String>>> schedule) {
        Map<String, Object> body = new HashMap<>();
        body.put("schedule", schedule);
        body.put("slotMinutes", 30);
        body.put("blockedDates", List.of());
        body.put("instantBooking", false);
        body.put("acceptingNewPatients", true);
        return body;
    }

    private static Map<String, String> range(String start, String end) {
        return Map.of("start", start, "end", end);
    }
}
