package com.mediease.health;

import java.util.List;

/** A prescription's medicines, for turning into reminders. */
record PrescriptionMedicines(String id, String memberId, List<PrescribedMedicine> medicines) {
}
