package com.mediease.common.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Settles the client's address once, for everything after it: the per-address limits on sign-in,
 * registration, password resets, MediAssist and guest support requests all read
 * {@link HttpServletRequest#getRemoteAddr()}.
 *
 * <p>A proxy appends the address it saw to {@code X-Forwarded-For}, so the trustworthy entry is
 * counted from the right ({@link ProxyProperties#hops()}). The leftmost entry, which Spring's own
 * forwarded-header handling would use, is whatever the client sent, so a script could give every
 * request a new address. This filter hides {@code X-Forwarded-For} and {@code Forwarded} from what
 * follows, so nothing later reads them again; the scheme and host ({@code X-Forwarded-Proto},
 * {@code -Host}, {@code -Port}) are still applied afterwards by Spring's {@code ForwardedHeaderFilter}.
 *
 * <p>An entry that is not an IP address is never used: the connection's address stands in.
 *
 * <p>An IPv6 client is counted by its /64 network, written {@code 2001:db8:0:1::}. A home line or a
 * phone usually gets at least a /64 to itself and can pick any address in it, so counting addresses
 * one by one would let it skip every limit. The same address spelled differently ({@code 2001:DB8::7},
 * {@code 2001:db8:0:0:0:0:0:7}) counts once, and {@code ::ffff:a.b.c.d} counts as {@code a.b.c.d}.
 */
public final class ClientAddressFilter extends OncePerRequestFilter {

    static final String FORWARDED_FOR = "X-Forwarded-For";
    static final String FORWARDED = "Forwarded";

    private static final Logger log = LoggerFactory.getLogger(ClientAddressFilter.class);
    /**
     * Four numbers up to 255 without leading zeros: anything looser (999.1.1.1, 010.0.0.1) Java
     * would not read as an address, and would look up as a host name instead.
     */
    private static final String OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
    private static final Pattern IPV4 = Pattern.compile("(?:" + OCTET + "\\.){3}" + OCTET);
    /**
     * Hex groups and colons, with an optional IPv4 tail: only the characters an IPv6 address may
     * have. Whether they make one ({@code 1::2::3} does not) is settled when it is read.
     */
    private static final Pattern IPV6 = Pattern.compile(
            "[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){1,7}(?::(?:" + OCTET + "\\.){3}" + OCTET + ")?");

    private final int hops;
    /** The fewest X-Forwarded-For entries any request has carried, for the start-up check in the log. */
    private final AtomicInteger fewestEntries = new AtomicInteger(Integer.MAX_VALUE);

    public ClientAddressFilter(ProxyProperties properties) {
        this.hops = properties.hops();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        chain.doFilter(new ClientAddressRequest(request, clientAddress(request)), response);
    }

    @Override
    protected boolean shouldNotFilterAsyncDispatch() {
        return false;
    }

    @Override
    protected boolean shouldNotFilterErrorDispatch() {
        return false;
    }

    String clientAddress(HttpServletRequest request) {
        String connection = request.getRemoteAddr();
        String own = connection != null ? key(connection) : null;
        if (own != null) {
            connection = own;
        }
        if (hops == 0) {
            return connection;
        }
        List<String> entries = new ArrayList<>();
        for (Enumeration<String> values = request.getHeaders(FORWARDED_FOR); values != null && values.hasMoreElements(); ) {
            for (String entry : values.nextElement().split(",")) {
                if (!entry.isBlank()) {
                    entries.add(entry.trim());
                }
            }
        }
        noteEntries(entries.size());
        if (entries.size() < hops) {
            // It did not come through every proxy (a health check from inside the host, say).
            return connection;
        }
        String address = key(entries.get(entries.size() - hops));
        return address != null ? address : connection;
    }

    /**
     * What the limits count: an IPv4 address as it is, an IPv6 address as its /64 network. Null if
     * the entry is not an IP address.
     */
    static String key(String entry) {
        String s = bare(entry);
        if (s == null || s.indexOf(':') < 0) {
            return s;
        }
        InetAddress address;
        try {
            // In brackets Java reads it as an IPv6 literal or refuses it: it never looks up a host name.
            address = InetAddress.getByName("[" + s + "]");
        } catch (UnknownHostException e) {
            return null;
        }
        if (address instanceof Inet4Address) {
            return address.getHostAddress(); // ::ffff:a.b.c.d
        }
        byte[] b = address.getAddress();
        StringBuilder network = new StringBuilder();
        for (int i = 0; i < 8; i += 2) {
            network.append(Integer.toHexString((b[i] & 0xff) << 8 | (b[i + 1] & 0xff))).append(':');
        }
        return network.append(':').toString();
    }

    /** The address without IPv6 brackets or a port, or null if it does not look like an IP address. */
    private static String bare(String entry) {
        String s = entry;
        if (s.startsWith("[")) {
            int end = s.indexOf(']');
            s = end > 0 ? s.substring(1, end) : "";
        } else if (s.indexOf(':') == s.lastIndexOf(':') && s.indexOf(':') > 0) {
            s = s.substring(0, s.indexOf(':')); // IPv4 with a port
        }
        return IPV4.matcher(s).matches() || IPV6.matcher(s).matches() ? s : null;
    }

    /**
     * Logs, without any address, each time a request arrives with fewer entries than any before.
     * A request whose client sent no header of its own shows how many proxies really add one; if
     * the lowest number logged stays above {@code hops}, the setting is too low.
     */
    private void noteEntries(int count) {
        int fewest = fewestEntries.get();
        if (count > 0 && count < fewest && fewestEntries.compareAndSet(fewest, count)) {
            log.info("A request arrived with {} X-Forwarded-For entr{}, the fewest so far; the client address is"
                    + " entry {} from the right (MEDIEASE_PROXY_HOPS).", count, count == 1 ? "y" : "ies", hops);
        }
    }

    /** The request with the settled address, and without the headers it was settled from. */
    private static final class ClientAddressRequest extends HttpServletRequestWrapper {

        private final String address;

        ClientAddressRequest(HttpServletRequest request, String address) {
            super(request);
            this.address = address;
        }

        private static boolean hidden(String name) {
            return FORWARDED_FOR.equalsIgnoreCase(name) || FORWARDED.equalsIgnoreCase(name);
        }

        @Override
        public String getRemoteAddr() {
            return address;
        }

        @Override
        public String getRemoteHost() {
            return address;
        }

        @Override
        public String getHeader(String name) {
            return hidden(name) ? null : super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            return hidden(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
        }

        @Override
        public Enumeration<String> getHeaderNames() {
            List<String> names = new ArrayList<>();
            for (Enumeration<String> all = super.getHeaderNames(); all != null && all.hasMoreElements(); ) {
                String name = all.nextElement();
                if (!hidden(name)) {
                    names.add(name);
                }
            }
            return Collections.enumeration(names);
        }
    }
}
