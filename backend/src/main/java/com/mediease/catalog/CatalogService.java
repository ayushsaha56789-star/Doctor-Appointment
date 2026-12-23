package com.mediease.catalog;

import com.mediease.availability.AvailabilityService;
import com.mediease.availability.AvailabilityService.Board;
import com.mediease.catalog.CatalogRepository.DoctorRow;
import com.mediease.catalog.CatalogRepository.HospitalFilter;
import com.mediease.catalog.CatalogViews.DoctorCard;
import com.mediease.catalog.CatalogViews.DoctorFacets;
import com.mediease.catalog.CatalogViews.DoctorPage;
import com.mediease.catalog.CatalogViews.DoctorProfile;
import com.mediease.catalog.CatalogViews.Hospital;
import com.mediease.catalog.CatalogViews.NextSlot;
import com.mediease.catalog.CatalogViews.Specialization;
import com.mediease.common.error.ApiException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;

/** Specializations, hospitals and doctor search, with next free slots from {@link AvailabilityService}. */
@Service
class CatalogService {

    /** How many doctors the home page shows. */
    static final int FEATURED = 8;

    private final CatalogRepository repository;
    private final AvailabilityService availability;

    CatalogService(CatalogRepository repository, AvailabilityService availability) {
        this.repository = repository;
        this.availability = availability;
    }

    List<Specialization> specializations() {
        return repository.specializations();
    }

    Specialization specialization(String id) {
        return repository.specialization(id)
                .orElseThrow(() -> ApiException.notFound("Specialization not found.", "विशेषज्ञता नहीं मिली।"));
    }

    List<Hospital> hospitals(HospitalFilter filter) {
        return repository.hospitals(filter);
    }

    Hospital hospital(String id) {
        return repository.hospital(id).orElseThrow(CatalogService::hospitalNotFound);
    }

    DoctorPage search(DoctorSearch search) {
        List<DoctorRow> rows = repository.search(search);
        Board board = availability.board(rows.stream().map(DoctorRow::calendar).toList());
        switch (search.availability()) {
            case "today" -> rows = rows.stream().filter(d -> board.hasFreeSlot(d.id(), 0, 1)).toList();
            case "tomorrow" -> rows = rows.stream().filter(d -> board.hasFreeSlot(d.id(), 1, 1)).toList();
            case "week" -> rows = rows.stream().filter(d -> board.hasFreeSlot(d.id(), 0, 7)).toList();
            default -> {
            }
        }
        if (search.sort().equals("availability")) {
            // Stable, so doctors with the same next slot keep the order from the database.
            rows = rows.stream().sorted(Comparator.comparing((DoctorRow d) -> board.nextSlotStart(d.id()))).toList();
        }
        int from = (int) Math.min((long) search.page() * search.size(), rows.size());
        int to = Math.min(from + search.size(), rows.size());
        List<DoctorCard> items = rows.subList(from, to).stream().map(d -> card(d, board)).toList();
        return new DoctorPage(items, search.page(), search.size(), rows.size());
    }

    List<DoctorCard> featured() {
        List<DoctorRow> rows = repository.featured(FEATURED);
        Board board = availability.board(rows.stream().map(DoctorRow::calendar).toList());
        return rows.stream().map(d -> card(d, board)).toList();
    }

    DoctorProfile doctor(String id) {
        DoctorRow d = repository.doctor(id).orElseThrow(CatalogService::doctorNotFound);
        Board board = availability.board(List.of(d.calendar()));
        Hospital hospital = repository.hospital(d.hospitalId()).orElseThrow(CatalogService::hospitalNotFound);
        return new DoctorProfile(d.id(), d.name(), d.gender(), d.specializationId(), d.specialist(), d.subSpecialty(),
                d.qualifications(), d.registrationNo(), d.experienceYears(), d.languages(), d.hospitalId(), d.fee(),
                d.videoFee(), d.modes(), d.rating(), d.reviewCount(), d.patientsServed(), d.bio(), d.expertise(),
                d.services(), d.education(), d.experience(), d.awards(), d.calendar().schedule(),
                d.calendar().slotMinutes(), d.instantBooking(), d.acceptingNewPatients(), d.joinedAt(), d.portrait(),
                d.featured(), hospital, nextSlot(d, board));
    }

    DoctorFacets facets() {
        return new DoctorFacets(repository.cities(), repository.languages(), repository.maxFee());
    }

    /** The words of a search: lower-cased, without repeats, at most {@value DoctorSearch#MAX_WORDS}. */
    static List<String> words(String q) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        return Arrays.stream(q.trim().toLowerCase(Locale.ROOT).split("\\s+"))
                .distinct()
                .limit(DoctorSearch.MAX_WORDS)
                .toList();
    }

    private static DoctorCard card(DoctorRow d, Board board) {
        return new DoctorCard(d.id(), d.name(), d.gender(), d.specializationId(), d.specialist(), d.subSpecialty(),
                d.qualifications(), d.experienceYears(), d.languages(), d.hospitalId(), d.hospitalName(), d.city(),
                d.area(), d.fee(), d.videoFee(), d.modes(), d.rating(), d.reviewCount(), d.patientsServed(),
                d.instantBooking(), d.acceptingNewPatients(), d.portrait(), d.featured(), nextSlot(d, board));
    }

    private static NextSlot nextSlot(DoctorRow d, Board board) {
        return board.nextSlot(d.id()).map(s -> new NextSlot(s.date(), s.time())).orElse(null);
    }

    private static ApiException doctorNotFound() {
        return ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिले।");
    }

    private static ApiException hospitalNotFound() {
        return ApiException.notFound("Hospital not found.", "अस्पताल नहीं मिला।");
    }
}
