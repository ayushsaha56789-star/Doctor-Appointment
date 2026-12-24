package com.mediease.policy;

import com.mediease.common.time.ClinicTime;
import com.mediease.demo.DemoStatus;
import com.mediease.video.VideoProperties;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * What a client needs before signing in: the booking rules, demo coupons, whether DEMO DATA is loaded,
 * and whether video calls can pass through a relay.
 */
@RestController
@RequestMapping("/api/config")
@Tag(name = "Config")
class ConfigController {

    private final Clock clock;
    private final DemoStatus demoStatus;
    private final boolean videoRelay;

    ConfigController(Clock clock, DemoStatus demoStatus, VideoProperties video) {
        this.clock = clock;
        this.demoStatus = demoStatus;
        this.videoRelay = video.turnUrl() != null;
    }

    /**
     * @param videoRelay whether a TURN relay is set up, so that a video call can go through it on a
     *                   network where the two browsers can't connect directly (the app's texts say so)
     */
    record Config(String timeZone, boolean simulatedPayments, PolicyValues policies, List<Policies.Coupon> coupons,
                  Demo demo, boolean videoRelay, Instant serverTime) {
    }

    record PolicyValues(int platformFee, int bookingWindowDays, int maxReschedules, int rescheduleCutoffHours,
                        int freeCancelHours, int lateCancelRefundPercent, int requestResponseHours, int missedAfterHours,
                        int videoJoinEarlyMinutes, int videoRoomOpenAfterMinutes, int reviewWindowDays,
                        int minLeadMinutes, int slotSearchDays) {
    }

    /** The demo sign-ins shown on the login page. The shared demo password is in the README, not here. */
    record Demo(boolean seeded, Instant seededAt, List<DemoStatus.Account> accounts) {
    }

    private static final PolicyValues POLICY_VALUES = new PolicyValues(Policies.PLATFORM_FEE, Policies.BOOKING_WINDOW_DAYS,
            Policies.MAX_RESCHEDULES, Policies.RESCHEDULE_CUTOFF_HOURS, Policies.FREE_CANCEL_HOURS,
            Policies.LATE_CANCEL_REFUND_PERCENT, Policies.REQUEST_RESPONSE_HOURS, Policies.MISSED_AFTER_HOURS,
            Policies.VIDEO_JOIN_EARLY_MINUTES, Policies.VIDEO_ROOM_OPEN_AFTER_MINUTES, Policies.REVIEW_WINDOW_DAYS, Policies.MIN_LEAD_MINUTES,
            Policies.SLOT_SEARCH_DAYS);

    @GetMapping
    @Operation(summary = "Booking rules, demo coupons and DEMO DATA status. Payments are always simulated.")
    ResponseEntity<Config> config() {
        Demo demo = demoStatus.current()
                .map(s -> new Demo(true, s.seededAt(), s.accounts()))
                .orElseGet(() -> new Demo(false, null, List.of()));
        Config body = new Config(ClinicTime.INDIA.getId(), true, POLICY_VALUES, Policies.COUPONS, demo, videoRelay,
                clock.instant());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
