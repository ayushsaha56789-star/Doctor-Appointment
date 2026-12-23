package com.mediease.appointment;

import com.mediease.policy.Policies.Price;
import jakarta.validation.constraints.Pattern;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The price of a visit before booking, public like the doctor's profile. Booking works the price
 * out again, so a quote is only a preview. Payments are simulated.
 */
@RestController
class PriceController {

    private final AppointmentService appointments;

    PriceController(AppointmentService appointments) {
        this.appointments = appointments;
    }

    @GetMapping("/api/doctors/{id}/price")
    Price price(@PathVariable String id,
                @RequestParam(defaultValue = "in-person")
                @Pattern(regexp = Fields.MODE, message = Fields.MODE_MESSAGE) String mode,
                @RequestParam(required = false) String coupon) {
        return appointments.quote(id, mode, coupon);
    }
}
