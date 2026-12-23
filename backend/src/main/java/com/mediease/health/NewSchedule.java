package com.mediease.health;

import java.time.LocalDate;
import java.util.List;

/** The fields of a medicine schedule to write, from the form or from a prescription. */
record NewSchedule(String memberId, String medicine, String dosage, String timing, List<String> times, List<String> days,
                   LocalDate startDate, LocalDate endDate, String instructions, boolean active, String prescriptionId) {

    static NewSchedule of(MedicineRequest in, String prescriptionId) {
        return new NewSchedule(in.memberId(), in.medicine(), in.dosage(), in.timing(), in.times(), in.days(),
                in.startDate(), in.endDate(), in.instructions(), in.active(), prescriptionId);
    }
}
