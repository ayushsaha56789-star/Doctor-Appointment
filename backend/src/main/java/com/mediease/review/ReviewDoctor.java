package com.mediease.review;

import com.mediease.common.api.L10n;
import java.util.Map;

/** The doctor a review is about, as the patient's reviews page shows them. */
public record ReviewDoctor(String id, String name, String gender, Map<String, Object> portrait, L10n specialist) {
}
