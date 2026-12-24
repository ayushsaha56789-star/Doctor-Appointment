# Backend integration guide

MediEase is a frontend-only prototype. Every "API" is a TypeScript service that reads and writes a mock database in the browser's localStorage. This guide is for the engineers who will replace that mock layer with a real backend. Paths are relative to the repository root.

## 1. How data flows today

```
component (src/app/features/**)
  -> domain service (src/app/services/*.service.ts)
    -> DbService (src/app/services/db.service.ts): one signal holding every collection
      -> StorageService (src/app/core/storage.service.ts): JSON over localStorage
        -> localStorage key "mediease:db" = { v: 1, seededAt, data: DbCollections }
```

- **DbService** keeps all 17 collections (`src/app/models/db.ts`) in a single signal. It exposes `select(name)` (a `Signal`), `snapshot`, `find`, `update`, `insert` (prepends), `patch`, `remove`, `log(entry)` (activity log), `reset()`, `flush()`, plus the `ready` and `seededAt` signals. Every change is saved in a microtask (`queueSave`). `flush()` saves at once and returns false if the browser refused the write; `RecordService.add` uses it to report full storage. A `storage` event listener keeps open tabs in sync.
- **`latency(min, max)`** in `db.service.ts` simulates the network delay. Its comment states the intent: swapping to HttpClient later keeps the same Promise-based signatures.
- **Errors** are `ApiError(code, text)`, where `text` is `{ en, hi }`. Components catch them with `isApiError`. Codes in use: `invalid-credentials`, `suspended`, `email-taken`, `no-account`, `signed-out`, `wrong-password`, `doctor-unavailable`, `mode-unavailable`, `too-far`, `slot-taken`, `payment-failed`, `reschedule-blocked`, `not-active`, `not-found`, `too-large`, `bad-type`, `storage-full`, `already-reviewed`, `self`.
- **Seed data** comes from `createSeed()` in `src/app/mock-data/index.ts`. All dates are relative to "now", so the demo never goes stale.
- **HttpClient is not provided.** `src/app/app.config.ts` registers only the router, the title strategy and an app initializer.

### What the services return

| Kind | Shape | Examples |
| --- | --- | --- |
| Reads | Angular `Signal` / `computed` | `DoctorService.doctors`, `AppointmentService.myUpcoming`, `NotificationService.unreadCount` |
| Lookups | plain values, synchronous, read from the signals | `byId`, `slots`, `search`, `price`, `refundFor`, `canJoin` |
| Writes | `async` methods returning `Promise<T>` | `AppointmentService.book`, `RecordService.add` |
| Sync writes | `void` | `NotificationService.markRead/markAllRead/remove/clearAll/push*`, `ReminderService.logDose/undoDose`, `ReviewService.markHelpful`, `AuthService.updateAccount/markOnboarded/logout`, `UserService.clearActivity` |

The code uses no Observables.

### Where to swap in HTTP

Keep the services' public signatures and change only their internals.

1. **Writes.** Replace `await latency(); this.db.patch(...)` with `await firstValueFrom(this.http.post(...))`, then put the server's response into the local signal state, or refetch it. Callers already `await` these methods and catch `ApiError`. Map HTTP error bodies to `ApiError(code, { en, hi })` with the same codes so the UI keeps working.
2. **Reads.** Components read signals synchronously, so each collection needs a client-side cache that is filled from the API, for example per collection on sign-in or on route entry (`resource`/`httpResource` or a small store), with the existing `computed` signals on top. Synchronous lookups such as `byId` only see cached data. Deep-linked detail pages (for example `/patient/appointments/:id`) need a fetch-by-id when the cache misses.
3. **Client-side computation that must become a server query:**
   - `DoctorService.search`, `slots`, `availability`, `nextSlots`. Slots are computed from every patient's appointments, and the client must never receive other patients' appointments.
   - `AppointmentService.price`
   - `UserService.stats`
   - `ReviewService.distribution`
4. **Sync writes.** Either make them return a Promise (callers must then be updated), or keep them `void`: update the cache optimistically, send the request, and roll back on error.
5. **Side effects.** One client method often writes several collections. For example, `book()` writes appointments, payments, records, reminders, notifications and activity. On the server this must happen in one transaction, and the client then refetches what changed.
6. **Loading state.** `DbService.ready` turns true after a fixed 500 ms timer so that skeletons show. It is used in about 13 places; replace it with real loading state.
7. **Direct DbService use in components.** Route these through services first:
   - `src/app/features/admin/admin-utils.ts` (`db.log`)
   - `src/app/features/admin/dashboard-page.ts` (`select('users')`)
   - `src/app/features/patient/reminders-page.ts` (`select('medicines')`)
   - `src/app/features/settings/settings-page.ts` (`db.reset`)
8. **IDs.** The client creates ids with `uid(prefix)` (`src/app/shared/utils/ids.ts`), appointment codes (`ME-XXXXX`) and transaction refs (`SIM-XXXXXXXX`). The server must assign all of them.
9. **Dates and times.** `ISODate` (`YYYY-MM-DD`) and `TimeHM` (`HH:mm`) are the browser's local time with no zone. Store a timezone per doctor or hospital (the seed uses Indian cities, so Asia/Kolkata) and compute slots, cut-offs and refunds on the server in that zone.
10. **Bilingual text.** Notification titles and bodies and `ApiError` messages are `{ en, hi }` objects (`L10n`). The server can return both languages, or return a code with parameters for the client to translate.
11. **Multi-tab sync.** The `storage` event sync goes away. Refetch on focus, or push updates over SSE or WebSocket.

Other browser storage that can stay client-side (all keys carry the `mediease:` prefix):

| Key | Contents |
| --- | --- |
| `settings` | display preferences |
| `assistant.history.<userId or guest>`, `assistant.opened`, `assistant.nudged` | MediAssist state |
| `me.tour.main.done` | onboarding tour completed |
| `shell:collapsed` | sidebar state |
| `booking-draft` (sessionStorage) | reason, symptoms, notes and UPI id; card details are never stored |

The `session` (localStorage) and `tab-session` (sessionStorage) keys must be replaced by real auth (see section 5).

## 2. Endpoint map

The paths below are suggestions; only the method names are real. "Owner" means the record must belong to the caller. Purely local helpers (`start`, `minutesUntil`, `isUpcoming`, `canReschedule`, `rescheduleBlock`, `canCancel`, `canJoin`, `canReview`, `bookingWindow`, `feeFor`, `grid`, `isFree`) can stay in the client as UI hints, but the server must re-check every rule they encode.

### AuthService (`src/app/services/auth.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `session`, `user`, `patient`, `doctor` signals | `GET /api/me` | none | `{ user, patient? , doctor? }` | signed in |
| `login(email, password, remember)` | `POST /api/auth/login` | `{ email, password, remember }` | `User` (no password) and a session | public |
| `register(input)` | `POST /api/auth/register` | `RegisterInput` | `User` (creates User and Patient) | public |
| `demoLogin(role)` | remove, or put behind a demo flag | `{ role }` | `User` | public (demo only) |
| `requestPasswordReset(email)` | `POST /api/auth/password/forgot` | `{ email }` | `202`, always | public |
| `resetPassword(email, password)` | `POST /api/auth/password/reset` | `{ token, password }` | `204` | holder of the token |
| `changePassword(current, next)` | `POST /api/auth/password/change` | `{ current, next }` | `204` | signed in |
| `updateAccount(changes)`, `markOnboarded(done)` | `PATCH /api/me` | `{ name?, email?, phone?, onboarded? }` | `User` | signed in |
| `logout()` | `POST /api/auth/logout` | none | `204` | signed in |

`userIdFor(ref)` maps a patient or doctor id to a login id for notifications. It becomes server-internal.

### PatientService (`src/app/services/patient.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `me`, `family`, `people` | `GET /api/patients/me`, `GET /api/patients/me/family` | none | `Patient`, `FamilyMember[]` | patient |
| `all`, `byId`, `member`, `familyOf`, `nameOf` | `GET /api/patients`, `GET /api/patients/{id}` | none | `Patient[]`, `Patient` | admin; doctor only for their own patients |
| `updateProfile(changes)` | `PATCH /api/patients/me` | `Partial<Patient>` without id, userId, createdAt, status | `Patient` | patient |
| `addMember(input)` | `POST /api/patients/me/family` | `MemberInput` | `FamilyMember` | patient |
| `updateMember(id, changes)` | `PATCH /api/patients/me/family/{id}` | `Partial<MemberInput>` | `FamilyMember` | patient, owner |
| `removeMember(id)` | `DELETE /api/patients/me/family/{id}` | none | `204` | patient, owner |
| `setStatus(id, status)` | `PATCH /api/admin/patients/{id}/status` | `{ status }` | `204` | admin |

### DoctorService (`src/app/services/doctor.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `doctors`, `featured`, `byId`, `bySpecialization` (filled by `loadCatalogue()` at start-up) | every page of `GET /api/doctors?size=50` | none | `{ items: DoctorCard[], page, size, total }` (active only) | public |
| `loadProfile(id)`, then `byId` | `GET /api/doctors/{id}` | none | the profile with its hospital and `nextSlots`; `404` unless active | public |
| `searchPage(filters, page, size)` (the search page); `search(filters)` without the server only | `GET /api/doctors?q&specializationId&city&hospitalId&mode&minExperience&maxFee&minRating&gender&language&availability&sort&page&size` | none | `{ items, page, size, total }`; `maxFee` is the fee for the chosen consultation type, or the lowest fee offered | public |
| `cities`, `languages`, `maxFee`, `countFor` | computed from the loaded catalogue (`GET /api/doctors/facets` is also there) | none | `{ cities, languages, maxFee, counts }` | public |
| `loadSlots(doctorId, date)`, then `slots(doctorId, date)` | `GET /api/doctors/{id}/slots?date` (moving a booking: `GET /api/patient/appointments/{id}/slots`) | none | `Slot[]`, with `reason: booked or past` | public |
| `loadAvailability(doctorId, from, days)`, then `availability`, `freeCount` | `GET /api/doctors/{id}/availability?from&days` (at most 30 days a call) | none | `DayAvailability[]` | public |
| `nextSlots`, `nextSlot` | the `nextSlots` (3) on each card and profile | none | | public |
| `saveOwnProfile(changes)` | `PUT /api/doctor/profile` (`GET` for the signed-in doctor, at any approval status) | `{ bio: { en, hi }, fee, videoFee, modes, languages, expertise, services, awards }` | the profile with `status` | the doctor themself |
| `all` (includes pending and inactive) | `GET /api/admin/doctors` | none | `Doctor[]` | admin |
| `update(id, changes)` | hours and booking settings: `PUT /api/doctor/schedule`; admin edits: `/api/admin/doctors/{id}` | whitelisted `Partial<Doctor>` | `Doctor` | the doctor themself or admin |
| `create(input, email, password)` | `POST /api/admin/doctors` | `{ doctor, email }`; send an invite instead of a password | `Doctor` | admin |
| `setStatus(id, status)` | `PATCH /api/admin/doctors/{id}/status` | `{ status }` | `204` | admin |
| `specializations`, `allSpecializations`, `specialization(id)` | `GET /api/specializations` (`?all=true` for admins) | none | `Specialization[]` | public |
| `saveSpecialization(spec)` | `PUT /api/admin/specializations/{id}` | `Specialization` | `204` | admin |
| `hospitals`, `hospital(id)` | `GET /api/hospitals`, `GET /api/hospitals/{id}` | none | `Hospital[]`, `Hospital` | public |

### AppointmentService (`src/app/services/appointment.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `mine`, `myUpcoming`, `myPast` (filled by `loadMine()` on sign-in) | every page of `GET /api/patient/appointments?scope=all&size=50` | none | `{ items, page, size, total }`, each with `doctorName`, `hospitalName`, `startsAt` and `endsAt` | patient |
| `doctorMine`, `doctorToday`, `doctorRequests` (filled by `loadMine()` on sign-in) | every page of `GET /api/doctor/appointments?scope=all&size=50` | none | `{ items, page, size, total }` | doctor |
| `all`, `forPatient`, `forDoctor` | `GET /api/appointments?patientId&doctorId` | none | `Appointment[]` | admin; doctor for own patients |
| `loadOne(id)`, then `byId(id)` (a detail page opened from a link) | `GET /api/{patient\|doctor}/appointments/{id}` | none | the appointment; `404` drops it from the cache | the patient or the doctor |
| `price(doctorId, mode, coupon)` (shown while booking) | none: computed from the catalogue's fees, with the same coupons | | `PriceBreakdown` | |
| `quote(doctorId, mode, coupon)` (applying a coupon) | `GET /api/doctors/{id}/price?mode&coupon` | none | `{ fee, platformFee, discount, total, coupon }`; an unknown code is a `400` on `coupon` | public |
| `book(draft)` | `POST /api/patient/appointments` with an `Idempotency-Key`; a retry of the same draft after a lost answer sends the same key | `BookingDraft`; the server re-checks the slot, the coupon (`FIRST_BOOKING_ONLY` on `coupon`) and the reminder time | `201` and the appointment; `409 slot-taken`, `402 payment-failed` | patient |
| `reschedule(id, date, time, by)` | `POST /api/{patient\|doctor}/appointments/{id}/reschedule` | `{ date, time }` | the appointment; `409 reschedule-blocked` | the patient or the doctor; admin later |
| `cancel(id, reason, by)` | `POST /api/{patient\|doctor}/appointments/{id}/cancel` | `{ reason }`, at most 300 characters | `{ refund, appointment }` | the patient or the doctor; admin later |
| `accept(id)` | `POST /api/doctor/appointments/{id}/accept` | none | the appointment | the appointment's doctor |
| `reject(id, reason)` | `POST /api/doctor/appointments/{id}/reject` | `{ reason }` | the appointment | the appointment's doctor |
| `complete(id)` | `POST /api/doctor/appointments/{id}/complete` | none | the appointment; `409 not-active` before the visit | the appointment's doctor |
| `markNoShow(id)` | `POST /api/doctor/appointments/{id}/no-show` | none | the appointment; `409 not-active` before the visit | the appointment's doctor |
| `adminSetStatus(id, status)` | `PATCH /api/admin/appointments/{id}/status` | `{ status }` | `204` | admin |
| `notes`, `note(id)` | `GET /api/appointments/{id}/note` | none | `ConsultationNote` | the appointment's doctor; patient without `privateNote` |
| `saveNote(appointmentId, input)` | `PUT /api/appointments/{id}/note` | `NoteInput` | `ConsultationNote` | the appointment's doctor |
| `prescriptions`, `prescription(id)` | `GET /api/prescriptions/{id}` | none | `Prescription` | the patient or the doctor |
| `savePrescription(appointmentId, input)` | `PUT /api/appointments/{id}/prescription` | `PrescriptionInput` | `Prescription` | the appointment's doctor |
| `scheduleFollowUp(appointmentId, date, wait)` | `POST /api/appointments/{id}/follow-up` | `{ date }` | `204` | the appointment's doctor |
| `payments`, `myPayments`, `payment(id)` (filled by `loadPayments()` on sign-in, and after a booking or a refund) | every page of `GET /api/patient/payments?sort=newest&size=50`, `GET /api/patient/payments/{id}` | none | `{ items, page, size, total }`, each with `appointmentCode`, `patientName` and `doctorName` | patient (own); admin later |

`wait` only controls the simulated delay and should not be sent to the server.

After a booking, a move, a cancellation or a refusal, the client calls `DoctorService.forgetTimes(doctorId)`: it drops that doctor's cached days and slots, and pages that show them read them again (their load effects read `timesVersion(doctorId)`). A refused action that is not a field error reads the appointment again with `loadOne(id)`. With the server, admin actions on appointments stay in the browser until the admin phase.

### RecordService (`src/app/services/record.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `mine`, `forPatient(patientId, memberId)` | `GET /api/records?memberId` | none | `MedicalRecord[]` | patient (own) |
| `sharedWithMe`, `sharedWith(doctorId, patientId)` | `GET /api/records?sharedWith=me&patientId` | none | `MedicalRecord[]` | doctor |
| `byId(id)` | `GET /api/records/{id}` | none | `MedicalRecord` | the owner, or a doctor it is shared with |
| `readFile(file)` + `add(input)` | `POST /api/records` (multipart) | `RecordInput` + file | `MedicalRecord` | patient |
| file download | `GET /api/records/{id}/file` (short-lived signed URL) | none | the file bytes | the owner, or a doctor it is shared with |
| `update(id, changes)` | `PATCH /api/records/{id}` | `Partial<RecordInput>` | `MedicalRecord` | owner |
| `remove(id)` | `DELETE /api/records/{id}` | none | `204` | owner |
| `share(id, doctorIds)` | `PUT /api/records/{id}/share` | `{ doctorIds }` | `204` | owner |

### ReminderService (`src/app/services/reminder.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `reminders`, `upcoming`, `overdue` | `GET /api/reminders` | none | `Reminder[]` | patient |
| `add(input)` | `POST /api/reminders` | `ReminderInput` | `Reminder` | patient |
| `update(id, changes)` | `PATCH /api/reminders/{id}` | `Partial<ReminderInput>` | `Reminder` | owner |
| `remove(id)` | `DELETE /api/reminders/{id}` | none | `204` | owner |
| `toggleDone(id)` | `POST /api/reminders/{id}/toggle` | none | `Reminder` | owner |
| `medicines`, `activeMedicines` | `GET /api/medicines` | none | `MedicineSchedule[]` | patient |
| `addMedicine(input)` | `POST /api/medicines` | `MedicineInput` | `MedicineSchedule` | patient |
| `updateMedicine(id, changes)` | `PATCH /api/medicines/{id}` | `Partial<MedicineInput>` | `MedicineSchedule` | owner |
| `removeMedicine(id)` | `DELETE /api/medicines/{id}` | none | `204` | owner |
| `logDose(id, date, time, status)` | `PUT /api/medicines/{id}/doses/{date}/{time}` | `{ status }` | `DoseLog` | owner |
| `undoDose(id, date, time)` | `DELETE /api/medicines/{id}/doses/{date}/{time}` | none | `204` | owner |
| `addFromPrescription(rx)` | `POST /api/prescriptions/{id}/medicines` | none | `{ count }` | the prescription's patient |

`todayDoses`, `dosesFor` and `adherence` can stay client-side over the cached medicines.

### ReviewService (`src/app/services/review.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `forDoctor(doctorId)`, `distribution(doctorId)` | `GET /api/doctors/{id}/reviews` | none | `{ reviews, distribution }` (published only) | public |
| `mine` | `GET /api/reviews?scope=mine` | none | `Review[]` | patient |
| `aboutMe` | `GET /api/reviews?scope=doctor` | none | `Review[]` (not hidden) | doctor |
| `all`, `byId` | `GET /api/admin/reviews`, `GET /api/reviews/{id}` | none | `Review[]`, `Review` | admin |
| `add(appointmentId, input)` | `POST /api/appointments/{id}/review` | `ReviewInput` | `Review` | the appointment's patient |
| `update(id, input)` | `PATCH /api/reviews/{id}` | `ReviewInput` | `Review` | author |
| `remove(id)` | `DELETE /api/reviews/{id}` | none | `204` | author or admin |
| `reply(id, text)` | `PUT /api/reviews/{id}/reply` | `{ text }` | `204` | the reviewed doctor |
| `markHelpful(id)` | `POST /api/reviews/{id}/helpful` | none | `{ helpfulCount }` | signed in, once per user |
| `setStatus(id, status)` | `PATCH /api/admin/reviews/{id}/status` | `{ status }` | `204` | admin |

### NotificationService (`src/app/services/notification.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `mine`, `unreadCount` | `loadMine()` reads every page of `GET /api/notifications?size=50` on sign-in; the live stream keeps it up to date | none | `NotificationPage` (`items`, `total`, `all`, `unread`, `types`) | signed in |
| `live` | `GET /api/notifications/stream`, `text/event-stream`, read with `fetch` so the `Authorization` header is sent | none | events `unread` `{ unread }`, `notification` (`NotificationView`) and `end` `{ reason }` | signed in |
| `markRead(id, read)` | `POST /api/notifications/{id}/read` or `/unread` | none | `{ unread }` | owner |
| `markAllRead()` | `POST /api/notifications/read-all` | none | `{ unread }` | signed in |
| `remove(id)` | `DELETE /api/notifications/{id}` | none | `{ unread }` | owner |
| `clearAll()` | `DELETE /api/notifications` | none | `{ unread }` | signed in |
| `push`, `pushToPatient`, `pushToDoctor`, `pushToAdmins` | none: with the server they do nothing, and the server writes the notifications itself when an appointment changes or a reminder is due | `NotifyInput` | n/a | server only |

With the server, the whole list (up to 1,000) is kept in the cache, so the bell and the notifications page work as before. A change is shown at once and then sent; if the server refuses it, the list is read again, with a message unless the notification was already gone. The stream sends the unread count when it opens and whenever it changes, and each new notification as it is made. If the count differs from the cache's (a change in another tab), the list is read again. Missed events are not sent again, so the list is read again after a reconnect. A dropped stream reconnects after a growing wait of up to 30 seconds, or as soon as the browser is back online. The server keeps at most 5 streams per account; when a newer tab takes this one's place (`end` `replaced`), it reconnects when the tab is shown again. When the token expires (`expired`) it is renewed and the stream reopened at once. Signing out closes it.

### SupportService (`src/app/services/support.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `faqs`, `faqsFor(role)`, `tips`, `testimonials` | `GET /api/content/faqs?role`, `/api/content/tips`, `/api/content/testimonials` (or keep them static) | none | `FaqItem[]`, `HealthTip[]`, `Testimonial[]` | public |
| `create(input)` | `POST /api/support/tickets` | `TicketInput` | `SupportTicket` | public (userId comes from the session if there is one) |
| `mine` | `GET /api/support/tickets?scope=mine` | none | `SupportTicket[]` | signed in |
| `tickets` | `GET /api/admin/support/tickets` | none | `SupportTicket[]` | admin |
| `setStatus(id, status)` | `PATCH /api/admin/support/tickets/{id}` | `{ status }` | `204` | admin |

### UserService (`src/app/services/user.service.ts`)

| Method | HTTP | Body | Response | Role |
| --- | --- | --- | --- | --- |
| `users`, `byId` | `GET /api/admin/users`, `GET /api/admin/users/{id}` | none | `User[]` (no passwords) | admin |
| `setStatus(id, status)` | `PATCH /api/admin/users/{id}/status` | `{ status }` | `204` | admin, not on themself |
| `resetPassword(id)` | `POST /api/admin/users/{id}/password-reset` | none | `202` (emails a reset link; never return a password) | admin |
| `activity` | `GET /api/admin/activity?cursor` | none | `ActivityLog[]` | admin |
| `clearActivity()` | remove it: an audit log should be append-only | none | n/a | n/a |
| `stats` | `GET /api/admin/stats` | none | counts plus `revenue` and `platformFees` | admin |

## 3. Data models

All models are in `src/app/models/`. Ids are strings. `L10n` is `{ en, hi }`.

| Entity | Key fields | Relationships |
| --- | --- | --- |
| `User` (`user.ts`) | role `patient \| doctor \| admin`, name, email, phone, **password**, status `active \| suspended`, lastLoginAt, onboarded | `patientId` or `doctorId` |
| `Patient` (`patient.ts`) | name, gender, dob, phone, email, city, address, bloodGroup, heightCm, weightKg, allergies, conditions, currentMedications, emergencyContact, insurance, status `active \| inactive` | `userId` |
| `FamilyMember` (`patient.ts`) | name, relation, gender, dob, bloodGroup, allergies, conditions | `ownerId` -> Patient |
| `Doctor` (`doctor.ts`) | specializationId, qualifications, registrationNo, experienceYears, languages, fee, videoFee, modes, schedule (`WeeklySchedule`), slotMinutes 15/20/30, blockedDates, instantBooking, acceptingNewPatients, status `active \| pending \| inactive`, featured; aggregates rating, reviewCount, patientsServed | `userId`, `hospitalId` |
| `Specialization` (`specialization.ts`) | id is a readable string, name/specialist/description as `L10n`, active | Doctor.specializationId |
| `Hospital` (`hospital.ts`) | kind, address, city, lat, lng, emergency, timings (free text), specializations, facilities | Doctor.hospitalId |
| `Slot`, `DayAvailability` (`slot.ts`) | computed from schedule and appointments; never stored | n/a |
| `Appointment` (`appointment.ts`) | code, date, time, durationMin, mode `in-person \| video`, status `pending \| confirmed \| completed \| cancelled \| rejected \| no-show`, reason, symptoms, notes, fee, platformFee, discount, coupon, total, paymentStatus `paid \| pending \| refunded \| pay-later`, rescheduleCount, history (`AppointmentEvent[]`), cancelReason, cancelledBy, rejectReason, followUpDate, reminderMinutesBefore; patientName is a snapshot | `patientId`, `memberId`, `doctorId`, `hospitalId`, `sharedRecordIds`, `paymentId`, `prescriptionId`, `consultationNoteId`, `reviewId`, `followUpOf` |
| `Payment` (`payment.ts`) | fee, platformFee, discount, coupon, amount, method `upi \| card \| netbanking \| wallet \| pay-later`, methodLabel, status `success \| failed \| pending \| refunded`, txnRef, refundedAt, refundAmount, `simulated: true` | `appointmentId`, `patientId`, `doctorId` |
| `Prescription` (`prescription.ts`) | diagnosis, medicines (`PrescribedMedicine`: name, dosage, frequency such as `1-0-1`, timing, durationDays), advice, tests, followUpDate | `appointmentId`, `doctorId`, `patientId`, `memberId` |
| `ConsultationNote` (`consultation.ts`) | chiefComplaint, observations, vitals, plan, **privateNote** | `appointmentId`, `doctorId`, `patientId` |
| `MedicalRecord` (`record.ts`) | title, type, date, tags, notes, file (`RecordFile`: name, size, mime, **dataUrl**), values (`LabValue[]`), source `uploaded \| generated` | `patientId`, `memberId`, `sharedWithDoctorIds`, `appointmentId` |
| `Reminder` (`reminder.ts`) | type, title, date, time, repeat `none \| weekly \| monthly \| yearly`, done | `patientId`, `memberId`, `appointmentId` |
| `MedicineSchedule` (`reminder.ts`) | medicine, dosage, timing, times, days, startDate, endDate, active, log (`DoseLog[]`) | `patientId`, `memberId`, `prescriptionId` |
| `Review` (`review.ts`) | rating, title, comment, tags, status `published \| pending \| hidden \| flagged`, doctorReply, helpfulCount, verified; patientName is a shortened snapshot | `doctorId`, `patientId`, `appointmentId` |
| `AppNotification` (`notification.ts`) | type, title and body as `L10n`, read, link, priority | `userId` |
| `ActivityLog` (`activity.ts`) | at, actorName, actorRole, action, target, details, level | `actorId` |
| `SupportTicket` (`support.ts`) | reference, name, email, category, subject, message, status `open \| in-progress \| resolved` | `userId` (optional) |

**Must never reach the client:**

- `User.password`. Today it is plain text in localStorage, and the admin users page displays reset passwords (`src/app/features/admin/users-page.ts`).
- `ConsultationNote.privateNote`. The model says "visible to the doctor only", but today only the template hides it.
- Other patients' appointments, records, reminders and payments. Today they are all in every browser's copy of the db.
- Hidden or pending reviews, for anyone except admins.
- `RecordFile.dataUrl`. Serve file bytes through an authorized download instead.

## 4. Business rules that must move to the server

### Policies

`src/app/core/policies.ts` (`POLICIES`):

| Policy | Value | Enforced in |
| --- | --- | --- |
| `platformFee` | 49 (INR) | `AppointmentService.price` |
| `bookingWindowDays` | 30 | `book()` (`too-far`), `bookingWindow()` |
| `maxReschedules` | 2 (patient reschedules only) | `rescheduleBlock` |
| `rescheduleCutoffHours` | 2 | `rescheduleBlock` |
| `freeCancelHours` | 4 | `refundFor` |
| `lateCancelRefundPercent` | 0 | `refundFor` |
| `requestResponseHours` | 24 | shown in the UI and the assistant only; nothing expires a pending request |
| `videoJoinEarlyMinutes` | 10 | `canJoin` |
| `reviewWindowDays` | 30 | `canReview` (UI only) |

Constants in `src/app/services/doctor.service.ts`: `HOLDS_SLOT` = pending and confirmed; `MIN_LEAD_MINUTES` = 15 (later slots only); `SEARCH_DAYS` = 30.

### Rules in the code today

- **Price:** `total = fee + platformFee - discount`, and the discount is capped at the fee. The video fee is `videoFee ?? fee`. Coupons are in `COUPONS` in `appointment.service.ts`: `WELCOME50` is 50 off, `CARE10` is 10% capped at 150. Coupon use is not limited per user.
- **Booking** (`book()`) checks:
  - a signed-in patient
  - the doctor is `active`
  - the doctor offers the mode
  - the date is within the booking window
  - the slot is free, at least 15 minutes ahead and on the doctor's grid
  
  The result is `confirmed` if the doctor has `instantBooking`, otherwise `pending`. A payment is recorded unless the method is pay-later. Shared records are shared with the doctor, an appointment reminder is created, and both sides are notified.
- **Slots:** the doctor's weekly schedule, cut into `slotMinutes` steps, minus `blockedDates`. Only appointments that are pending or confirmed hold a slot. A slot clashes only if it has exactly the same date and start time.
- **Reschedule:** a patient is blocked when the appointment is not active, has reached `maxReschedules`, or starts in less than 2 hours, and each patient reschedule adds one to `rescheduleCount`. A doctor or admin can move any active appointment, without the count or the cut-off.
- **Cancel refund:** nothing if the appointment was not paid. The full total if it is still `pending`, or if the cancel is at least 4 hours before the start. Otherwise `round(fee x 0%)`. A cancel by a doctor or admin refunds the full total if paid.
- **Reject:** the appointment must be pending, and a paid booking is refunded in full.
- **Complete:** a pay-later payment is created as `success`, `patientsServed` goes up by one, linked reminders are marked done, and the patient is asked for a review.
- **Video join:** a confirmed video appointment, from 10 minutes before the start until `durationMin + 15` minutes after it.
- **Review:** the UI requires a completed visit with no review yet, within 30 days. `add()` checks only ownership and "not already reviewed". Only published reviews count toward the doctor's average, which is adjusted incrementally (`ReviewService.adjust`).
- **Prescriptions:** `savePrescription` also creates a `MedicalRecord` with `source: 'generated'`. `ReminderService.addFromPrescription` copies medicines exactly as written, mapping the `1-0-1` frequency to 08:00, 14:00 and 21:00.
- **Accounts:**
  - an email can be used by only one account (`email-taken`)
  - suspended users cannot log in
  - an admin cannot suspend themself (`self`)
  - `PatientService.setStatus` and `UserService.setStatus` keep the user's and the patient's status in step
  - suspending a doctor's account (`UserService.setStatus`) takes an active doctor profile offline, and reactivating it brings the profile back; a pending profile stays pending
- **Records:** files up to 10 MB, of type PDF, PNG, JPEG or WebP. Only files up to 1.5 MB keep their content (`dataUrl`).

### Form validation to repeat on the server

- **Register:** name 3-60 characters, valid email, 10-digit mobile, dob in the past, city 2-40 characters, password at least 8 characters with a letter and a digit, terms accepted.
- **Profile:** name 2-60, email up to 80, address up to 200, height 50-250 cm, weight 2-300 kg.
- **Booking:** reason 3-300, notes up to 1000.
- **Review:** rating 1-5, title up to 80, comment 20-1000.
- **Record:** title up to 120, date not in the future, notes up to 500, plus the size and type rules above.
- **Consultation:** private note up to 500.
- **Support ticket:** name up to 80, valid email, subject 4-120, message 15-1000.
- **MediAssist message:** up to 500 characters.

### Checks the server must add

The UI prevents these cases, but the service methods do not check them. A real API must:

- `cancel()`: refuse an appointment that has already started (the UI uses `canCancel`).
- `complete()` and `markNoShow()`: check the current status first.
- `adminSetStatus()`: apply the same side effects as the normal actions (refunds, the pay-later payment, `patientsServed`). Today it only changes the status.
- `book()`:
  - check that every shared record belongs to the patient;
  - reject a family member the patient does not own (today it is dropped silently);
  - refuse pay-later for video visits;
  - respect `acceptingNewPatients`.
- `ReviewService.add()`: require a completed visit within `reviewWindowDays`.
- Slot clashes: compare time ranges, not just start times, so a change to `slotMinutes` or the schedule cannot create overlaps.
- `SupportService.create()`: make ticket references unique.
- `DoctorService.update()`: accept only whitelisted fields, and keep the name in step with the user account.

`ReviewService.setStatus` (review moderation) and `SupportService.setStatus` (ticket status) exist, but no admin screen calls them yet.

## 5. What to replace

### Auth

- **Today:** accounts are in the `users` collection with plain-text passwords. Every seeded account, including the demo accounts `u-p1`, `u-d1` and `u-admin`, uses `DEMO_PASSWORD` (`Demo@123`, in `src/app/mock-data/people.data.ts`). The session `{ userId, role, name, startedAt, remember }` is stored in localStorage, or in sessionStorage when "remember me" is off. Guards in `src/app/guards/auth.guards.ts` (`authGuard`, `roleGuard(role)`, `guestGuard`) only redirect in the UI.
- **Replace with:**
  - hashed passwords (argon2 or bcrypt)
  - server sessions in httpOnly cookies, or short-lived JWTs with refresh
  - RBAC enforced on every endpoint, plus ownership checks
  - a reset flow based on an emailed token
  - rate limiting
  
  Keep the guards as UX only. Remove `demoLogin` and the admin "reset to demo password" from production builds.

### Payments

- **Today:** `src/app/features/booking/booking-page.ts` checks a UPI id with a regex, validates a card with Luhn and detects the brand. Banks and wallets are fictional, and the QR code is decorative. `book()` records `status: 'success'` with a `SIM-` reference. `simulateFailure` shows the failure path. Refunds only change the stored rows.
- **Replace with:** a real gateway (for example Razorpay):
  1. The server creates the order from its own price calculation.
  2. The client completes the payment in the gateway's checkout. Card data never touches our servers.
  3. The server verifies the webhook signature before it confirms the booking.
  
  Hold the slot while payment is pending. Make refunds real API calls, and keep payments idempotent.

### Video

- **With the server (`?api=1`):** `src/app/features/consultation/video-call.ts` places a real call between the appointment's patient and doctor. Sound and video go straight between the two browsers (WebRTC). The server only passes the connection setup and the chat between them.

  | Step | Request | Returns | Who |
  |---|---|---|---|
  | The room on the device-check screen, read every 15 seconds | `GET /api/video-rooms/{id}` | `{ appointmentId, code, mode, status, state: open \| soon \| over \| closed, startsAt, endsAt, opensAt, closesAt, you, peer: { role, name }, peerInRoom }` | the visit's patient or doctor (404 for anyone else) |
  | Join | `POST /api/video-rooms/{id}/tickets` | 201 `{ ticket, expiresAt, socketPath, iceServers, room }`; 409 `not-active` with the reason in `message` | the same, inside the join window |
  | The call | WebSocket `{socketPath}?ticket=…` (`ws:` or `wss:` like the page) | messages, below | one use of the ticket, within 60 seconds |

  - The server sends `ready` (`you`, `polite`, `peer`, `peerInRoom`, `peerMedia`, `closesAt`), `peer-joined`, `peer-left` (`left` or `lost`), `offer`, `answer`, `ice`, `media` (`{ mic, cam }`), `chat` (`{ text, at }`), `error` and `end` (`time-up`, `visit-changed`, `signed-out`, `replaced`, `too-many-messages`, `not-responding`, `shutdown`). The app sends `offer`, `answer`, `ice`, `media`, `chat` and `leave`.
  - The side already in the room makes the offer when the other joins. Both use "perfect negotiation", and the patient is the polite side. If the media link fails, the app restarts ICE up to twice. A dropped socket gets a new ticket after a growing wait, up to 6 tries, until the room closes.
  - Mute and camera-off are sent as `media`, so the other side shows a muted mark or the avatar. The other side's voice level is read four times a second from the received audio's energy (`totalAudioEnergy` in `getStats`), so short sounds count too.
  - Chat goes only to the other side while both are in the room. It is not stored and not sent back to the sender. A message sent while alone is not sent, and the app says so.
  - Joining from another tab or device ends the call in this one, which shows a notice and lets go of the camera. When the time is up or the visit changes, the app reads the appointment again.
  - The ICE servers come from the server: Google's free STUN by default, with an optional TURN server in `backend/.env.example`. The call is not recorded.
- **Without the server:** a simulation, as before. There is a device check (a local preview only), a waiting room on a 2.6-4.2 second timer, and a pretend other side with random "speaking" and set chat replies. No call is placed and no request is made.
- The join window (`src/app/features/consultation/consult-utils.ts`) and the viewer check also run in the client, for the screens. The server's checks are the ones that count.

### AI assistant (MediAssist)

- **The contract:** `ASSISTANT_PROVIDER` (`src/app/features/ai-assistant/assistant.provider.ts`) gives the chat a provider that follows `AssistantProvider` (`engine/assistant.types.ts`): `id`, `greeting(ctx)`, `quickActions(ctx)` and `reply(message, ctx)`, which may return a Promise. The provider is `ServerAssistant` (`server-assistant.ts`). Chat history is kept per user in localStorage either way (60 messages; each message up to 500 characters).
- **With the server (`?api=1`):** the server's rule-based engine answers. It is a port of the app's and uses the account's own facts: the next visit and dose, today's visits and open requests, pending approvals. Messages are not stored or logged.

  | Step | Request | Returns |
  |---|---|---|
  | Each time the chat opens, and when the account or language changes | `GET /api/assist/greeting?lang=en\|hi` (signed in), `GET /api/assist/guest/greeting?lang=…` | `{ provider, notice: { tagline, disclaimer }, greeting: Reply, quickActions: Action[] }` |
  | A message | `POST /api/assist/messages` (signed in), `POST /api/assist/guest/messages`, body `{ message, lang }` | `{ provider, reply: Reply }`; 429 `rate-limited` past 20 a minute per account (guests: per address) |

  - `Reply` and `Action` are the app's `AssistantReply` and `AssistantAction`, with empty lists left out.
  - The built-in greeting and quick actions show until the server's arrive, and stay if the server can't be reached.
  - Everything the server sends is checked before it is shown. Text must be plain strings, and it is never rendered as HTML. Icons must be in `ASSISTANT_ICONS`, and button kinds must be `navigate`, `prompt`, `call` or `tour`. `navigate` links must stay inside the app (`/…`, not `//…`), and `call` values must be phone numbers. An answer with no text is not shown.
  - Emergency advice never depends on the server. The built-in safety rules run on every message too. When they find an emergency or self-harm that the server's answer missed, the built-in answer is shown instead.
  - When the server can't be reached or fails (5xx, an unreadable answer), the built-in engine answers. On 429, or a message the server refused (400), the chat shows the server's message, unless the message was an emergency.
- **Without the server:** the built-in `RuleBasedAssistant` answers in the browser. No request is made.
- **An AI-backed engine later:** put it on the server, behind the same endpoints, and keep the API key there. The app needs no change.
- **Keep these safety rules**, enforced on the server as well as in the prompt:
  - Run the local safety layer (`engine/safety.ts`) first, before any model call. It covers emergencies, self-harm and refusals.
  - No diagnosis.
  - No prescriptions, doses or changes to treatment.
  - For emergencies, point to 112, ambulance 108 and Tele-MANAS 14416 (`HELPLINES` in `engine/assistant.types.ts`).
  - Always present the assistant clearly as not a doctor.
  - Send only the minimum context (`AssistantContext.facts`) and do not log health data.

### Notifications

- **Today:** in-app only. With the server, it writes the notifications, and the app receives them over a live stream (`GET /api/notifications/stream`). The server also shows a visit's reminder at the time the patient chose. Without the server, rows are written to the browser's `notifications` collection, and reminders appear only when the app is open. No email or SMS is sent. The only outside path is the `.ics` export with a `VALARM` in `src/app/features/appointments/appt-utils.ts`. Support tickets and password resets send nothing.
- **Replace with:** a server-side notification service, with email, SMS or push for booking, confirmation, reminders, cancellations, refunds and password reset. Add a job scheduler for `reminderMinutesBefore` and medicine doses, and user opt-in settings.

### Record file storage

- **Today:** `RecordService.readFile` turns files of 1.5 MB or less into base64 `dataUrl` strings, which are stored inside the `mediease:db` localStorage entry. Larger files keep only their name, size and type. Viewers: `src/app/features/patient/records-docs.ts`, `src/app/features/doctor-portal/clinical-record-viewer.ts`.
- **Replace with:** object storage that is encrypted at rest:
  - upload through the API, or through a pre-signed URL issued after an auth check
  - virus scanning
  - checking the content type on the server
  - short-lived signed download URLs, checked against the owner and `sharedWithDoctorIds`
  - an access log

### "Reset demo data"

- **Today:** `src/app/features/settings/settings-page.ts` calls `DbService.reset()` for any role, which replaces the whole database with a fresh seed. The session, settings and assistant history are kept, and a user who no longer exists after the reset is logged out.
- **Replace with:** remove it from production, or keep it only for a demo environment as an admin-only server endpoint that reseeds a sandbox tenant.

### Texts that say where data is kept

- Many texts are true only without the server: "saved in this browser", "the call is simulated", "reset the demo data in Settings". Each one that the server makes false has a second dictionary entry, `key@server`, with what is true there (kept on the demo server, a live call that isn't recorded, passwords kept as hashes). `I18nService.t(key)` (`src/app/core/i18n/i18n.service.ts`) uses it in API mode, so the pages showing the text don't change. Texts that are true either way, such as simulated payments, no SMS or email, and settings saved on this device, have one entry.
- Some pages choose the text themselves instead: the help page (`help.*Api` keys), the FAQs (`aServer` on each `FaqItem`, chosen in `SupportService.faqsFor`), settings and the video room.
- MediAssist's built-in engine gets `server: true` in its context and answers about records, privacy, demo accounts and video the way the server's engine does. The server's own FAQs (`backend/src/main/resources/content/faqs.json`, at `GET /api/content/faqs`) carry the server answers.
- None of this makes the demo a secure records system, and no text says it is.

## 6. Security and privacy gaps

This is a prototype and must not hold real patient data.

- **Records and health data are not stored securely.** Everything (profiles, allergies, prescriptions, consultation notes, uploaded files) is plain JSON in localStorage, with no encryption, retention policy or audit of access.
- **localStorage is readable by any script on the origin.** Any XSS, injected script or browser extension can read every user's data and every password. It also persists on shared computers after logout, because logout clears only the session.
- **Every browser holds every user's data.** The seed and the whole db, including other patients' appointments and records and all users' passwords, are in each client.
- **There is no real authorization.** Roles are checked only by route guards and by which signals a page reads. Service methods trust the caller. For example:
  - `accept`, `reject`, `complete`, `saveNote` and `savePrescription` do not check that the caller is the appointment's doctor
  - `RecordService.update`, `remove` and `share`, and `ReviewService.update` and `remove`, do not check ownership
  - `DoctorService.update` accepts any field, including `status` and `rating`
  - `by` in `reschedule` and `cancel` is passed by the caller
- **Account flows leak or skip proof.** `requestPasswordReset` reveals whether an email has an account, and `resetPassword` sets a new password without a token. The admin UI shows the reset password.
- **Payments are simulated.** No money moves, and a client could write any `paymentStatus`.
- **No server-side validation, rate limiting, CSRF protection or audit integrity.** The activity log can be cleared (`UserService.clearActivity`).

## 7. Suggested order for backend work

1. **Foundation:** a database schema from section 3, server-assigned ids, timezone handling, an error format that maps to `ApiError` codes, `provideHttpClient` in `src/app/app.config.ts`, and a cache layer that lets services keep their signatures.
2. **Auth and RBAC:** hashed passwords, sessions or JWT, `GET /api/me`, role and ownership middleware, and the password reset flow. Remove passwords from every response.
3. **Read-only catalogue:** doctors, specializations, hospitals, search, slots and availability. This removes the need to ship every appointment to the client.
4. **Appointments:** book, reschedule, cancel, accept, reject, complete and no-show as transactions, with the section 4 rules, interval-based clash checks and a slot hold.
5. **Payments:** gateway orders, webhooks, refunds, and expiry of pending requests after `requestResponseHours`.
6. **Patient data:** profile, family, records with secure file storage, reminders and medicines.
7. **Clinical:** consultation notes (with `privateNote` stripped for patients), prescriptions and follow-ups.
8. **Notifications:** in-app over the API first, then email, SMS and push with a scheduler.
9. **Reviews and support:** moderation, doctor replies, and an admin ticket queue.
10. **Admin:** users, server-computed stats, and an append-only activity log.
11. **Video:** WebRTC rooms with tokens.
12. **AI:** the server-side assistant, behind the existing safety layer.
13. **Cleanup:** remove the mock layer (`DbService`, `latency`, `createSeed`), "Reset demo data" and demo login from production builds.
