package com.mediease.patient;

import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Read-only access to any patient's profile and family, for the admin pages. */
@Component
public class PatientDirectory {

    private final PatientRepository repo;

    PatientDirectory(PatientRepository repo) {
        this.repo = repo;
    }

    @Transactional(readOnly = true)
    public Optional<ProfileView> profile(String patientId) {
        return repo.findProfile(patientId);
    }

    /** Family members the patient has not removed, oldest first. */
    @Transactional(readOnly = true)
    public List<FamilyMemberView> family(String patientId) {
        return repo.activeMembers(patientId);
    }
}
