package com.mediease.admin;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Actor;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.time.ClinicTime;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

/**
 * CSV exports in the app's format: RFC 4180 quoting, CRLF line ends and a UTF-8 byte-order mark so
 * spreadsheets read Hindi text. A cell that starts with {@code = + - @}, a tab or a carriage
 * return gets a leading apostrophe, so a spreadsheet shows it as text and never runs it as a
 * formula. Each export is recorded in the activity log.
 */
@Component
class Csv {

    /** The most rows one export holds. */
    static final int MAX_ROWS = 10_000;

    private static final MediaType TEXT_CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

    private final ActivityLog activity;
    private final Clock clock;

    Csv(ActivityLog activity, Clock clock) {
        this.activity = activity;
        this.clock = clock;
    }

    /**
     * The file {@code mediease-<name>-<today>.csv}, logged as {@code report.exported}.
     *
     * @param what what the activity log names as exported
     */
    ResponseEntity<byte[]> export(Actor actor, String name, String what, List<String> header, List<List<?>> rows) {
        StringBuilder out = new StringBuilder("\uFEFF");
        line(out, header);
        for (List<?> row : rows) {
            line(out, row);
        }
        activity.record(actor, "report.exported", what, "CSV · " + rows.size() + " rows", Level.INFO);
        String file = "mediease-" + name + "-" + ClinicTime.today(clock, ClinicTime.INDIA) + ".csv";
        return ResponseEntity.ok()
                .contentType(TEXT_CSV)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(file).build().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(out.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void line(StringBuilder out, List<?> cells) {
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                out.append(',');
            }
            out.append(cell(cells.get(i)));
        }
        out.append("\r\n");
    }

    static String cell(Object value) {
        if (value == null) {
            return "";
        }
        String text = value.toString();
        if (value instanceof CharSequence && !text.isEmpty() && "=+-@\t\r".indexOf(text.charAt(0)) >= 0) {
            text = "'" + text;
        }
        if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            return "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }
}
