package com.mediease.catalog;

import com.mediease.catalog.CatalogRepository.HospitalFilter;
import com.mediease.catalog.CatalogViews.DoctorCard;
import com.mediease.catalog.CatalogViews.DoctorFacets;
import com.mediease.catalog.CatalogViews.DoctorPage;
import com.mediease.catalog.CatalogViews.DoctorProfile;
import com.mediease.catalog.CatalogViews.Hospital;
import com.mediease.catalog.CatalogViews.Specialization;
import com.mediease.common.error.ApiException;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The public catalogue: specializations, hospitals and doctors. Anyone may call these, signed in or
 * not. Specializations and hospitals change rarely and may be cached for five minutes; doctor
 * results include the next free slot, so they are not cached.
 */
@RestController
class CatalogController {

    private static final CacheControl FIVE_MINUTES = CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic();
    private static final List<String> HOSPITAL_KINDS =
            List.of("multi-specialty", "clinic", "diagnostic", "maternity", "eye-care", "dental");

    private final CatalogService catalog;

    CatalogController(CatalogService catalog) {
        this.catalog = catalog;
    }

    /** Active specializations in display order, each with its number of active doctors. */
    @GetMapping("/api/specializations")
    ResponseEntity<List<Specialization>> specializations() {
        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(catalog.specializations());
    }

    @GetMapping("/api/specializations/{id}")
    ResponseEntity<Specialization> specialization(@PathVariable String id) {
        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(catalog.specialization(id));
    }

    /**
     * Hospitals and clinics. {@code q} matches every word in the name or address; the other filters
     * match exactly (the city ignoring case).
     */
    @GetMapping("/api/hospitals")
    ResponseEntity<List<Hospital>> hospitals(@RequestParam(required = false) String city,
                                             @RequestParam(required = false) String kind,
                                             @RequestParam(required = false) String specializationId,
                                             @RequestParam(required = false) Boolean emergency,
                                             @RequestParam(required = false) Boolean open24x7,
                                             @RequestParam(required = false) @Size(max = 100) String q) {
        Map<String, String> errors = new LinkedHashMap<>();
        String checkedKind = oneOf(errors, "kind", kind, HOSPITAL_KINDS);
        throwIfAny(errors);
        HospitalFilter filter = new HospitalFilter(blankToNull(city), checkedKind, blankToNull(specializationId),
                emergency, open24x7, CatalogService.words(q));
        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(catalog.hospitals(filter));
    }

    @GetMapping("/api/hospitals/{id}")
    ResponseEntity<Hospital> hospital(@PathVariable String id) {
        return ResponseEntity.ok().cacheControl(FIVE_MINUTES).body(catalog.hospital(id));
    }

    /**
     * Doctor search with the app's filters and sorting. {@code availability} keeps doctors with a
     * free slot today, tomorrow or in the next seven days; {@code sort=availability} puts the
     * soonest free first and doctors with none last. Pages count from 0.
     */
    @GetMapping("/api/doctors")
    DoctorPage doctors(@RequestParam(required = false) @Size(max = 100) String q,
                       @RequestParam(required = false) String specializationId,
                       @RequestParam(required = false) String city,
                       @RequestParam(required = false) String hospitalId,
                       @RequestParam(required = false) String mode,
                       @RequestParam(required = false) @Min(0) @Max(80) Integer minExperience,
                       @RequestParam(required = false) @Min(0) Integer maxFee,
                       @RequestParam(required = false) @DecimalMin("0") @DecimalMax("5") Double minRating,
                       @RequestParam(required = false) String gender,
                       @RequestParam(required = false) String language,
                       @RequestParam(defaultValue = "any") String availability,
                       @RequestParam(defaultValue = "relevance") String sort,
                       @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                       @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        Map<String, String> errors = new LinkedHashMap<>();
        String checkedMode = oneOf(errors, "mode", mode, DoctorSearch.MODES);
        String checkedGender = oneOf(errors, "gender", gender, DoctorSearch.GENDERS);
        String checkedAvailability = oneOf(errors, "availability", availability, DoctorSearch.AVAILABILITY);
        String checkedSort = oneOf(errors, "sort", sort, DoctorSearch.SORTS);
        throwIfAny(errors);
        return catalog.search(new DoctorSearch(CatalogService.words(q), blankToNull(specializationId),
                blankToNull(city), blankToNull(hospitalId), checkedMode, minExperience, maxFee, minRating,
                checkedGender, blankToNull(language), checkedAvailability == null ? "any" : checkedAvailability,
                checkedSort == null ? "relevance" : checkedSort, page, size));
    }

    /** Up to eight doctors for the home page: featured first, then the best rated. */
    @GetMapping("/api/doctors/featured")
    List<DoctorCard> featured() {
        return catalog.featured();
    }

    /** The cities, languages and highest fee to offer in the search filters. */
    @GetMapping("/api/doctors/facets")
    DoctorFacets facets() {
        return catalog.facets();
    }

    /** A doctor's public profile; doctors awaiting approval or inactive are not found. */
    @GetMapping("/api/doctors/{id}")
    DoctorProfile doctor(@PathVariable String id) {
        return catalog.doctor(id);
    }

    /** {@code value} if it is one of {@code allowed} (or absent); otherwise records an error. */
    private static String oneOf(Map<String, String> errors, String field, String value, List<String> allowed) {
        String v = blankToNull(value);
        if (v == null || allowed.contains(v)) {
            return v;
        }
        errors.put(field, "Use one of: " + String.join(", ", allowed) + ".");
        return null;
    }

    private static void throwIfAny(Map<String, String> errors) {
        if (!errors.isEmpty()) {
            throw ApiException.invalidFields(errors);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
