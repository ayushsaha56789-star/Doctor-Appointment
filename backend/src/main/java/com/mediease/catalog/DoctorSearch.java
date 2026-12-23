package com.mediease.catalog;

import java.util.List;

/**
 * Doctor search filters, the same as the prototype's {@code DoctorFilters}. Every filter is
 * optional and they combine. {@code q} must match every word somewhere in the doctor's name,
 * speciality, hospital, city, area, expertise, services or the speciality's common concerns.
 */
record DoctorSearch(List<String> words, String specializationId, String city, String hospitalId, String mode,
                    Integer minExperience, Integer maxFee, Double minRating, String gender, String language,
                    String availability, String sort, int page, int size) {

    static final List<String> MODES = List.of("in-person", "video");
    static final List<String> GENDERS = List.of("male", "female", "other");
    /** {@code week} is today and the next six days. */
    static final List<String> AVAILABILITY = List.of("any", "today", "tomorrow", "week");
    static final List<String> SORTS = List.of("relevance", "rating", "experience", "fee-asc", "fee-desc", "availability");
    /** At most this many words of {@code q} are used. */
    static final int MAX_WORDS = 8;
}
