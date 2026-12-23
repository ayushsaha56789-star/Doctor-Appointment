package com.mediease.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.common.time.ClinicTime;
import com.mediease.support.IntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import tools.jackson.databind.json.JsonMapper;

/** The public catalogue and availability, against the DEMO DATA (24 active doctors, 2 awaiting approval). */
class CatalogApiTest extends IntegrationTest {

    @Autowired
    private JsonMapper jsonMapper;

    // ---- Specializations and hospitals --------------------------------------------------------

    @Test
    void specializationsAreListedWithTheirActiveDoctorCount() throws Exception {
        mvc.perform(get("/api/specializations"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("max-age=300")))
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[0].id").value("general-physician"))
                .andExpect(jsonPath("$[0].name.en").value("General Medicine"))
                .andExpect(jsonPath("$[0].commonConcerns[0].hi").exists())
                // d1 and d2; d25 is still awaiting approval.
                .andExpect(jsonPath("$[0].doctorCount").value(2));

        mvc.perform(get("/api/specializations/cardiology"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.specialist.en").value("Cardiologist"))
                .andExpect(jsonPath("$.doctorCount").value(2));
        mvc.perform(get("/api/specializations/astrology"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("not-found"))
                .andExpect(jsonPath("$.error.message.en").value("Specialization not found."));
    }

    @Test
    void hospitalsCanBeFiltered() throws Exception {
        mvc.perform(get("/api/hospitals"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("public")))
                .andExpect(jsonPath("$", hasSize(10)))
                .andExpect(jsonPath("$[0].id").value("h1"))
                .andExpect(jsonPath("$[0].timeZone").value("Asia/Kolkata"))
                .andExpect(jsonPath("$[0].doctorCount").value(3));

        assertThat(ids(list("/api/hospitals?city=bengaluru"))).containsExactly("h1", "h2", "h3");
        assertThat(ids(list("/api/hospitals?specializationId=ent"))).containsExactly("h9", "h10");
        assertThat(ids(list("/api/hospitals?emergency=true&open24x7=true")))
                .containsExactly("h1", "h4", "h6", "h7", "h8", "h9", "h10");
        assertThat(ids(list("/api/hospitals?kind=eye-care"))).containsExactly("h3");

        mvc.perform(get("/api/hospitals?kind=spa"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.kind").exists());
        mvc.perform(get("/api/hospitals/h404")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Hospital not found."));
    }

    // ---- Doctor search ------------------------------------------------------------------------

    @Test
    void onlyApprovedDoctorsAreListed() throws Exception {
        Map<String, Object> page = getJson("/api/doctors?size=50");
        assertThat(page).containsEntry("total", 24).containsEntry("page", 0).containsEntry("size", 50);
        assertThat(ids(page.get("items"))).hasSize(24).doesNotContain("d25", "d26");

        mvc.perform(get("/api/doctors/d25"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Doctor not found."));
        mvc.perform(get("/api/doctors/d25/slots").param("date", today().toString())).andExpect(status().isNotFound());
    }

    @Test
    void cardsCarryWhatTheResultsListShows() throws Exception {
        mvc.perform(get("/api/doctors?q=dr. ananya"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value("d1"))
                .andExpect(jsonPath("$.items[0].hospitalName").exists())
                .andExpect(jsonPath("$.items[0].city").value("Bengaluru"))
                .andExpect(jsonPath("$.items[0].specialist.en").exists())
                .andExpect(jsonPath("$.items[0].portrait.skin").exists())
                .andExpect(jsonPath("$.items[0].modes", hasItem("video")))
                .andExpect(jsonPath("$.items[0].nextSlots", hasSize(CatalogService.NEXT_SLOTS)))
                .andExpect(jsonPath("$.items[0].userId").doesNotExist())
                .andExpect(jsonPath("$.items[0].status").doesNotExist())
                .andExpect(jsonPath("$.items[0].blockedDates").doesNotExist());
    }

    @Test
    void searchMatchesEveryWordInEitherLanguage() throws Exception {
        assertThat(ids(items("/api/doctors?q=cardiology"))).containsExactlyInAnyOrder("d3", "d4");
        assertThat(ids(items("/api/doctors?q=Cardiology PUNE"))).containsExactly("d3");
        // Common concerns of the speciality, and the Hindi name of dermatology.
        assertThat(ids(items("/api/doctors?q=migraine"))).containsExactlyInAnyOrder("d13", "d14");
        assertThat(ids(items("/api/doctors?q=त्वचा"))).containsExactlyInAnyOrder("d5", "d6");
        assertThat(ids(items("/api/doctors?q=hyderabad"))).containsExactlyInAnyOrder("d2", "d11", "d24");
        assertThat(items("/api/doctors?q=zzz-nothing")).isEmpty();
    }

    @Test
    void filtersCombine() throws Exception {
        assertThat(ids(items("/api/doctors?city=Mumbai&size=50"))).containsExactlyInAnyOrder("d10", "d13", "d20", "d21");
        assertThat(ids(items("/api/doctors?language=tamil&size=50")))
                .containsExactlyInAnyOrder("d4", "d9", "d15", "d17", "d22");
        assertThat(ids(items("/api/doctors?minExperience=20&size=50"))).containsExactlyInAnyOrder("d3", "d9", "d17", "d23");
        // The fee limit is on the fee for the chosen consultation type, or the lowest fee offered.
        assertThat(ids(items("/api/doctors?maxFee=500&size=50")))
                .containsExactlyInAnyOrder("d1", "d2", "d6", "d7", "d8", "d15", "d16", "d18", "d21", "d22");
        assertThat(ids(items("/api/doctors?maxFee=500&mode=in-person&size=50")))
                .containsExactlyInAnyOrder("d1", "d2", "d21", "d22");
        assertThat(ids(items("/api/doctors?maxFee=500&mode=video&size=50")))
                .containsExactlyInAnyOrder("d1", "d2", "d6", "d7", "d8", "d15", "d16", "d18");
        assertThat(ids(items("/api/doctors?minRating=4.8&size=50")))
                .containsExactlyInAnyOrder("d1", "d3", "d5", "d7", "d9", "d11", "d17", "d19");
        assertThat(ids(items("/api/doctors?mode=video&size=50"))).hasSize(21).doesNotContain("d17", "d21", "d22");
        assertThat(ids(items("/api/doctors?gender=female&size=50"))).hasSize(12);
        assertThat(ids(items("/api/doctors?hospitalId=h1&size=50"))).containsExactlyInAnyOrder("d1", "d4", "d19");
        assertThat(ids(items("/api/doctors?specializationId=dentistry&city=Chennai"))).containsExactly("d22");
    }

    @Test
    void sortOrdersFollowTheApp() throws Exception {
        List<Map<String, Object>> relevance = items("/api/doctors?size=50");
        assertThat(relevance.subList(0, 6)).allSatisfy(d -> assertThat(d.get("featured")).isEqualTo(true));
        assertThat(relevance.subList(6, 24)).allSatisfy(d -> assertThat(d.get("featured")).isEqualTo(false));

        assertThat(ids(items("/api/doctors?sort=rating&size=3"))).containsExactly("d3", "d17", "d11");
        List<Map<String, Object>> cheapest = items("/api/doctors?sort=fee-asc&size=50");
        assertThat(ids(cheapest).subList(0, 5)).containsExactly("d22", "d2", "d21", "d1", "d16");
        assertThat(cheapest).extracting(CatalogApiTest::lowestFee).isSorted();
        List<Map<String, Object>> cheapestVideo = items("/api/doctors?sort=fee-asc&mode=video&size=50");
        assertThat(cheapestVideo.getFirst().get("id")).isEqualTo("d2");
        assertThat(cheapestVideo).extracting(d -> (Integer) d.get("videoFee")).isSorted();
        // Equal fees (d13 and d19 both start at ₹1,000) are ordered by the clinic fee.
        assertThat(ids(items("/api/doctors?sort=fee-desc&size=2"))).containsExactly("d13", "d19");
        assertThat(items("/api/doctors?sort=experience").getFirst().get("id")).isEqualTo("d9");

        List<Map<String, Object>> soonest = items("/api/doctors?sort=availability&size=50");
        List<String> starts = soonest.stream().map(CatalogApiTest::nextSlotKey).toList();
        assertThat(starts).isSortedAccordingTo(Comparator.naturalOrder());
    }

    @Test
    void resultsComeInPages() throws Exception {
        List<String> all = ids(items("/api/doctors?size=50"));
        Map<String, Object> second = getJson("/api/doctors?size=5&page=1");
        assertThat(second).containsEntry("total", 24).containsEntry("page", 1).containsEntry("size", 5);
        assertThat(ids(second.get("items"))).containsExactlyElementsOf(all.subList(5, 10));
        assertThat(ids(getJson("/api/doctors?size=5&page=4").get("items"))).containsExactlyElementsOf(all.subList(20, 24));
        assertThat(items("/api/doctors?page=9")).isEmpty();
    }

    @Test
    void availabilityFilterKeepsDoctorsWithAFreeSlotThen() throws Exception {
        LocalDate today = today();
        List<Map<String, Object>> week = items("/api/doctors?availability=week&size=50");
        assertThat(week).allSatisfy(d -> {
            assertThat(d.get("nextSlot")).isNotNull();
            LocalDate next = LocalDate.parse((String) ((Map<?, ?>) d.get("nextSlot")).get("date"));
            assertThat(next).isBefore(today.plusDays(7));
        });

        LocalDate tomorrow = today.plusDays(1);
        List<Map<String, Object>> free = items("/api/doctors?availability=tomorrow&size=50");
        for (Map<String, Object> doctor : free) {
            List<Map<String, Object>> slots = list("/api/doctors/" + doctor.get("id") + "/slots?date=" + tomorrow);
            assertThat(slots).anySatisfy(s -> assertThat(s.get("available")).isEqualTo(true));
        }
        assertThat(free.size()).isLessThanOrEqualTo(24);
    }

    @Test
    void badSearchParametersAreNamed() throws Exception {
        mvc.perform(get("/api/doctors?sort=cheapest&mode=phone&gender=x&availability=later"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.sort").exists())
                .andExpect(jsonPath("$.error.fields.mode").exists())
                .andExpect(jsonPath("$.error.fields.gender").exists())
                .andExpect(jsonPath("$.error.fields.availability").exists());
        mvc.perform(get("/api/doctors?size=51"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.size").exists());
        mvc.perform(get("/api/doctors?page=-1")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/doctors?minRating=6")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/doctors?maxFee=lots")).andExpect(status().isBadRequest());
    }

    @Test
    void featuredAndFacetsFeedTheHomePageAndFilters() throws Exception {
        List<Map<String, Object>> featured = list("/api/doctors/featured");
        assertThat(featured).hasSize(8);
        assertThat(featured.subList(0, 6)).allSatisfy(d -> assertThat(d.get("featured")).isEqualTo(true));

        mvc.perform(get("/api/doctors/facets"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cities").value(org.hamcrest.Matchers.contains(
                        "Bengaluru", "Chennai", "Gurugram", "Hyderabad", "Mumbai", "New Delhi", "Pune")))
                .andExpect(jsonPath("$.languages").value(org.hamcrest.Matchers.contains("Bengali", "English", "Hindi",
                        "Kannada", "Malayalam", "Marathi", "Punjabi", "Tamil", "Telugu", "Urdu")))
                .andExpect(jsonPath("$.maxFee").value(1400));
    }

    @Test
    void aStaleTokenDoesNotBlockTheCatalogue() throws Exception {
        mvc.perform(get("/api/doctors").header(HttpHeaders.AUTHORIZATION, "Bearer expired-or-garbage"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/hospitals/h1").header(HttpHeaders.AUTHORIZATION, "Bearer expired-or-garbage"))
                .andExpect(status().isOk());
        // Answers depend on the time, so they must not be cached.
        mvc.perform(get("/api/doctors/d1/next-slots"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));
    }

    // ---- Profiles -----------------------------------------------------------------------------

    @Test
    void aProfileHasTheFullPublicDetails() throws Exception {
        mvc.perform(get("/api/doctors/d1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Dr. Ananya Rao"))
                .andExpect(jsonPath("$.bio.en").exists())
                .andExpect(jsonPath("$.bio.hi").exists())
                .andExpect(jsonPath("$.education[0].degree").exists())
                .andExpect(jsonPath("$.experience[0].place").exists())
                .andExpect(jsonPath("$.slotMinutes").value(15))
                .andExpect(jsonPath("$.schedule.mon[0].start").value("09:00"))
                .andExpect(jsonPath("$.schedule.sun[0].start").value("10:00"))
                .andExpect(jsonPath("$.hospital.id").value("h1"))
                .andExpect(jsonPath("$.hospital.timeZone").value("Asia/Kolkata"))
                .andExpect(jsonPath("$.nextSlot.date").exists())
                .andExpect(jsonPath("$.userId").doesNotExist())
                .andExpect(jsonPath("$.status").doesNotExist())
                .andExpect(jsonPath("$.blockedDates").doesNotExist());

        // Days keep their calendar order.
        Map<String, Object> profile = getJson("/api/doctors/d1");
        @SuppressWarnings("unchecked")
        Map<String, Object> schedule = (Map<String, Object>) profile.get("schedule");
        assertThat(schedule.keySet())
                .containsExactly("mon", "tue", "wed", "thu", "fri", "sat", "sun");
    }

    // ---- Slots and availability ---------------------------------------------------------------

    @Test
    void aPendingOrConfirmedAppointmentBooksItsSlot() throws Exception {
        LocalDate today = today();
        Map<String, Object> held = jdbc.sql("""
                        select a.doctor_id, a.date, to_char(a.time, 'HH24:MI') as time
                          from appointments a join doctors d on d.id = a.doctor_id
                         where a.status in ('pending', 'confirmed') and d.status = 'active'
                           and a.date between :from and :to
                         order by a.date, a.time limit 1
                        """)
                .param("from", today.plusDays(1))
                .param("to", today.plusDays(29))
                .query()
                .singleRow();

        List<Map<String, Object>> slots = list("/api/doctors/" + held.get("doctor_id") + "/slots?date=" + held.get("date"));
        assertThat(slots).filteredOn(s -> s.get("time").equals(held.get("time")))
                .singleElement()
                .satisfies(s -> {
                    assertThat(s.get("available")).isEqualTo(false);
                    assertThat(s.get("reason")).isEqualTo("booked");
                });
    }

    @Test
    void slotsSoonerThanTheLeadTimeArePast() throws Exception {
        Instant earliest = Instant.now().plusSeconds(15 * 60);
        List<Map<String, Object>> slots = list("/api/doctors/d2/slots?date=" + today());
        assertThat(slots).allSatisfy(s -> {
            Instant start = ClinicTime.at(today(), LocalTime.parse((String) s.get("time")), ClinicTime.INDIA);
            if (Boolean.TRUE.equals(s.get("available"))) {
                assertThat(start).isAfterOrEqualTo(earliest.minusSeconds(60));
            }
            if (start.isBefore(earliest.minusSeconds(60))) {
                assertThat(s.get("available")).isEqualTo(false);
                assertThat(s.get("reason")).isIn("past", "booked");
            }
            assertThat(s.get("period")).isIn("morning", "afternoon", "evening");
        });
    }

    @Test
    void slotsAreOnlyGivenInsideTheBookingWindow() throws Exception {
        LocalDate today = today();
        mvc.perform(get("/api/doctors/d1/slots").param("date", today.plusDays(29).toString())).andExpect(status().isOk());
        mvc.perform(get("/api/doctors/d1/slots").param("date", today.plusDays(30).toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("too-far"));
        mvc.perform(get("/api/doctors/d1/slots").param("date", today.minusDays(1).toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.date").exists());
        mvc.perform(get("/api/doctors/d1/slots").param("date", "next tuesday")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/doctors/d1/slots")).andExpect(status().isBadRequest());
    }

    @Test
    void leaveDaysHaveNoSlots() throws Exception {
        LocalDate today = today();
        LocalDate leave = jdbc.sql("""
                        select min(b) from doctors d, unnest(d.blocked_dates) b
                         where d.id = 'd1' and b between :from and :to
                        """)
                .param("from", today)
                .param("to", today.plusDays(29))
                .query(LocalDate.class)
                .optional()
                .orElse(null);
        if (leave == null) {
            return; // The demo leave day has already passed.
        }
        assertThat(list("/api/doctors/d1/slots?date=" + leave)).isEmpty();
        List<Map<String, Object>> days = list("/api/doctors/d1/availability?from=" + leave + "&days=1");
        assertThat(days).singleElement().satisfies(d -> {
            assertThat(d.get("working")).isEqualTo(false);
            assertThat(d.get("free")).isEqualTo(0);
        });
    }

    @Test
    void theCalendarCoversTheBookingWindow() throws Exception {
        LocalDate today = today();
        List<Map<String, Object>> days = list("/api/doctors/d1/availability");
        assertThat(days).hasSize(30);
        assertThat(days.getFirst().get("date")).isEqualTo(today.toString());
        assertThat(days.getLast().get("date")).isEqualTo(today.plusDays(29).toString());

        // It stops at the end of the window.
        assertThat(list("/api/doctors/d1/availability?from=" + today.plusDays(25))).hasSize(5);
        mvc.perform(get("/api/doctors/d1/availability?days=31"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.days").exists());
    }

    @Test
    void nextSlotsAreTheSoonestFreeOnes() throws Exception {
        List<Map<String, Object>> next = list("/api/doctors/d1/next-slots");
        assertThat(next).hasSize(3).allSatisfy(s -> assertThat(s.get("available")).isEqualTo(true));
        assertThat(next).extracting(CatalogApiTest::slotKey).isSorted();
        assertThat(list("/api/doctors/d1/next-slots?count=10")).hasSize(10);
        mvc.perform(get("/api/doctors/d1/next-slots?count=11")).andExpect(status().isBadRequest());

        Map<String, Object> profile = getJson("/api/doctors/d1");
        assertThat(slotKey((Map<?, ?>) profile.get("nextSlot"))).isEqualTo(slotKey(next.getFirst()));
        assertThat(((List<?>) profile.get("nextSlots")).stream().map(s -> slotKey((Map<?, ?>) s)).toList())
                .isEqualTo(next.stream().map(CatalogApiTest::slotKey).toList());

        // A card lists the same slots, the first of them as its next slot.
        Map<String, Object> card = items("/api/doctors?hospitalId=h1&size=50").stream()
                .filter(d -> d.get("id").equals("d1")).findFirst().orElseThrow();
        assertThat(card.get("nextSlots")).isEqualTo(profile.get("nextSlots"));
        assertThat(card.get("nextSlot")).isEqualTo(profile.get("nextSlot"));
    }

    @Test
    void everySlotListedIsOnTheDoctorsGrid() throws Exception {
        // d13 sees patients in 30-minute slots.
        LocalDate date = today().plusDays(1);
        List<Map<String, Object>> slots = list("/api/doctors/d13/slots?date=" + date);
        assertThat(slots).extracting(s -> (String) s.get("time"))
                .allSatisfy(t -> assertThat(LocalTime.parse(t).getMinute() % 30).isZero())
                .doesNotHaveDuplicates()
                .isSorted();
        assertThat(slots).allSatisfy(s -> assertThat(s.get("date")).isEqualTo(date.toString()));
        mvc.perform(get("/api/doctors/d13/slots?date=" + date)).andExpect(jsonPath("$[*].reason", everyItem(not("blocked"))));
    }

    // ---- Helpers ------------------------------------------------------------------------------

    private static LocalDate today() {
        return LocalDate.now(ClinicTime.INDIA);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getJson(String url) throws Exception {
        String body = mvc.perform(get(url)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return jsonMapper.readValue(body, Map.class);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String url) throws Exception {
        String body = mvc.perform(get(url)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return jsonMapper.readValue(body, List.class);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> items(String url) throws Exception {
        return (List<Map<String, Object>>) getJson(url).get("items");
    }

    private static List<String> ids(Object list) {
        return ((List<?>) list).stream().map(item -> (String) ((Map<?, ?>) item).get("id")).toList();
    }

    private static String slotKey(Map<?, ?> slot) {
        return slot.get("date") + " " + slot.get("time");
    }

    /** The fee the app shows on a card with no consultation type chosen: the lowest one offered. */
    private static int lowestFee(Map<String, Object> doctor) {
        List<?> modes = (List<?>) doctor.get("modes");
        int fee = (Integer) doctor.get("fee");
        int video = doctor.get("videoFee") == null ? fee : (Integer) doctor.get("videoFee");
        if (modes.contains("video") && modes.contains("in-person")) {
            return Math.min(fee, video);
        }
        return modes.contains("video") ? video : fee;
    }

    /** "~" sorts after every date, as doctors with no free slot come last. */
    private static String nextSlotKey(Map<String, Object> doctor) {
        Object next = doctor.get("nextSlot");
        return next == null ? "~" : slotKey((Map<?, ?>) next);
    }
}
