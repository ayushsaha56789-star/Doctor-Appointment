package com.mediease.clinical;

import com.mediease.doctor.CurrentDoctor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in doctor's consultation page for one of their visits. Doctors only. */
@RestController
@RequestMapping("/api/doctor/consultations/{appointmentId}")
@Tag(name = "Doctor consultations", description = "Notes and the prescription for a visit.")
class ConsultationController {

    private final CurrentDoctor current;
    private final ConsultationService consultations;

    ConsultationController(CurrentDoctor current, ConsultationService consultations) {
        this.current = current;
        this.consultations = consultations;
    }

    @GetMapping
    @Operation(summary = "The visit with its notes (private note included) and prescription")
    ConsultationView get(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId) {
        return consultations.get(current.require(jwt), appointmentId);
    }

    @PutMapping("/note")
    @Operation(summary = "Write or replace the notes",
            description = "Confirmed or completed visits only. The private note is never shown to the patient. "
                    + "Send the version you read to refuse a save over someone else's.")
    ConsultationView saveNote(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId,
                              @Valid @RequestBody NoteRequest body) {
        return consultations.saveNote(current.require(jwt), appointmentId, body);
    }

    @PutMapping("/prescription")
    @Operation(summary = "Write or replace the prescription",
            description = "Confirmed or completed visits only. The first save files it in the patient's records, "
                    + "shared with this doctor, and tells the patient. A new follow-up date (1 to 365 days ahead) "
                    + "sets a reminder for the patient.")
    ConsultationView savePrescription(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId,
                                      @Valid @RequestBody PrescriptionRequest body) {
        return consultations.savePrescription(current.require(jwt), appointmentId, body);
    }
}
