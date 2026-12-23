package com.mediease.notification;

import com.mediease.auth.AccountStatusCache;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Live notifications over Server-Sent Events. Each open stream belongs to one account and has its
 * own virtual thread, which sends that stream's events in order, so a slow client holds up no one
 * else. The events:
 * <ul>
 *   <li>{@code unread}: {@code {"unread": n}}, first when the stream opens and again whenever the
 *       count changes (a new notification, or one read, unread or removed in another tab).</li>
 *   <li>{@code notification}: a new notification, as in the list.</li>
 *   <li>{@code end}: {@code {"reason": ...}}, the last event before the server closes the stream
 *       (see {@link Reason}).</li>
 * </ul>
 * A quiet stream gets a comment every {@code heartbeat}. Events are sent only once the change is
 * committed, so a booking that fails sends nothing. Streams that missed something (closed,
 * reconnecting) catch up by reading the list again; events are not replayed.
 * <p>
 * The streams are held in memory, so this works with one backend instance, as deployed. Several
 * instances would need to pass events between them (for example PostgreSQL LISTEN/NOTIFY).
 */
@Component
public class NotificationStreams {

    private static final Logger log = LoggerFactory.getLogger(NotificationStreams.class);

    /** Events a client has not yet taken; past this it has stopped reading, and its stream is closed. */
    private static final int QUEUE_LIMIT = 100;
    /** How long a client waits before connecting again after the stream drops (the SSE retry field). */
    static final Duration RECONNECT = Duration.ofSeconds(5);
    /** Added to the stream's own end as the request's time limit, in case its thread is held up. */
    private static final Duration BACKSTOP = Duration.ofSeconds(30);

    /** Why the server ended a stream, sent as the {@code end} event. */
    enum Reason {
        /** The access token ran out: refresh it and connect again. */
        EXPIRED("expired"),
        /**
         * The sign-in ended: the password was changed or reset, or the account was suspended or
         * removed. Refresh the access token and connect again; if the refresh is refused, sign in again.
         */
        SIGNED_OUT("signed-out"),
        /** The account opened more streams (tabs) than allowed and this was the oldest: connect again only when the tab is used. */
        REPLACED("replaced"),
        /** The server is stopping: connect again in a moment. */
        SHUTDOWN("shutdown");

        private final String value;

        Reason(String value) {
            this.value = value;
        }
    }

    /** The data of the {@code end} event. */
    record End(String reason) {
    }

    private sealed interface Item {
    }

    private record Added(NotificationView notification) implements Item {
    }

    private record Recount() implements Item {
    }

    /** End the stream; a null reason means the client has gone and nothing more is sent. */
    private record Stop(Reason reason) implements Item {
    }

    private static final Recount RECOUNT = new Recount();

    private final Map<String, List<Stream>> byUser = new ConcurrentHashMap<>();
    private final ExecutorService threads =
            Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name("notification-stream-", 0).factory());
    private final NotificationRepository notifications;
    private final AccountStatusCache accounts;
    private final NotificationProperties properties;
    private final Clock clock;

    NotificationStreams(NotificationRepository notifications, AccountStatusCache accounts,
                        NotificationProperties properties, Clock clock) {
        this.notifications = notifications;
        this.accounts = accounts;
        this.properties = properties;
        this.clock = clock;
    }

    /**
     * Opens a stream for an account with the role and token version of the access token it was
     * opened with, until {@code until}, when that token runs out. Beyond the limit per account,
     * the oldest stream ends.
     */
    SseEmitter open(String userId, String role, int tokenVersion, Instant until) {
        Duration left = Duration.between(clock.instant(), until);
        SseEmitter emitter = new SseEmitter(Math.max(0, left.toMillis()) + BACKSTOP.toMillis());
        Stream stream = new Stream(userId, role, tokenVersion, emitter, until);
        emitter.onCompletion(stream::left);
        emitter.onError(error -> stream.left());
        emitter.onTimeout(() -> {
            stream.left();
            stream.complete();
        });
        List<Stream> replaced = new ArrayList<>();
        byUser.compute(userId, (key, streams) -> {
            List<Stream> next = new ArrayList<>(streams == null ? List.of() : streams);
            next.add(stream);
            while (next.size() > properties.maxStreamsPerUser()) {
                replaced.add(next.removeFirst());
            }
            return List.copyOf(next);
        });
        replaced.forEach(old -> old.stop(Reason.REPLACED));
        threads.execute(stream::run);
        return emitter;
    }

    /** A notification was saved: sends it and the new unread count once the transaction commits. */
    void added(String userId, NotificationView notification) {
        afterCommit(() -> each(userId, stream -> {
            stream.offer(new Added(notification));
            stream.offer(RECOUNT);
        }));
    }

    /** Notifications of the account were read, unread or removed: sends the new unread count. */
    void changed(String userId) {
        afterCommit(() -> each(userId, stream -> stream.offer(RECOUNT)));
    }

    /** Ends every stream of an account. */
    void end(String userId, Reason reason) {
        each(userId, stream -> stream.stop(reason));
    }

    /**
     * The account's password changed and its token version is now {@code tokenVersion}: once the
     * transaction commits, streams opened with an access token from before end with
     * {@code signed-out}. Call it before anything in the transaction sends a notification, so
     * those streams end without it.
     */
    public void signedOut(String userId, int tokenVersion) {
        afterCommit(() -> each(userId, stream -> {
            if (stream.tokenVersion != tokenVersion) {
                stream.stop(Reason.SIGNED_OUT);
            }
        }));
    }

    /** How many streams the account has open. */
    int openStreams(String userId) {
        return byUser.getOrDefault(userId, List.of()).size();
    }

    /** Ends every stream before the web server stops, so open streams do not hold up its graceful shutdown. */
    @EventListener(ContextClosedEvent.class)
    void shutdown() {
        byUser.values().forEach(streams -> streams.forEach(stream -> stream.stop(Reason.SHUTDOWN)));
        threads.shutdown();
    }

    private void each(String userId, Consumer<Stream> action) {
        byUser.getOrDefault(userId, List.of()).forEach(action);
    }

    private void remove(Stream stream) {
        byUser.computeIfPresent(stream.userId, (key, streams) -> {
            List<Stream> rest = streams.stream().filter(other -> other != stream).toList();
            return rest.isEmpty() ? null : rest;
        });
    }

    /** Runs {@code action} once the current transaction commits, or now outside a transaction. It must not throw. */
    private static void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private final class Stream {

        private final String userId;
        private final String role;
        private final int tokenVersion;
        private final SseEmitter emitter;
        private final Instant until;
        private final BlockingQueue<Item> queue = new LinkedBlockingQueue<>(QUEUE_LIMIT);
        /** Set once the stream is over, whoever ended it. */
        private volatile boolean gone;

        Stream(String userId, String role, int tokenVersion, SseEmitter emitter, Instant until) {
            this.userId = userId;
            this.role = role;
            this.tokenVersion = tokenVersion;
            this.emitter = emitter;
            this.until = until;
        }

        void offer(Item item) {
            if (!gone && !queue.offer(item)) {
                // The client stopped reading. It catches up by reading the list when it connects again.
                gone = true;
                complete();
            }
        }

        void stop(Reason reason) {
            offer(new Stop(reason));
        }

        /** The client went away or the request ended: wake the thread so it finishes. */
        void left() {
            gone = true;
            queue.offer(new Stop(null));
        }

        void run() {
            try {
                emitter.send(SseEmitter.event().reconnectTime(RECONNECT.toMillis()).comment("connected"));
                sendUnreadCount();
                while (!gone) {
                    Duration left = Duration.between(clock.instant(), until);
                    if (!left.isPositive()) {
                        finish(Reason.EXPIRED);
                        return;
                    }
                    long wait = Math.max(1, Math.min(left.toMillis(), properties.heartbeat().toMillis()));
                    Item item = queue.poll(wait, TimeUnit.MILLISECONDS);
                    if (gone) {
                        return;
                    }
                    switch (item) {
                        case null -> {
                            if (!stillAllowed()) {
                                finish(Reason.SIGNED_OUT);
                                return;
                            }
                            emitter.send(SseEmitter.event().comment("keep-alive"));
                        }
                        case Added added -> emitter.send(SseEmitter.event().name("notification").data(added.notification()));
                        case Recount recount -> sendUnreadCount();
                        case Stop stop -> {
                            if (stop.reason() != null) {
                                finish(stop.reason());
                            }
                            return;
                        }
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                complete();
            } catch (IOException | RuntimeException e) {
                // The client went away while an event was being sent, or the stream was already closed.
                log.debug("Notification stream of {} closed: {}", userId, e.toString());
                complete();
            } finally {
                gone = true;
                remove(this);
            }
        }

        private void sendUnreadCount() throws IOException {
            int unread;
            try {
                unread = notifications.unreadCount(userId);
            } catch (DataAccessException e) {
                // The database is briefly unreachable; the next change sends the count again.
                log.debug("Unread count for {} not sent: {}", userId, e.toString());
                return;
            }
            emitter.send(SseEmitter.event().name("unread").data(new UnreadCount(unread)));
        }

        private boolean stillAllowed() {
            return accounts.standing(userId).filter(s -> s.active() && s.issuedFor(role, tokenVersion)).isPresent();
        }

        private void finish(Reason reason) throws IOException {
            gone = true;
            emitter.send(SseEmitter.event().name("end").data(new End(reason.value)));
            emitter.complete();
        }

        void complete() {
            try {
                emitter.complete();
            } catch (RuntimeException e) {
                log.debug("Notification stream of {} was already closed: {}", userId, e.toString());
            }
        }
    }
}
