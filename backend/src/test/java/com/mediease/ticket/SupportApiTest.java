package com.mediease.ticket;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.activity.ActivityLog.Actor;
import com.mediease.common.error.ApiException;
import com.mediease.common.id.Ids;
import com.mediease.support.ClinicTest;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class SupportApiTest extends ClinicTest {

    private static final Actor ADMIN = new Actor("u-admin-test", "Test Admin", "admin");

    @Autowired
    private TicketDesk desk;

    @Test
    void aSignedInPatientWritesToSupport() throws Exception {
        Person patient = patient("Nisha Gupta");
        Map<String, Object> body = ticket(" Nisha Gupta ", "  Nisha.Gupta@Example.TEST ");
        body.put("subject", "  Refund not received  ");
        String id = read(postAs(patient.token(), "/api/support/tickets", body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").exists())
                .andExpect(jsonPath("$.reference", matchesPattern("TKT-[A-Z0-9]{6}")))
                .andExpect(jsonPath("$.name").value("Nisha Gupta"))
                .andExpect(jsonPath("$.email").value("nisha.gupta@example.test"))
                .andExpect(jsonPath("$.category").value("payment"))
                .andExpect(jsonPath("$.subject").value("Refund not received"))
                .andExpect(jsonPath("$.status").value("open"))
                .andExpect(jsonPath("$.createdAt").exists())
                .andReturn()).get("id").toString();
        String reference = jdbc.sql("select reference from support_tickets where id = :id").param("id", id)
                .query(String.class).single();
        assertThat(jdbc.sql("select user_id from support_tickets where id = :id").param("id", id)
                .query(String.class).single()).isEqualTo(patient.userId());

        getAs(patient.token(), "/api/support/tickets")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].reference").value(reference));
        getAs(patient("Someone Else").token(), "/api/support/tickets").andExpect(jsonPath("$", hasSize(0)));

        assertThat(adminNotifications(reference)).isNotEmpty().allSatisfy(n -> {
            assertThat(n.get("type")).isEqualTo("system");
            assertThat(n.get("body")).isEqualTo("Nisha Gupta: Refund not received");
            assertThat(n.get("link")).isEqualTo("/admin/activity");
        });
        assertThat(activity(reference)).singleElement().satisfies(a -> {
            assertThat(a.get("action")).isEqualTo("ticket.created");
            assertThat(a.get("actor_id")).isEqualTo(patient.userId());
            assertThat(a.get("details")).isEqualTo("Refund not received");
        });

        // Doctors write to support too.
        postAs(doctor(false).token(), "/api/support/tickets", ticket("Dr Test", unique("doctor")))
                .andExpect(status().isCreated());
    }

    @Test
    void aGuestWritesToSupportWithoutSigningIn() throws Exception {
        String reference = read(guest("10.20.0.1", ticket("Guest Visitor", unique("guest")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("open"))
                .andReturn()).get("reference").toString();
        assertThat(jdbc.sql("select count(*) from support_tickets where reference = :ref and user_id is null")
                .param("ref", reference).query(Integer.class).single()).isEqualTo(1);
        assertThat(activity(reference)).singleElement().satisfies(a -> assertThat(a.get("actor_id")).isEqualTo("guest"));

        mvc.perform(MockMvcRequestBuilders.post("/api/support/tickets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonMapper.writeValueAsString(ticket("Guest Visitor", unique("guest")))))
                .andExpect(status().isUnauthorized());
        mvc.perform(MockMvcRequestBuilders.get("/api/support/tickets")).andExpect(status().isUnauthorized());
    }

    @Test
    void theFormIsChecked() throws Exception {
        Person patient = patient("Form Checker");
        Map<String, Object> body = ticket("", "not-an-email");
        body.put("category", "complaint");
        body.put("subject", "Hi");
        body.put("message", "Help!");
        postAs(patient.token(), "/api/support/tickets", body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.name").value("Enter your name."))
                .andExpect(jsonPath("$.error.fields.email").value("Enter a valid email address."))
                .andExpect(jsonPath("$.error.fields.category").value("Choose a topic from the list."))
                .andExpect(jsonPath("$.error.fields.subject").value("Use 4 to 120 characters for the subject."))
                .andExpect(jsonPath("$.error.fields.message").value("Write 15 to 1000 characters."));
        guest("10.20.0.2", body).andExpect(status().isBadRequest());
        assertThat(jdbc.sql("select count(*) from support_tickets where name = 'Form Checker'")
                .query(Integer.class).single()).isZero();
    }

    @Test
    void fiveTicketsADayPerAccountOrGuestEmail() throws Exception {
        Person patient = patient("Busy Writer");
        String email = unique("busy");
        for (int i = 0; i < TicketService.MAX_PER_DAY; i++) {
            postAs(patient.token(), "/api/support/tickets", ticket("Busy Writer", email)).andExpect(status().isCreated());
        }
        postAs(patient.token(), "/api/support/tickets", ticket("Busy Writer", email))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("rate-limited"))
                .andExpect(jsonPath("$.error.message.en").value(
                        "You have sent 5 messages to support today. We will answer them; please wait before sending more."))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER));
        // A new address does not help a signed-in account.
        postAs(patient.token(), "/api/support/tickets", ticket("Busy Writer", unique("busy")))
                .andExpect(status().isTooManyRequests());
        assertThat(jdbc.sql("select count(*) from support_tickets where user_id = :user")
                .param("user", patient.userId()).query(Integer.class).single())
                .isEqualTo(TicketService.MAX_PER_DAY);
    }

    @Test
    void guestTicketsWithSomeonesEmailDoNotUseUpTheirLimit() throws Exception {
        String email = unique("victim");
        for (int i = 0; i < TicketService.MAX_PER_DAY; i++) {
            guest("10.20.0.6", ticket("Pretender", i % 2 == 0 ? email : email.toUpperCase()))
                    .andExpect(status().isCreated());
        }
        // The address is limited for guests, whatever its case ...
        guest("10.20.0.7", ticket("Pretender", email.toUpperCase())).andExpect(status().isTooManyRequests());
        // ... but the owner, signed in, still has their own five.
        Person owner = patient("Address Owner");
        postAs(owner.token(), "/api/support/tickets", ticket("Address Owner", email)).andExpect(status().isCreated());
    }

    @Test
    void tenGuestTicketsAnHourPerClientAddress() throws Exception {
        for (int i = 0; i < GuestTicketThrottle.MAX_PER_HOUR; i++) {
            guest("10.20.0.4", ticket("Guest " + i, unique("flood"))).andExpect(status().isCreated());
        }
        guest("10.20.0.4", ticket("Guest 11", unique("flood")))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("rate-limited"))
                .andExpect(header().exists(HttpHeaders.RETRY_AFTER));
        guest("10.20.0.5", ticket("Guest 12", unique("flood"))).andExpect(status().isCreated());
    }

    @Test
    void theDeskMovesATicketAlong() throws Exception {
        Person patient = patient("Desk Case");
        Map<String, Object> created = read(postAs(patient.token(), "/api/support/tickets", ticket("Desk Case", unique("desk")))
                .andReturn());
        String id = created.get("id").toString();
        String reference = created.get("reference").toString();

        desk.setStatus(ADMIN, id, "in-progress");
        desk.setStatus(ADMIN, id, "in-progress");
        desk.setStatus(ADMIN, id, "resolved");
        getAs(patient.token(), "/api/support/tickets").andExpect(jsonPath("$[0].status").value("resolved"));
        assertThat(jdbc.sql("select action from activity_log where target = :ref and actor_id = :admin order by at")
                .param("ref", reference).param("admin", ADMIN.id()).query(String.class).list())
                .containsExactly("ticket.in-progress", "ticket.resolved");

        assertThatThrownBy(() -> desk.setStatus(ADMIN, id, "closed")).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> desk.setStatus(ADMIN, "tkt-missing", "resolved")).isInstanceOf(ApiException.class);
    }

    // ---- Helpers ----------------------------------------------------------------------------------

    private static Map<String, Object> ticket(String name, String email) {
        Map<String, Object> body = new HashMap<>();
        body.put("name", name);
        body.put("email", email);
        body.put("category", "payment");
        body.put("subject", "Refund not received");
        body.put("message", "I cancelled my visit three days ago and the refund has not arrived.");
        return body;
    }

    private static String unique(String prefix) {
        return Ids.newId(prefix) + "@example.test";
    }

    private ResultActions guest(String clientAddress, Map<String, ?> body) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.post("/api/support/guest-tickets")
                .with(request -> {
                    request.setRemoteAddr(clientAddress);
                    return request;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content(jsonMapper.writeValueAsString(body)));
    }

    private List<Map<String, Object>> adminNotifications(String reference) {
        return jdbc.sql("""
                        select n.type, n.body ->> 'en' as body, n.link from notifications n
                          join users u on u.id = n.user_id
                         where u.role = 'admin' and n.title ->> 'en' = :title
                        """)
                .param("title", "New support ticket " + reference).query().listOfRows();
    }
}
