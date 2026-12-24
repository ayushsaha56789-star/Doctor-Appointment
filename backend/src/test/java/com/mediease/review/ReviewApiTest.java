package com.mediease.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.error.ApiException;
import com.mediease.common.time.ClinicTime;
import com.mediease.support.ClinicTest;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class ReviewApiTest extends ClinicTest {

    private static final String COMMENT = "Listened carefully and explained the treatment well.";
    private static final Actor ADMIN = new Actor("u-admin-test", "Test Admin", "admin");

    @Autowired
    private ReviewModeration moderation;

    @Test
    void aPatientReviewsACompletedVisitAndTheRatingFollows() throws Exception {
        Person doctor = doctor(false);
        Person rohan = patient("Rohan Kumar Mehta");
        String visit = completedVisit(rohan, doctor, 2);

        getAs(rohan.token(), "/api/patient/reviews")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviews", hasSize(0)))
                .andExpect(jsonPath("$.awaiting", hasSize(1)))
                .andExpect(jsonPath("$.awaiting[0].visit.appointmentId").value(visit))
                .andExpect(jsonPath("$.awaiting[0].visit.forMember").value(false))
                .andExpect(jsonPath("$.awaiting[0].doctor.name").value(doctor.name()))
                .andExpect(jsonPath("$.awaiting[0].doctor.specialist.en").exists())
                .andExpect(jsonPath("$.awaiting[0].daysLeft").value(28))
                .andExpect(jsonPath("$.expired").value(0))
                .andExpect(jsonPath("$.average").doesNotExist());

        Map<String, Object> body = review(visit, 4, COMMENT);
        body.put("title", "  Very helpful  ");
        body.put("tags", List.of("on time", "Friendly", " friendly ", ""));
        postAs(rohan.token(), "/api/patient/reviews", body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", startsWith("rv-")))
                .andExpect(jsonPath("$.status").value("published"))
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.rating").value(4))
                .andExpect(jsonPath("$.title").value("Very helpful"))
                .andExpect(jsonPath("$.tags", hasSize(2)))
                .andExpect(jsonPath("$.tags[0]").value("On time"))
                .andExpect(jsonPath("$.tags[1]").value("Friendly"))
                .andExpect(jsonPath("$.date").value(today().toString()))
                .andExpect(jsonPath("$.doctor.id").value(doctor.id()))
                .andExpect(jsonPath("$.visit.appointmentId").value(visit))
                .andExpect(jsonPath("$.version").value(0));
        assertThat(doctorRating(doctor)).containsEntry("rating", 4.0).containsEntry("review_count", 1);
        assertThat(notifications(doctor)).singleElement().satisfies(n -> {
            assertThat(n.get("type")).isEqualTo("review");
            assertThat(n.get("title")).isEqualTo("New 4★ review");
            assertThat(n.get("body")).isEqualTo("Rohan M.: “" + COMMENT + "”");
            assertThat(n.get("link")).isEqualTo("/doctor/reviews");
        });
        assertThat(activity("Rohan M.")).anySatisfy(a -> {
            assertThat(a.get("action")).isEqualTo("review.created");
            assertThat(a.get("actor_id")).isEqualTo(rohan.userId());
            assertThat(a.get("details")).isEqualTo("4★");
        });

        postAs(rohan.token(), "/api/patient/reviews", review(visit, 5, COMMENT))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("already-reviewed"));

        Person gita = patient("Gita");
        postAs(gita.token(), "/api/patient/reviews", review(completedVisit(gita, doctor, 5), 5, COMMENT))
                .andExpect(status().isCreated());
        Person anil = patient("Anil Rao");
        postAs(anil.token(), "/api/patient/reviews", review(completedVisit(anil, doctor, 1), 5, COMMENT))
                .andExpect(status().isCreated());
        // (4 + 5 + 5) / 3 = 4.67, shown as 4.7
        assertThat(doctorRating(doctor)).containsEntry("rating", 4.7).containsEntry("review_count", 3);

        getAs(rohan.token(), "/api/patient/reviews")
                .andExpect(jsonPath("$.reviews", hasSize(1)))
                .andExpect(jsonPath("$.reviews[0].visit.code").exists())
                .andExpect(jsonPath("$.awaiting", hasSize(0)))
                .andExpect(jsonPath("$.average").value(4.0));

        publicReviews(doctor, "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.rating").value(4.7))
                .andExpect(jsonPath("$.reviewCount").value(3))
                .andExpect(jsonPath("$.distribution['5']").value(2))
                .andExpect(jsonPath("$.distribution['4']").value(1))
                .andExpect(jsonPath("$.distribution['1']").value(0))
                .andExpect(jsonPath("$.size").value(5))
                .andExpect(jsonPath("$.items", hasSize(3)))
                .andExpect(jsonPath("$.items[*].patientName", containsInAnyOrder("Rohan M.", "Gita", "Anil R.")))
                .andExpect(jsonPath("$.items[0].patientId").doesNotExist())
                .andExpect(jsonPath("$.items[0].appointmentId").doesNotExist())
                .andExpect(jsonPath("$.items[0].status").doesNotExist());
        publicReviews(doctor, "?sort=lowest").andExpect(jsonPath("$.items[0].rating").value(4));
        publicReviews(doctor, "?sort=highest&size=1&page=1")
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].rating").value(5))
                .andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.total").value(3));
        publicReviews(doctor, "?sort=highest&size=1&page=2").andExpect(jsonPath("$.items[0].patientName").value("Rohan M."));
        publicReviews(doctor, "?sort=best")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.sort").exists());
        mvc.perform(MockMvcRequestBuilders.get("/api/doctors/no-such-doctor/reviews"))
                .andExpect(status().isNotFound());
        publicReviews(doctor, "?page=1000").andExpect(status().isOk());
        publicReviews(doctor, "?page=1001")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"));
        getAs(doctor.token(), "/api/doctor/reviews?page=1001").andExpect(status().isBadRequest());
    }

    @Test
    void reviewsFollowTheVisitRules() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Meera Shah");
        String upcoming = insertAppointment(patient, doctor,
                today().plusDays(2).atTime(LocalTime.of(10, 0)).atZone(ClinicTime.INDIA).toInstant(), "confirmed", "paid");
        postAs(patient.token(), "/api/patient/reviews", review(upcoming, 5, COMMENT))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"))
                .andExpect(jsonPath("$.error.message.en").value("You can review a visit once it is completed."));

        String tooOld = completedVisit(patient, doctor, 31);
        postAs(patient.token(), "/api/patient/reviews", review(tooOld, 5, COMMENT))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.message.en").value("Reviews can be written up to 30 days after the visit."));
        String lastDay = completedVisit(patient, doctor, 30);
        getAs(patient.token(), "/api/patient/reviews")
                .andExpect(jsonPath("$.awaiting", hasSize(1)))
                .andExpect(jsonPath("$.awaiting[0].daysLeft").value(0))
                .andExpect(jsonPath("$.expired").value(1));

        Person someoneElse = patient("Someone Else");
        postAs(someoneElse.token(), "/api/patient/reviews", review(lastDay, 5, COMMENT))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.message.en").value("Appointment not found."));

        postAs(patient.token(), "/api/patient/reviews", review(lastDay, 5, "Too short"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.comment").value("Write 20 to 1000 characters."));
        postAs(patient.token(), "/api/patient/reviews", review(lastDay, 6, COMMENT))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.rating").value("Choose 1 to 5 stars."));
        Map<String, Object> badTag = review(lastDay, 5, COMMENT);
        badTag.put("tags", List.of("Friendly", "Best doctor ever"));
        postAs(patient.token(), "/api/patient/reviews", badTag)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.tags").value("Choose tags from the list."));
        Map<String, Object> longTitle = review(lastDay, 5, COMMENT);
        longTitle.put("title", "x".repeat(81));
        postAs(patient.token(), "/api/patient/reviews", longTitle)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.title").exists());

        postAs(patient.token(), "/api/patient/reviews", review(lastDay, 5, COMMENT)).andExpect(status().isCreated());
        getAs(doctor.token(), "/api/patient/reviews").andExpect(status().isForbidden());
        getAs(patient.token(), "/api/doctor/reviews").andExpect(status().isForbidden());
    }

    @Test
    void aFamilyMembersVisitIsReviewedUnderTheAccountHoldersName() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Kavita Iyer");
        String member = familyMember(patient, "Arjun Iyer");
        String visit = completedVisit(patient, doctor, 3);
        jdbc.sql("update appointments set member_id = :member, patient_name = 'Arjun Iyer' where id = :id")
                .param("member", member).param("id", visit).update();

        getAs(patient.token(), "/api/patient/reviews")
                .andExpect(jsonPath("$.awaiting[0].visit.patientName").value("Arjun Iyer"))
                .andExpect(jsonPath("$.awaiting[0].visit.forMember").value(true));
        postAs(patient.token(), "/api/patient/reviews", review(visit, 5, COMMENT))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.visit.patientName").value("Arjun Iyer"));
        publicReviews(doctor, "").andExpect(jsonPath("$.items[0].patientName").value("Kavita I."));
    }

    @Test
    void contactDetailsHoldAReviewForACheck() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Sunil Verma");
        postAs(patient.token(), "/api/patient/reviews",
                review(completedVisit(patient, doctor, 1), 5, "Great clinic, call me on +91 98765-43210 for a discount."))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("flagged"));
        assertThat(doctorRating(doctor)).containsEntry("rating", 0.0).containsEntry("review_count", 0);
        assertThat(notifications(doctor)).isEmpty();
        publicReviews(doctor, "").andExpect(jsonPath("$.total").value(0)).andExpect(jsonPath("$.items", hasSize(0)));
        assertThat(adminNotifications("Sunil V.")).isNotEmpty().allSatisfy(n -> {
            assertThat(n.get("title")).isEqualTo("Review held for a check");
            assertThat(n.get("body")).isEqualTo("A review of " + doctor.name() + " by Sunil V. gives contact details or a link.");
        });
        assertThat(activity("Sunil V.")).anySatisfy(a -> {
            assertThat(a.get("action")).isEqualTo("review.flagged");
            assertThat(a.get("actor_id")).isEqualTo("system");
        });

        // The doctor still sees it, marked as held.
        getAs(doctor.token(), "/api/doctor/reviews")
                .andExpect(jsonPath("$.items[0].status").value("flagged"));

        // A published review edited to carry a link is held too, and leaves the rating.
        Person other = patient("Leela Nair");
        String id = read(postAs(other.token(), "/api/patient/reviews", review(completedVisit(other, doctor, 1), 4, COMMENT))
                .andExpect(jsonPath("$.status").value("published")).andReturn()).get("id").toString();
        assertThat(doctorRating(doctor)).containsEntry("rating", 4.0).containsEntry("review_count", 1);
        Map<String, Object> edit = edit(4, "Book through www.cheap-clinic-deals.com instead, it is quicker.", 0);
        putAs(other.token(), "/api/patient/reviews/" + id, edit)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("flagged"));
        assertThat(doctorRating(doctor)).containsEntry("rating", 0.0).containsEntry("review_count", 0);

        for (String clean : List.of("Waited 20 minutes, BP 120/80 checked twice, follow-up on 12-03-2026.",
                "Explained everything. 10/10 would visit again! Fees were fine.")) {
            assertThat(ReviewRules.hasContactDetails(clean)).as(clean).isFalse();
        }
        for (String contact : List.of("mail me at rohan.m@example.com", "visit https://example.org", "9876543210 anytime",
                "see bestdoctors.in.net or drdeals.co.in")) {
            assertThat(ReviewRules.hasContactDetails(contact)).as(contact).isTrue();
        }
    }

    @Test
    void editingAndDeletingMoveTheRating() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Farah Khan");
        String visit = completedVisit(patient, doctor, 4);
        String id = read(postAs(patient.token(), "/api/patient/reviews", review(visit, 5, COMMENT)).andReturn())
                .get("id").toString();
        assertThat(doctorRating(doctor)).containsEntry("rating", 5.0).containsEntry("review_count", 1);

        putAs(patient.token(), "/api/patient/reviews/" + id, edit(3, "It was fine, but the waiting room was crowded.", 0))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rating").value(3))
                .andExpect(jsonPath("$.comment").value("It was fine, but the waiting room was crowded."))
                .andExpect(jsonPath("$.status").value("published"))
                .andExpect(jsonPath("$.version").value(1));
        assertThat(doctorRating(doctor)).containsEntry("rating", 3.0).containsEntry("review_count", 1);
        putAs(patient.token(), "/api/patient/reviews/" + id, edit(4, COMMENT, 0))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("conflict"));

        Person stranger = patient("Not The Author");
        putAs(stranger.token(), "/api/patient/reviews/" + id, edit(1, COMMENT, null)).andExpect(status().isNotFound());
        delete(stranger.token(), "/api/patient/reviews/" + id).andExpect(status().isNotFound());

        delete(patient.token(), "/api/patient/reviews/" + id).andExpect(status().isNoContent());
        assertThat(doctorRating(doctor)).containsEntry("rating", 0.0).containsEntry("review_count", 0);
        assertThat(activity("Farah K.")).extracting(a -> a.get("action"))
                .contains("review.created", "review.updated", "review.deleted");
        getAs(patient.token(), "/api/patient/reviews")
                .andExpect(jsonPath("$.reviews", hasSize(0)))
                .andExpect(jsonPath("$.awaiting[0].visit.appointmentId").value(visit));
        delete(patient.token(), "/api/patient/reviews/" + id).andExpect(status().isNotFound());
    }

    @Test
    void aReviewKeepsATagTheFormNoLongerOffers() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Meera Pillai");
        String visit = completedVisit(patient, doctor, 6);
        String id = read(postAs(patient.token(), "/api/patient/reviews", review(visit, 4, COMMENT)).andReturn())
                .get("id").toString();
        // Older reviews carry "Good listener", which the form now calls "Patient listener".
        jdbc.sql("update reviews set tags = array['Good listener', 'Friendly'] where id = :id").param("id", id).update();

        Map<String, Object> unchanged = edit(5, COMMENT, 0);
        unchanged.put("tags", List.of("good listener", "Friendly"));
        putAs(patient.token(), "/api/patient/reviews/" + id, unchanged)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rating").value(5))
                .andExpect(jsonPath("$.tags[0]").value("Good listener"))
                .andExpect(jsonPath("$.tags[1]").value("Friendly"));

        Map<String, Object> invented = edit(5, COMMENT, 1);
        invented.put("tags", List.of("Good listener", "Best doctor ever"));
        putAs(patient.token(), "/api/patient/reviews/" + id, invented)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.tags").value("Choose tags from the list."));

        // A new review cannot pick the old tag.
        Map<String, Object> fresh = review(completedVisit(patient, doctor, 7), 5, COMMENT);
        fresh.put("tags", List.of("Good listener"));
        postAs(patient.token(), "/api/patient/reviews", fresh)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.tags").exists());
    }

    @Test
    void theDoctorRepliesAndSeesTheirReviews() throws Exception {
        Person doctor = doctor(false);
        Person ravi = patient("Ravi Das");
        Person sita = patient("Sita Ram");
        String five = read(postAs(ravi.token(), "/api/patient/reviews", review(completedVisit(ravi, doctor, 3), 5, COMMENT))
                .andReturn()).get("id").toString();
        String three = read(postAs(sita.token(), "/api/patient/reviews", review(completedVisit(sita, doctor, 2), 3, COMMENT))
                .andReturn()).get("id").toString();
        // Ravi wrote his a day earlier, so the newest-first order is fixed.
        jdbc.sql("update reviews set date = date - 1 where id = :id").param("id", five).update();

        getAs(doctor.token(), "/api/doctor/reviews")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.all").value(2))
                .andExpect(jsonPath("$.awaitingReply").value(2))
                .andExpect(jsonPath("$.replyRate").value(0))
                .andExpect(jsonPath("$.rating").value(4.0))
                .andExpect(jsonPath("$.size").value(8))
                .andExpect(jsonPath("$.distribution['3']").value(1))
                .andExpect(jsonPath("$.items[0].id").value(three))
                .andExpect(jsonPath("$.items[0].patientName").value("Sita R."));
        getAs(doctor.token(), "/api/doctor/reviews?filter=5")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(five));
        getAs(doctor.token(), "/api/doctor/reviews?filter=stars")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.filter").exists());

        putAs(doctor.token(), "/api/doctor/reviews/" + five + "/reply", Map.of("text", "ok"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.text").value("Write 5 to 600 characters."));
        putAs(doctor.token(), "/api/doctor/reviews/" + five + "/reply", Map.of("text", "  Thank you, Ravi. Glad you feel better.  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorReply.text").value("Thank you, Ravi. Glad you feel better."))
                .andExpect(jsonPath("$.doctorReply.date").value(today().toString()));
        putAs(doctor.token(), "/api/doctor/reviews/" + five + "/reply", Map.of("text", "Thank you, Ravi. Take care."))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.doctorReply.text").value("Thank you, Ravi. Take care."));
        assertThat(notifications(ravi)).singleElement().satisfies(n -> {
            assertThat(n.get("type")).isEqualTo("review");
            assertThat(n.get("title")).isEqualTo("The doctor replied to your review");
            assertThat(n.get("body")).isEqualTo("Thank you, Ravi. Glad you feel better.");
            assertThat(n.get("link")).isEqualTo("/patient/reviews");
        });
        getAs(doctor.token(), "/api/doctor/reviews?filter=reply")
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(three))
                .andExpect(jsonPath("$.replyRate").value(50));
        publicReviews(doctor, "?sort=highest")
                .andExpect(jsonPath("$.items[0].doctorReply.text").value("Thank you, Ravi. Take care."));
        getAs(ravi.token(), "/api/patient/reviews")
                .andExpect(jsonPath("$.reviews[0].doctorReply.text").value("Thank you, Ravi. Take care."));

        Person otherDoctor = doctor(false);
        putAs(otherDoctor.token(), "/api/doctor/reviews/" + five + "/reply", Map.of("text", "Not my patient at all."))
                .andExpect(status().isNotFound());

        moderation.setStatus(ADMIN, three, "hidden");
        getAs(doctor.token(), "/api/doctor/reviews")
                .andExpect(jsonPath("$.all").value(1))
                .andExpect(jsonPath("$.items", hasSize(1)));
        putAs(doctor.token(), "/api/doctor/reviews/" + three + "/reply", Map.of("text", "Sorry to hear that."))
                .andExpect(status().isNotFound());
    }

    @Test
    void moderationKeepsTheRatingInStep() throws Exception {
        Person doctor = doctor(false);
        Person patient = patient("Usha Pillai");
        String id = read(postAs(patient.token(), "/api/patient/reviews", review(completedVisit(patient, doctor, 1), 4, COMMENT))
                .andReturn()).get("id").toString();

        moderation.setStatus(ADMIN, id, "hidden");
        assertThat(doctorRating(doctor)).containsEntry("rating", 0.0).containsEntry("review_count", 0);
        moderation.setStatus(ADMIN, id, "hidden");
        moderation.setStatus(ADMIN, id, "pending");
        assertThat(doctorRating(doctor)).containsEntry("review_count", 0);
        moderation.setStatus(ADMIN, id, "published");
        assertThat(doctorRating(doctor)).containsEntry("rating", 4.0).containsEntry("review_count", 1);
        assertThat(jdbc.sql("select action, level from activity_log where target = 'Usha P.' and actor_id = :admin order by at")
                .param("admin", ADMIN.id()).query().listOfRows())
                .extracting(a -> a.get("action") + "/" + a.get("level"))
                .containsExactly("review.hidden/warning", "review.pending/info", "review.published/info");
        getAs(patient.token(), "/api/patient/reviews").andExpect(jsonPath("$.reviews[0].status").value("published"));

        assertThatThrownBy(() -> moderation.setStatus(ADMIN, id, "gone")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> moderation.setStatus(ADMIN, "rv-missing", "hidden")).isInstanceOf(ApiException.class);

        moderation.delete(ADMIN, id);
        assertThat(doctorRating(doctor)).containsEntry("rating", 0.0).containsEntry("review_count", 0);
    }

    @Test
    void helpfulVotesCountOncePerAccount() throws Exception {
        Person doctor = doctor(false);
        Person author = patient("Deepa Joshi");
        String id = read(postAs(author.token(), "/api/patient/reviews", review(completedVisit(author, doctor, 1), 5, COMMENT))
                .andReturn()).get("id").toString();
        Person reader = patient("Reader One");

        postAs(reader.token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.helpfulCount").value(1))
                .andExpect(jsonPath("$.voted").value(true));
        postAs(reader.token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(jsonPath("$.helpfulCount").value(1));
        postAs(patient("Reader Two").token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(jsonPath("$.helpfulCount").value(2));
        postAs(doctor(false).token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(jsonPath("$.helpfulCount").value(3));
        publicReviews(doctor, "").andExpect(jsonPath("$.items[0].helpfulCount").value(3));
        getAs(reader.token(), "/api/reviews/helpful?doctorId=" + doctor.id())
                .andExpect(jsonPath("$.reviewIds", hasSize(1)))
                .andExpect(jsonPath("$.reviewIds[0]").value(id))
                .andExpect(jsonPath("$.ownReviewIds", hasSize(0)));
        getAs(author.token(), "/api/reviews/helpful?doctorId=" + doctor.id())
                .andExpect(jsonPath("$.reviewIds", hasSize(0)))
                .andExpect(jsonPath("$.ownReviewIds", hasSize(1)))
                .andExpect(jsonPath("$.ownReviewIds[0]").value(id));

        postAs(author.token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.message.en").value(containsString("your own review")));
        postAs(doctor.token(), "/api/reviews/" + id + "/helpful", null)
                .andExpect(status().isForbidden());
        mvc.perform(MockMvcRequestBuilders.post("/api/reviews/" + id + "/helpful")).andExpect(status().isUnauthorized());

        // Votes do not count as edits: the author's next edit still applies.
        putAs(author.token(), "/api/patient/reviews/" + id, edit(5, COMMENT + " Thank you!", 0)).andExpect(status().isOk());

        moderation.setStatus(ADMIN, id, "hidden");
        postAs(reader.token(), "/api/reviews/" + id + "/helpful", null).andExpect(status().isNotFound());
        getAs(reader.token(), "/api/reviews/helpful?doctorId=" + doctor.id()).andExpect(jsonPath("$.reviewIds", hasSize(0)));
        getAs(author.token(), "/api/reviews/helpful?doctorId=" + doctor.id()).andExpect(jsonPath("$.ownReviewIds", hasSize(0)));
    }

    // ---- Helpers ----------------------------------------------------------------------------------

    /** A completed in-person visit {@code daysAgo} days ago at 10:00. */
    private String completedVisit(Person patient, Person doctor, int daysAgo) {
        return insertAppointment(patient, doctor,
                today().minusDays(daysAgo).atTime(LocalTime.of(10, 0)).atZone(ClinicTime.INDIA).toInstant(),
                "completed", "paid");
    }

    private static Map<String, Object> review(String appointmentId, int rating, String comment) {
        Map<String, Object> body = new HashMap<>();
        body.put("appointmentId", appointmentId);
        body.put("rating", rating);
        body.put("comment", comment);
        return body;
    }

    private static Map<String, Object> edit(int rating, String comment, Integer version) {
        Map<String, Object> body = new HashMap<>();
        body.put("rating", rating);
        body.put("comment", comment);
        body.put("tags", List.of("Thorough"));
        body.put("version", version);
        return body;
    }

    private ResultActions publicReviews(Person doctor, String query) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get("/api/doctors/" + doctor.id() + "/reviews" + query));
    }

    private ResultActions putAs(String token, String url, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.put(url)
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }

    private ResultActions delete(String token, String url) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.delete(url).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    private Map<String, Object> doctorRating(Person doctor) {
        return jdbc.sql("select cast(rating as float8) as rating, review_count from doctors where id = :id")
                .param("id", doctor.id()).query().singleRow();
    }

    private List<Map<String, Object>> adminNotifications(String patientName) {
        return jdbc.sql("""
                        select n.title ->> 'en' as title, n.body ->> 'en' as body from notifications n
                          join users u on u.id = n.user_id
                         where u.role = 'admin' and n.body ->> 'en' like :name
                        """)
                .param("name", "% by " + patientName + " %").query().listOfRows();
    }
}
