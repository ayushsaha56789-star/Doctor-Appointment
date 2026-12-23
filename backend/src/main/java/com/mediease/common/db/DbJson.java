package com.mediease.common.db;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JavaType;
import tools.jackson.databind.json.JsonMapper;

/**
 * Moves jsonb and text[] columns in and out of plain JDBC.
 * <p>
 * Lists are sent to PostgreSQL as one JSON parameter and turned into an array in SQL
 * ({@link #textArray}), so no JDBC array handling is involved and the order is kept.
 */
@Component
public class DbJson {

    private final JsonMapper mapper;

    public DbJson(JsonMapper mapper) {
        this.mapper = mapper;
    }

    /**
     * SQL for a {@code text[]} built from a JSON array parameter, in the array's order. Use it in
     * place of {@code :param} and bind the parameter with {@link #write}.
     */
    public static String textArray(String param) {
        return "array(select e from jsonb_array_elements_text(cast(:" + param + " as jsonb)) with ordinality as t(e, n) order by n)";
    }

    /** SQL for a {@code jsonb} parameter bound with {@link #write}. */
    public static String jsonb(String param) {
        return "cast(:" + param + " as jsonb)";
    }

    /** The value as JSON text, or null for null. */
    public String write(Object value) {
        return value == null ? null : mapper.writeValueAsString(value);
    }

    public <T> T read(String json, Class<T> type) {
        return json == null ? null : mapper.readValue(json, type);
    }

    public <T> List<T> readList(String json, Class<T> elementType) {
        if (json == null) {
            return null;
        }
        JavaType type = mapper.getTypeFactory().constructCollectionType(List.class, elementType);
        return mapper.readValue(json, type);
    }

    /** A {@code text[]} column as a list; empty when the column is null. */
    public static List<String> strings(ResultSet rs, String column) throws SQLException {
        Array array = rs.getArray(column);
        if (array == null) {
            return List.of();
        }
        try {
            Object[] values = (Object[]) array.getArray();
            List<String> out = new ArrayList<>(values.length);
            for (Object value : values) {
                out.add(String.valueOf(value));
            }
            return List.copyOf(out);
        } finally {
            array.free();
        }
    }
}
