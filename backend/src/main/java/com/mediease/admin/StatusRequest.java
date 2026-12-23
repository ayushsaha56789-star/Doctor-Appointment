package com.mediease.admin;

import jakarta.validation.constraints.NotBlank;

/** A new status; which values are allowed depends on what is changed. */
public record StatusRequest(@NotBlank(message = "Choose a status.") String status) {

    public StatusRequest {
        status = status == null ? null : status.trim();
    }
}
