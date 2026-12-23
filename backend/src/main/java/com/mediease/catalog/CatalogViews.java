package com.mediease.catalog;

import com.mediease.availability.TimeRange;
import com.mediease.common.api.L10n;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * What the catalogue endpoints return. Field names match the prototype's models
 * ({@code src/app/models}); internal fields (the doctor's login, approval status and leave dates)
 * are left out.
 */
final class CatalogViews {

    private CatalogViews() {
    }

    record Specialization(String id, L10n name, L10n specialist, L10n description, String icon, String tone,
                          List<L10n> commonConcerns, int doctorCount) {
    }

    record Hospital(String id, String name, String kind, String address, String area, String city, String state,
                    String pincode, double lat, double lng, String phone, boolean emergency, boolean open24x7,
                    String timings, Integer beds, double rating, int reviewCount, List<String> specializations,
                    List<String> facilities, Integer established, L10n description, String timeZone,
                    int doctorCount) {
    }

    /** Inputs for the illustrated portrait the app draws (no photos). */
    record Portrait(int skin, String hair, String hairColor, String facialHair, boolean glasses, Boolean bindi,
                    String bg) {
    }

    record Education(String degree, String institute, int year) {
    }

    /** {@code to} is absent for the current role. */
    record ExperienceItem(String role, String place, int from, Integer to) {
    }

    /** The first free slot in the booking window. */
    record NextSlot(LocalDate date, String time) {
    }

    /** A doctor in search results. {@code nextSlot} is absent when nothing is free in the window. */
    record DoctorCard(String id, String name, String gender, String specializationId, L10n specialist,
                      String subSpecialty, List<String> qualifications, int experienceYears, List<String> languages,
                      String hospitalId, String hospitalName, String city, String area, int fee, Integer videoFee,
                      List<String> modes, double rating, int reviewCount, int patientsServed, boolean instantBooking,
                      boolean acceptingNewPatients, Portrait portrait, boolean featured, NextSlot nextSlot) {
    }

    /** A doctor's public profile. */
    record DoctorProfile(String id, String name, String gender, String specializationId, L10n specialist,
                         String subSpecialty, List<String> qualifications, String registrationNo, int experienceYears,
                         List<String> languages, String hospitalId, int fee, Integer videoFee, List<String> modes,
                         double rating, int reviewCount, int patientsServed, L10n bio, List<String> expertise,
                         List<String> services, List<Education> education, List<ExperienceItem> experience,
                         List<String> awards, Map<String, List<TimeRange>> schedule, int slotMinutes,
                         boolean instantBooking, boolean acceptingNewPatients, LocalDate joinedAt, Portrait portrait,
                         boolean featured, Hospital hospital, NextSlot nextSlot) {
    }

    /** One page of search results; {@code page} counts from 0. */
    record DoctorPage(List<DoctorCard> items, int page, int size, int total) {
    }

    /** Values for the search filters. */
    record DoctorFacets(List<String> cities, List<String> languages, int maxFee) {
    }
}
