package com.mediease.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.servlet.Filter;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.filter.ForwardedHeaderFilter;

class ClientAddressFilterTest {

    /** Where the proxy's own connection comes from. */
    private static final String PROXY = "10.0.0.5";

    @Test
    void theEntryTheProxyWroteIsTheClient() throws Exception {
        MockHttpServletRequest request = request("6.6.6.6, 203.0.113.7");
        request.addHeader("Forwarded", "for=6.6.6.7");
        request.addHeader("Accept", "application/json");

        HttpServletRequest seen = pass(request, 1);
        assertThat(seen.getRemoteAddr()).isEqualTo("203.0.113.7");
        assertThat(seen.getRemoteHost()).isEqualTo("203.0.113.7");
        // What the address was settled from is gone for everything after the filter.
        assertThat(seen.getHeader("X-Forwarded-For")).isNull();
        assertThat(seen.getHeader("forwarded")).isNull();
        assertThat(Collections.list(seen.getHeaders("x-forwarded-for"))).isEmpty();
        assertThat(Collections.list(seen.getHeaderNames())).containsExactly("Accept");
        assertThat(seen.getHeader("Accept")).isEqualTo("application/json");
    }

    @Test
    void entriesAreCountedAcrossHeaderLines() throws Exception {
        MockHttpServletRequest request = request("6.6.6.6");
        request.addHeader("X-Forwarded-For", "203.0.113.7");
        assertThat(pass(request, 1).getRemoteAddr()).isEqualTo("203.0.113.7");
    }

    @Test
    void withTwoProxiesTheClientIsSecondFromTheRight() throws Exception {
        assertThat(pass(request("6.6.6.6, 203.0.113.7, 172.70.1.1"), 2).getRemoteAddr()).isEqualTo("203.0.113.7");
    }

    @Test
    void withoutAProxyTheHeaderIsIgnored() throws Exception {
        MockHttpServletRequest request = request("6.6.6.6");
        request.addHeader("Forwarded", "for=6.6.6.7");
        HttpServletRequest seen = pass(request, 0);
        assertThat(seen.getRemoteAddr()).isEqualTo(PROXY);
        assertThat(seen.getHeader("X-Forwarded-For")).isNull();
        assertThat(seen.getHeader("Forwarded")).isNull();
    }

    @Test
    void anythingButAnAddressFallsBackToTheConnection() throws Exception {
        MockHttpServletRequest noHeader = new MockHttpServletRequest();
        noHeader.setRemoteAddr(PROXY);
        assertThat(pass(noHeader, 1).getRemoteAddr()).isEqualTo(PROXY);
        // Fewer entries than proxies: it did not come through them all.
        assertThat(pass(request("203.0.113.7"), 2).getRemoteAddr()).isEqualTo(PROXY);
        // Java would look these up as host names.
        for (String entry : new String[] {"unknown", "example.com", "999.1.1.1", "010.0.0.1", "1.2.3", "", " , "}) {
            assertThat(pass(request(entry), 1).getRemoteAddr()).as(entry).isEqualTo(PROXY);
        }
    }

    @Test
    void portsAndBracketsAreDropped() throws Exception {
        assertThat(pass(request("203.0.113.7:5000"), 1).getRemoteAddr()).isEqualTo("203.0.113.7");
        assertThat(pass(request("[2001:db8:0:1::1]:443"), 1).getRemoteAddr()).isEqualTo("2001:db8:0:1::");
        assertThat(pass(request("[2001:db8:0:1::1]"), 1).getRemoteAddr()).isEqualTo("2001:db8:0:1::");
        assertThat(pass(request("::ffff:203.0.113.7"), 1).getRemoteAddr()).isEqualTo("203.0.113.7");
    }

    @Test
    void anIpv6ClientIsCountedByItsNetwork() throws Exception {
        // Any address in one /64, however it is written, is the same client.
        for (String entry : new String[] {
            "2001:db8:0:1::7", "2001:db8:0:1:ffff:1:2:3", "2001:DB8:0:1::7", "2001:0db8:0000:0001:0:0:0:7", "2001:db8::1:0:0:0:9"
        }) {
            assertThat(pass(request(entry), 1).getRemoteAddr()).as(entry).isEqualTo("2001:db8:0:1::");
        }
        assertThat(pass(request("2001:db8:0:2::7"), 1).getRemoteAddr()).isEqualTo("2001:db8:0:2::");
        assertThat(pass(request("2001:db8::7"), 1).getRemoteAddr()).isEqualTo("2001:db8:0:0::");
        assertThat(pass(request("::1.2.3.4"), 1).getRemoteAddr()).isEqualTo("0:0:0:0::");

        // The connection's own address is counted the same way.
        MockHttpServletRequest direct = new MockHttpServletRequest();
        direct.setRemoteAddr("2001:db8:0:1:0:0:0:9");
        assertThat(pass(direct, 0).getRemoteAddr()).isEqualTo("2001:db8:0:1::");
        direct.setRemoteAddr("0:0:0:0:0:0:0:1");
        assertThat(pass(direct, 0).getRemoteAddr()).isEqualTo("0:0:0:0::");
    }

    @Test
    void colonsAndHexThatAreNoAddressFallBackToTheConnection() throws Exception {
        for (String entry : new String[] {":::::::", "::::", "1::2::3", ":1:", "ffff::ffff::", "fffff::1", "1:2:3:4:5:6:7:8:9", "[2001:db8::1"}) {
            assertThat(pass(request(entry), 1).getRemoteAddr()).as(entry).isEqualTo(PROXY);
        }
    }

    @Test
    void theSchemeAndHostStillComeFromTheProxy() throws Exception {
        MockHttpServletRequest request = request("6.6.6.6, 203.0.113.7");
        request.addHeader("X-Forwarded-Proto", "https");
        request.addHeader("X-Forwarded-Host", "mediease.example");

        HttpServletRequest seen = pass(request, 1, new ForwardedHeaderFilter());
        assertThat(seen.getRemoteAddr()).isEqualTo("203.0.113.7");
        assertThat(seen.getScheme()).isEqualTo("https");
        assertThat(seen.isSecure()).isTrue();
        assertThat(seen.getServerName()).isEqualTo("mediease.example");
        assertThat(seen.getServerPort()).isEqualTo(443);
    }

    @Test
    void hopsCannotBeNegative() {
        assertThatThrownBy(() -> new ProxyProperties(-1)).isInstanceOf(IllegalArgumentException.class);
    }

    private static MockHttpServletRequest request(String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/config");
        request.setRemoteAddr(PROXY);
        request.addHeader("X-Forwarded-For", forwardedFor);
        return request;
    }

    /** The request as the code after the filter (and any filters after it) sees it. */
    private static HttpServletRequest pass(MockHttpServletRequest request, int hops, Filter... after) throws Exception {
        AtomicReference<HttpServletRequest> seen = new AtomicReference<>();
        HttpServlet servlet = new HttpServlet() {
            @Override
            protected void service(HttpServletRequest req, HttpServletResponse res) {
                seen.set(req);
            }
        };
        Filter[] filters = new Filter[after.length + 1];
        filters[0] = new ClientAddressFilter(new ProxyProperties(hops));
        System.arraycopy(after, 0, filters, 1, after.length);
        new MockFilterChain(servlet, filters).doFilter(request, new MockHttpServletResponse());
        return seen.get();
    }
}
