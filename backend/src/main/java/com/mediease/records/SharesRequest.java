package com.mediease.records;

import com.mediease.common.text.TextInputs;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** The doctors who may open a record. An empty list stops sharing it. */
public record SharesRequest(
        @NotNull(message = "List the doctors to share with.")
        @Size(max = 50, message = "Share with at most 50 doctors.")
        List<String> doctorIds) {

    public SharesRequest {
        doctorIds = doctorIds == null ? null : TextInputs.labels(doctorIds);
    }
}
