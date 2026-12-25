# MediEase — Project Plan (Frontend Phase)

Version 1.0 · 16 Dec 2026

**Goal:** A complete, premium, fully responsive doctor-appointment and healthcare frontend in Angular, with three role experiences (Patient, Doctor, Admin).
**Scope now:** frontend only. All data is mock data plus localStorage. No paid services, no API keys, no sign-ups.
**Backend:** frontend phases 0–14 and backend phases B1–B13 are done (see [Backend phases](#backend-phases-b1b13)). Deploying needs a Render and a Neon account; the README has the steps.

---

## Tech stack (all free and open source)

| Area | Choice | Licence |
|---|---|---|
| Framework | Angular 22 (standalone components, signals, zoneless) and TypeScript | MIT |
| Styling | SCSS design tokens and CSS variables (light, dark, high contrast) | — |
| Icons | Lucide | ISC |
| Charts | Chart.js | MIT |
| Maps | Leaflet with OpenStreetMap tiles (no API key) | BSD-2 / ODbL |
| Fonts | Self-hosted with @fontsource: Inter, Plus Jakarta Sans, Noto Sans Devanagari (Hindi) | OFL |
| State | Angular services, signals and RxJS | — |
| Forms | Reactive Forms with validation | — |
| Data | Central mock data and localStorage | — |
| Assistant | Local rule-based engine, with a plug-in point for a real AI later | — |

Only the map tiles need an internet connection. Everything else runs offline.

## Folder structure (spec §19)

```
src/app/
  core/          storage, i18n, settings, toast, API layer (mock now, HTTP later)
  models/        TypeScript interfaces
  mock-data/     all sample data in one place
  services/      doctor, appointment, patient, family, records, reminders,
                 notifications, payments, reviews, hospitals, admin
  guards/        auth and role guards
  shared/        reusable UI components, pipes, directives
  layouts/       public, patient, doctor, admin
  features/      home, authentication, patient-dashboard, doctor-dashboard,
                 admin-dashboard, doctors, appointments, medical-records,
                 family-members, notifications, online-consultation, payments,
                 reviews, ai-assistant, onboarding, help-support, hospitals, settings
```

---

## Phases

The order follows the development instructions in spec §21.

### Phase 0: Project setup and architecture ✅
- [x] Angular 22 project created (SCSS, routing, no SSR, zoneless).
- [x] Install the free libraries: lucide, chart.js, leaflet, @fontsource fonts.
- [x] Create the folder structure above, with path aliases and Prettier config.
- [x] Add the full route map with lazy-loaded feature routes. Pages not built yet show a short "coming in Phase X" placeholder, which later phases replace.

**Done when:** `npm start` runs and every route opens.

### Phase 1: Design system and shared components (§2) ✅
- [x] Colour tokens: white, teal (primary), soft green (accent and success), deep navy (text and headings), plus semantic colours. Dark theme, high-contrast theme and a larger-text scale.
- [x] Typography, spacing, radius, shadows and motion. Respects the reduced-motion setting.
- [x] Shared components: Button, Icon, Card, Status badge, Avatar, Star rating (display and input), Form field with validation messages, Select, Search box, Tabs, Accordion, Modal, Confirm dialog, Toast, Tooltip, Empty state, Skeleton loader, Stepper, Calendar date picker, Time-slot picker, Page header, Stat card, Pagination. Also built: Menu, Segmented control, Chart (with a table view), Sparkline, Doctor portrait, Success tick, Logo.
- [x] Animations (used in every later phase):
  - page transitions between routes (View Transitions API);
  - entrance animations for dialogs, drawers, toasts and menus (Angular `animate.enter` / `animate.leave`);
  - scroll-reveal for homepage sections, with staggered lists and cards;
  - micro-interactions: button press, card lift on hover, toggles, star rating, bell wiggle on new notifications;
  - loading skeleton shimmer, count-up numbers on statistics, animated chart entry;
  - special moments: heartbeat line in the hero, success tick and confetti on booking confirmation, typing dots in MediAssist, pulsing chat button, a "connecting" pulse on the video-call screen.
  - All motion is turned off automatically when the device asks for reduced motion, or when the user picks "Reduce motion" in settings.
- [x] A UI kit page (`/kit`) that previews every component.
- [x] Moved up from Phase 2: translation service and `t` pipe (English and Hindi), SettingsService (theme, text size, contrast, motion, simple mode, language), and the data models.

**Done when:** the kit page shows all components correctly in light and dark mode.

### Phase 2: Data models, mock data and core services (§19, §22) ✅
- [x] Models: User, Patient, FamilyMember, Doctor, Specialization, Hospital, Slot, Appointment and its statuses, Prescription, MedicalRecord, Review, Notification, Reminder, MedicineSchedule, Payment, ConsultationNote, ActivityLog.
- [x] Mock data: 26 doctors (2 awaiting admin approval) across 12 specializations, 10 hospitals and clinics in Indian cities, sample patients, 175 appointments, reviews, records and transactions. Every date is relative to today, so the demo never goes stale.
- [x] Versioned localStorage database (`DbService`), kept in step across open tabs, with "Reset demo data".
- [x] Services: auth, doctors (search, filters, slot availability), appointments (book, pay, reschedule, cancel, accept, reject, complete, prescriptions, follow-ups), patients and family, records, reminders and medicines, reviews, notifications, support and users. Reads are signals; every write is an async call, so a real HTTP backend can replace the storage later without changing the pages.
- [x] Simulated network delay, so that loading, error and empty states are real. Business-rule failures (slot taken, wrong password…) come back as bilingual errors.
- [x] Route guards: signed-out users go to login and come back afterwards; the wrong role sees "Access denied"; signed-in users skip the login pages.
- [x] Every route is wired to its own page file, so later phases only fill those pages in.
- ~~Translation service, SettingsService and the models~~: done early, in Phase 1.

**Done when:** services return data, and settings survive a page reload.

### Phase 3: Homepage and public navigation (§4) ✅
- Public layout: navbar (logo, links, language, theme, Login and Register), mobile menu, footer with contact and support details.
- Hero section "Your Health, Our Priority." with a doctor search by name, specialization and location.
- Sections: Popular specializations, Top-rated doctors, How it works, Why choose us, Healthcare services, Testimonials, FAQ.
- Searching from the homepage opens the doctor search with those filters applied.

**Done when:** the homepage is complete and responsive, and its search works.

### Phase 4: Authentication and role-based layouts (§3) ✅
- Login, patient registration and a demo "forgot password", all built with Reactive Forms and validation.
- Demo accounts for Patient, Doctor and Admin, with one-click demo login.
- Auth service (session in localStorage), role guards and a redirect to the right area for each role.
- Three separate layouts (Patient, Doctor, Admin). Each has its own sidebar, top bar, mobile bottom navigation, notification bell with unread count, profile menu and logout.
- 404 and access-denied pages.

**Done when:** each role logs in to its own layout, and guards block the other roles' pages.

### Phase 5: Patient dashboard, profile and family members (§3A, §11) ✅
- Personal dashboard: greeting, next-appointment card, quick actions, upcoming reminders, recent prescriptions, health summary and recommended doctors.
- My Profile: edit personal details with validation, emergency contact, health information (blood group, allergies).
- Family members: add, edit and remove (Self, Parent, Child, Spouse, Other). Each member has a separate appointment history.

**Done when:** the dashboard shows live data, and family changes persist.

### Phase 6: Doctor discovery and doctor profiles (§5, §6) ✅
- Find Doctors page:
  - search by doctor name;
  - filters for specialization, location, experience, fee, rating and availability (today or this week);
  - sort by rating, experience or fee;
  - result count, "clear filters", a filter drawer on mobile and an empty state.
- Doctor card: photo, name, specialization, qualification, experience, fee, rating and reviews, clinic, next available slots, View Profile and Book Appointment.
- Specializations page.
- Doctor profile: photo, qualifications, specialization, experience, about, clinic or hospital, fees (in-person and online), working hours, available dates, languages, patient reviews and Book button.
- Filters are kept in the URL, so links can be shared and the back button works.

**Done when:** all filters and sorting work together, and every profile opens.

### Phase 7: Appointment booking, payment and appointment management (§7, §14) ✅
- Booking wizard:
  1. Choose the doctor.
  2. Choose the appointment type (in-person or online).
  3. Pick a date on the calendar.
  4. Pick a time slot (morning, afternoon or evening; booked slots are disabled).
  5. Choose the patient: yourself or a family member.
  6. Enter the reason and notes.
  7. Review the summary.
  8. Pay (simulated).
  9. Confirm.
  10. See the confirmation screen with a booking reference, an "add to calendar" (.ics) download and print.
- Payment screens: fee breakdown and a choice of UPI, card, net banking, wallet or pay at clinic, with illustrations. Every payment screen is labelled **"Simulated, no real payment"**.
- My Appointments:
  - Upcoming, Past and Cancelled tabs;
  - status badges (Pending, Confirmed, Completed, Cancelled, Rescheduled, No-show);
  - a details panel and empty states;
  - Reschedule (choose a new slot) and Cancel (with a reason and a confirmation dialog).
- Transaction history (simulated) with receipts.
- Booking creates simulated reminders (one day and one hour before).

**Done when:** a booking made in the wizard appears in My Appointments and can be rescheduled or cancelled, and it is still there after a reload.

### Phase 8: Doctor dashboard (§3B) ✅
- Dashboard: today's schedule, pending requests, and statistics with Chart.js charts.
- Appointments:
  - day, week and month views;
  - accept or reject requests (with a reason);
  - mark an appointment complete or no-show.
- Availability: working days, slot length, breaks, blocked dates and leave.
- Patients: list view and a patient detail page (history, past visits, records).
- Clinical work:
  - consultation notes;
  - prescription builder (medicine, dosage, frequency, duration, advice) with print preview. Saved prescriptions appear in the patient's records.
  - follow-up scheduling, which creates a reminder for the patient.
- Ratings and reviews view. Profile management (about, fees, languages, hours).

**Done when:** the doctor's actions show up on the patient side (status changes, prescriptions, follow-ups).

### Phase 9: Admin dashboard (§3C) ✅
- Platform overview: key numbers and charts (appointment trend, appointments by specialization, simulated revenue, new users).
- Management:
  - doctors: add, edit, verify and deactivate;
  - patients;
  - appointments: filter, change status and cancel;
  - specializations: add and edit.
- Reports: appointment reports by date range, doctor or specialization, with CSV export.
- Activity monitor: a log of actions taken in the app.
- User accounts: activate or suspend, see roles, reset demo passwords.

**Done when:** the admin's changes show up in the patient and doctor views.

### Phase 10: MediAssist assistant and onboarding tour (§8, §9) ✅
- Chat window:
  - opened from a floating button on every page;
  - shows a welcome message, FAQ chips and a typing indicator;
  - quick actions: Find a Doctor, Book Appointment, My Appointments, View Medical Records, Contact Support;
  - chat history is saved locally and can be cleared.
- Rule-based answers:
  - helping users find their way around the app;
  - finding a doctor by specialization;
  - booking, cancelling and rescheduling;
  - records and payments;
  - general health information from safe, predefined content;
  - a fallback reply for questions it doesn't understand.
- Safety:
  - emergency words trigger urgent advice with India's emergency numbers (112 and 108);
  - it never diagnoses, prescribes, or suggests changing treatment;
  - it is clearly labelled "informational helper, not a doctor".
- The engine sits behind an `AssistantProvider` interface, so a real AI API can be connected later without changing the UI.
- Onboarding:
  - a welcome screen for first-time patients;
  - a spotlight tour of search, doctor profiles, booking, appointments, records and MediAssist;
  - Previous, Next, Skip and progress;
  - completion is saved locally, and the tour can be restarted from Help.
- Helpful tooltips and short hints on the pages.

**Done when:** the assistant answers its predefined questions and the quick actions navigate, and the tour runs once and can be restarted.

### Phase 11: Health records, reminders, notifications and reviews (§10, §12, §15) ✅
- Medical records:
  - medical history timeline, prescriptions and consultation records;
  - categories: lab reports, imaging, vaccination and others;
  - filters by family member, category and date;
  - a record viewer, and sample records that can be downloaded;
  - an upload screen that keeps the file details locally.
  - The screens carry a clear notice: **"Demo prototype, not secure storage"**.
- Reminder center: appointment and follow-up reminders, and a medicine schedule (dose times and days, mark as taken). Reminders can be added, edited and marked complete.
- Notification panel: unread count, mark as read, mark all as read, delete and filter. In-app only and labelled **"No SMS or email is sent"**.
- Reviews: rate a doctor and write feedback after a completed consultation, and edit your own reviews. The doctor's rating updates.

**Done when:** all four modules work and their data persists.

### Phase 12: Online consultation and nearby hospitals (§13, §16) ✅
- Online consultations:
  - upcoming and past list;
  - join screen with a device check and waiting room;
  - a video-call style screen with the doctor's tile, your own view, timer, and microphone, camera and chat controls;
  - End Consultation, then a summary (notes, prescription, follow-up, rate the doctor).
  - It is a simulation: no real video. An optional camera preview uses the browser's own camera, and nothing is sent anywhere.
- Nearby hospitals and clinics:
  - search by city or area, and filter by type;
  - cards with address, phone, hours, departments and emergency availability;
  - a Leaflet and OpenStreetMap map with markers;
  - "use my location" (browser geolocation) and a directions link that opens OpenStreetMap.

**Done when:** the full consultation flow and the map search work.

### Phase 13: Help center, Hindi and accessibility (§17, §18) ✅
- Help center:
  - searchable FAQs;
  - booking, cancellation and account guides, and an app usage guide;
  - a contact-support form (creates a simulated ticket);
  - access to MediAssist and a "restart tour" button.
- Full English and Hindi for interface text: navigation, buttons, forms, messages and the assistant's quick replies.
- Accessibility settings: dark mode, larger text (3 sizes), high contrast, reduced motion, and a simple mode for senior citizens with bigger buttons and less clutter.
- Accessibility basics:
  - full keyboard navigation (visible focus, a skip link, focus kept inside dialogs);
  - ARIA labels and screen-reader announcements;
  - colour contrast checked against WCAG AA.

**Done when:** every page works in Hindi and with the keyboard alone.

### Phase 14: Responsive QA, testing and final delivery (§20, §21 steps 12–15) ✅
- Test every page at mobile (360 px), tablet (768 px) and desktop (1280 px and wider).
- Check every functional requirement in §20 against a checklist.
- Fix bugs, remove unused code and styles, check bundle sizes, and get a production build with no errors.
- README: how to run, demo accounts, feature list and how to reset demo data.
- Notes for the backend team: which services become which API endpoints, the data models, and what to replace (auth, payments, video, AI, notifications).

**Done when:** `npm run build` is clean and the whole checklist passes.

**Result:**
- **Build.** `npm run build` (production) has no errors or warnings. The first load is about 163 kB over the network. Charts, maps and MediAssist load only when needed.
- **Responsive sweep.** All 58 routes (guest, patient, doctor and admin) were checked at 360, 768 and 1280 px, plus Hindi at 360 px: 232 page loads. None scrolls sideways or logs a console error, none redirects wrongly, and every page has exactly one h1.
- **§20 checklist, run end to end in the browser:**
  - navigation, search and filters (kept in the URL);
  - doctor profiles;
  - booking with simulated payment;
  - reschedule and cancel, each surviving a reload, with refunds shown in payments;
  - form validation, registration and demo login;
  - dashboards built from mock data;
  - notifications (filter, mark as read);
  - MediAssist, including emergency guidance;
  - the onboarding welcome and restarting the tour;
  - dark mode, high contrast, text size, reduced motion and simple mode;
  - English and Hindi;
  - data kept in localStorage.
- **Fixes:**
  - the doctor appointments page no longer navigates twice on arrival;
  - an upload that doesn't fit in browser storage now says so, instead of seeming saved;
  - suspending a doctor's account takes the profile out of search;
  - focus is no longer hidden under the MediAssist button.
- **Docs.** The README covers running the app, demo accounts, features and resetting demo data. [BACKEND_INTEGRATION.md](BACKEND_INTEGRATION.md) maps services to endpoints and models, and lists what to replace.

---

## Backend phases (B1–B13)

**Goal:** a real server for the same app. Accounts, bookings, records and everything else move from the browser's localStorage into a database behind a secure API. The app keeps working the same way.
**Still free:** no paid services, API keys or card sign-ups. Payments stay simulated, and email and SMS are logged but never sent. MediAssist stays rule-based.
**Code:** `backend/` in this repository. Run it with `cd backend && ./mvnw spring-boot:test-run` (needs only Java 21, no database setup).

### Backend stack (all free and open source)

| Area | Choice | Why |
|---|---|---|
| Language and framework | Java 21, Spring Boot 4.2 | Mature security, validation and transactions; long-term support |
| Database | PostgreSQL 17, schema versioned with Flyway | A database rule makes double booking impossible; free hosting (Neon) |
| Sign-in | Spring Security, 15-minute access tokens (JWT) and a refresh token in an httpOnly cookie; BCrypt passwords | No sessions to store; stolen access tokens expire quickly |
| API docs | OpenAPI with Swagger UI at `/swagger-ui.html` | Every endpoint is documented and can be tried in the browser |
| Tests | JUnit 5 and MockMvc against a real embedded PostgreSQL | Tests the real SQL without Docker |
| Live updates | Server-Sent Events | New notifications and booking changes appear without reloading |
| Video | WebRTC between the two browsers; the server only relays the connection setup (WebSocket) | No paid video service |
| Hosting | One Render web service that serves both the API and the Angular app, plus Neon's free PostgreSQL | One address, no cross-site cookies |

### Phase B1: Foundation ✅
- Project setup, configuration through environment variables (`backend/.env.example`), and profiles for development, tests and production.
- The database schema for every part of the app: accounts, patients, family, doctors, hospitals, appointments, payments, prescriptions, notes, records, reviews, notifications, reminders, medicines, activity and support.
- One error format for every failure, in English and Hindi, with a request id that also appears in the server log.
- Security skeleton: every `/api` endpoint needs a valid token unless it is public.
- Public endpoints: `GET /api/config` (booking rules, demo coupons, demo accounts) and `GET /api/content/*` (FAQs, tips, testimonials).
- DEMO DATA loader: on an empty database it loads the app's sample data, moving every date so the samples' "today" is the real today.
- Health checks for hosting (liveness never wakes the database), API docs, and tests.

**Done when:** `./mvnw verify` passes and the server starts with no database setup.

**Result:**
- 36 tests pass against a real PostgreSQL 17.
- The DEMO DATA loads every sample row:
  - 39 accounts, 26 doctors, 175 appointments with their timelines, 170 simulated payments, and everything else.
  - The dates move to today. No timestamp ends up in the future.
  - Each appointment's start time is the clinic's local time.
- The database itself refuses two overlapping pending or confirmed bookings for one doctor.
- `./mvnw spring-boot:test-run` starts in about 40 seconds with only Java installed.

### Phase B2: Accounts and roles ✅
- Register, sign in, refresh, sign out, current user, change password, finish onboarding.
- Role rules for patient, doctor and admin endpoints; suspended accounts are refused.
- Sign-in attempts are rate-limited.

**Result:**
- Endpoints under `/api/auth`: `register`, `login`, `refresh`, `logout`, `me`, `change-password` and `onboarding`. They follow the app's rules: only patients register, every field is checked as the app's forms check it, and each sign-in, registration, sign-out and password change is written to the activity log.
- Sign-in sessions:
  - The access token lasts 15 minutes.
  - The refresh token is stored only as a hash. It travels in an httpOnly, SameSite=Strict cookie limited to `/api/auth`, and is replaced on every refresh.
  - "Keep me signed in" lasts 30 days from the last use. Otherwise a sign-in lasts 12 hours and ends when the browser closes.
- Stolen-token protection:
  - A refresh token used again after it was replaced ends that whole sign-in and is logged. Two tabs refreshing at the same moment get 30 seconds of grace.
  - Refresh and sign-out refuse requests from other sites.
- Changing the password ends the account's other sign-ins.
  - Since the fix after B8, it also refuses every access token and live stream issued before it, this device's included, and answers with a new access token for this device. Each access token carries the account's token version (V16), and a new password raises it.
  - Two changes sent at once (a double click) can't both succeed: the second finds the password already changed, gets `409` `conflict` and changes nothing.
  - A sign-in or refresh at the moment of a password change or reset waits for it. A sign-in with the password being replaced is refused. A refresh can't keep a sign-in going that the change ends.
  - Signing out ends the sign-in's refresh token. Access tokens carry no mark of the device they belong to, so the signed-out tab's access token runs out on its own within 15 minutes.
- Suspended accounts:
  - Every request checks that the account still exists with the same role and is not suspended. A suspended account is refused within seconds, not when its token runs out.
  - Signing in or refreshing as a suspended account is refused.
- Rate limits:
  - Five wrong passwords for one email within 10 minutes lock it for 15 minutes (`429` with `Retry-After`), whether or not the account exists.
  - Each address gets 30 attempts every 5 minutes.
  - An unknown email takes as long to refuse as a wrong password, so it cannot be used to find accounts.
- Role areas: `/api/patient/**`, `/api/doctor/**` and `/api/admin/**` are open only to that role.
- 59 tests pass, and GitHub Actions now builds and tests the backend on every push.
- Not in B2:
  - Forgotten-password reset waits for the email outbox (B8, now done). The app's demo reset sets a new password with no proof of identity, which a real server must not do.
  - Editing name, email and phone is part of profiles (B6).

### Phase B3: Doctors, hospitals and availability ✅
- Specializations, hospitals and doctor search, with the app's filters, sorting and paging; doctor profiles.
- Free slots calculated on the server from the weekly schedule, blocked dates, existing bookings, the 15-minute lead time and the 30-day booking window.

**Result:**
- Public endpoints, open without signing in:
  - `GET /api/specializations` and `/api/specializations/{id}`, each with its number of doctors.
  - `GET /api/hospitals` (filter by city, kind, specialization, emergency, open 24×7 or words) and `/api/hospitals/{id}`.
  - `GET /api/doctors`, `/api/doctors/featured`, `/api/doctors/facets` and `/api/doctors/{id}`.
  - `GET /api/doctors/{id}/slots?date=`, `/availability` and `/next-slots`.
- Doctor search:
  - Every word must match: name, specialization (in English or Hindi), common concerns, expertise, services, hospital, city or area.
  - Filters: specialization, city, hospital, in-person or video, experience, fee, rating, gender, language, and free today, tomorrow or this week.
  - Sorting: relevance, rating, experience, fee and soonest free slot. Results come in pages, and each card carries the doctor's next free slot.
- Only approved, active doctors are listed or bookable. Private fields such as the doctor's account and leave dates are never sent.
- Slots:
  - Built from the doctor's weekly hours and slot length, in the hospital's time zone.
  - A pending or confirmed booking takes every slot it overlaps. Slots starting within 15 minutes are past. Leave days have none.
  - Only dates from today to 29 days ahead can be asked for.
- Specializations and hospitals may be cached for 5 minutes. Doctor answers depend on the time, so they are never cached.
- Ids made by the server now have 8 evenly random characters. Before, ids made in the same millisecond could collide.
- 90 tests pass.

### Phase B4: Appointments ✅
- Book for yourself or a family member, in person or by video. The server checks the slot and computes the price, including coupons.
- Lists, details and timelines; reschedule (at most twice, up to 2 hours before) and cancel (refund rules).
- Doctors accept, reject, complete or mark no-show. A database rule stops two bookings for the same time.

**Result:**
- Booking, `POST /api/patient/appointments`:
  - For the patient or one of their family members (not a removed one), in person or by video if the doctor offers it.
  - The time must be one of the doctor's open slots, at least 15 minutes away and within the 30-day window.
  - The price is worked out on the server: the doctor's fee (or video fee), the ₹49 platform fee and the coupon (WELCOME50 or CARE10). The app sends no price, so it can't change one.
  - WELCOME50 works on a patient's first booking only. Bookings for family members count; cancelled and declined ones don't. A later booking with it gets a field error on `coupon`. `GET /api/config` marks the coupon `firstBookingOnly`.
  - A doctor who is not taking new patients still takes bookings from people already on their patient list: anyone with an earlier booking with them, except a declined one. Each family member counts on their own. Anyone else gets `409` `doctor-unavailable` with the booking page's words. Moving a booking is never refused for this.
  - Doctors with instant booking are confirmed at once. Otherwise the booking is a request that the doctor accepts or declines.
  - The visit reminder is added and the records the patient picked are shared with the doctor. Both sides get a notification, and the booking is written to the activity log.
  - If two people book the same time at once, the database lets only one through. The other gets `409` "Sorry, someone just booked that time".
  - A retry with the same `Idempotency-Key` header returns the first booking (`200`) instead of booking twice. The key is tied to the request it came with: the same key with other details gets `422` `key-reused`, and nothing is booked (V15).
- Payments are simulated and marked so, with a `SIM-` reference:
  - UPI, card, net banking and wallet are charged at booking. Pay-later is charged when the doctor completes the visit, as paid at the clinic.
  - A payment label that looks like a full card or account number is refused.
  - `simulateFailure: true` makes the payment fail with `402`, and nothing is booked.
- `GET /api/doctors/{id}/price?mode=&coupon=` gives the same price before booking, without signing in.
- Lists and details:
  - `GET /api/patient/appointments?scope=` shows upcoming visits (soonest first), past ones (latest first) or all, in pages.
  - `GET /api/doctor/appointments` also filters by status and date.
  - Each appointment carries its timeline: booked, payment, confirmed, rescheduled, cancelled, refund and so on.
- Rescheduling, `POST /{id}/reschedule`:
  - `GET /{id}/slots?date=` shows the doctor's slots with the appointment's own time free.
  - Patients can move a visit at most twice, and not less than 2 hours before it starts.
  - Doctors can move any pending or confirmed visit, and their moves don't count towards the patient's two. The reminder moves too, and the other side is told.
- Cancelling, `POST /{id}/cancel`, needs a reason:
  - When the patient cancels 4 hours or more before the visit, the refund is in full. Closer than that, there is no refund. A request the doctor hasn't accepted is always refunded in full.
  - When the doctor cancels, the refund is always in full.
  - A visit that has started can't be cancelled.
  - Refunds are simulated. The visit reminders are removed.
- The doctor's other actions, under `/api/doctor/appointments/{id}`:
  - `accept`. `reject`, which needs a reason and refunds a paid request in full.
  - `complete`, from 15 minutes before the start. It counts the patient as served and asks the patient for a review.
  - `no-show`, once the start time has passed.
  - Repeating an action that is already done returns the appointment unchanged.
- Notifications are saved for each side. Showing them in the app comes with B8, and nothing is sent by SMS or email.
- The DEMO DATA checks now count only the samples' own rows, so bookings made by tests don't upset them.
- 121 tests pass.
- Not in B4: requests that aren't answered within 24 hours and missed visits are handled by B5's timers.

### Phase B5: Simulated payments and timers ✅
- Simulated UPI, card, net banking, wallet and pay-later, including a simulated failure; refunds and receipts. Every payment is marked as simulated.
- Background jobs: expire requests a doctor has not answered in 24 hours, mark missed visits, send appointment reminders.

**Result:**
- Charging, failures and refunds came with booking (B4). B5 adds the patient's side, under `/api/patient/payments`:
  - `GET` lists the patient's payments, their family's visits included, newest first. They can be sorted oldest first or largest first, and filtered by method and status.
  - `q=` searches the doctor, booking code, payment reference and method, as the app's search box does.
  - Each page also carries the totals for every payment (paid, refunded, net and count) and the coming visits to be paid at the clinic.
  - `GET /{id}` is one payment's receipt: fee, platform fee, coupon and discount, amount, method, `SIM-` reference, and any refund. Every receipt says it is simulated.
  - Another patient's payment is `404`.
- Three timers run every minute on the server:
  - A request the doctor hasn't answered within 24 hours of booking, or by the time the visit starts, is cancelled. A paid one is refunded in full (simulated). The patient is asked to book another time, and the doctor is told.
  - A confirmed visit nobody marked complete within 24 hours after it ended is marked as missed, without a refund. Both sides are told.
  - The visit reminder the patient chose (for example, an hour before) appears as an in-app notification, once. It doesn't come again after the visit is moved, or when the booking was made after the reminder time.
  - Each change locks the appointment and checks it again first, so a timer and a doctor acting at the same moment can't both win.
  - A server that was asleep catches up on what it missed when it wakes. Render's free plan sleeps when nobody uses it, so changes can come a little late there.
  - The timers can be turned off with `MEDIEASE_TIMERS=false`. Tests run them by hand over their own doctors only.
- A doctor can no longer accept a request that has expired; it is refused with `409` and a message saying so. Declining it is still allowed.
- `GET /api/config` now includes `missedAfterHours` (24).
- The DEMO DATA ages like real data: its requests expire 24 hours after they were made, and its unfinished visits are marked missed a day after they end.
  - When it loads, a request still waiting keeps the age it had in the sample, so none expires at once, whatever the time of day.
- Nothing is sent by SMS or email; notifications are saved for the app.
- 132 tests pass.

### Phase B6: Patient data ✅
- Profile and family members.
- Medical records with file upload (type and size checks), shared only with the doctors the patient chooses.
- Health reminders, medicine schedules and the dose log.

**Result:**
- Profile and family, under `/api/patient`:
  - `GET` and `PUT /profile`. Every field is checked as the app's form checks it.
    - Phone numbers are written the app's way (+91 98765 43210), and repeated allergies or conditions are dropped.
    - The account's name, email and phone change with the profile.
  - `/family` lists, adds, edits and removes family members, at most 20. A removed member stays on past records and visits but can't be chosen for anything new.
- Edits can carry the version they were based on. An edit based on an older version is refused with `409`, so two tabs can't silently overwrite each other. This applies to the profile, family members, records, reminders and medicines.
- Medical records, under `/api/patient/records`:
  - A record can be added with or without a file. Records can be edited, deleted and filtered by family member, and a record's file can be replaced or removed.
  - Files can be PDF, PNG, JPEG or WebP.
    - Each file can be up to 10 MB, and each patient gets 50 MB in all.
    - The type is read from the file's first bytes, not from its name or what the browser says.
    - File names are cleaned, and the extension is made to match the type.
  - Downloads are sent as attachments, with headers that stop the browser running them as a page.
  - Files are kept in the PostgreSQL database, so no paid storage service is needed. The app does not encrypt them. This is a demo, so don't upload real medical documents.
- Sharing:
  - `PUT /{id}/shares` chooses which doctors may see a record. Only those doctors can list and open it, under `/api/doctor/records`, and removing a doctor takes effect at once.
  - `GET /{id}/access` shows the patient which doctor viewed or downloaded the record, and when.
  - Ready for booking (B4): a booking can share the records the patient picks with that doctor.
- Health reminders, under `/api/patient/reminders`:
  - Add, edit, delete, mark done and reopen. When a weekly, monthly or yearly reminder is done, it moves to its next date.
  - Each booked visit gets its own reminder. It moves, finishes or disappears with the booking, and a new follow-up date replaces the old one. This is ready for booking (B4) and follow-ups (B7) to call.
- Medicines, under `/api/patient/medicines`:
  - Schedules have dose times, week days, start and end dates, and can be paused.
  - `POST /from-prescription` turns a prescription into schedules: "1-0-1" becomes 08:00 and 21:00, and the course length sets the end date. Adding the same prescription twice is refused.
  - `GET /doses` lists a day's doses as taken, skipped, due or upcoming. `PUT` and `DELETE /{id}/doses/{date}/{time}` mark a dose or undo it, for days up to today.
  - `GET /adherence?days=` gives the share of due doses that were taken, over the last 1 to 90 days.
- Reminders are shown only in the app. Nothing is sent by SMS or email.
- 109 tests pass.

### Phase B7: Clinical ✅
- A doctor's patients, consultation notes (the private note is never shown to patients), prescriptions and follow-ups.
- A doctor's schedule, blocked dates and booking settings.

**Result:**
- Consultations, under `/api/doctor/consultations/{appointmentId}`:
  - `GET` gives the visit with its notes (private note included) and prescription.
  - `PUT /note` saves the chief complaint, vitals, observations, plan and private note. Vitals are checked (BP like 120/80).
  - `PUT /prescription` saves the diagnosis, up to 15 medicines, advice, tests and notes. It needs at least one medicine or one line of advice.
  - Only the doctor's own confirmed or completed visits can be written. Other doctors' visits are `404`, and visits in other states are refused.
  - Edits can carry the version they were based on, and an older one is refused with `409`, as in B6.
- The first prescription for a visit:
  - is dated today and added to the visit's timeline;
  - is filed in the patient's medical records, shared with that doctor only;
  - tells the patient with a notification.
  - Later edits keep the record in step.
- Follow-ups:
  - The doctor suggests one 1 to 365 days ahead, with the prescription or with `PUT /api/doctor/follow-ups/{appointmentId}`.
  - The patient gets a reminder on that day (B6), and a notification that links to booking it.
  - `GET /api/doctor/follow-ups?state=` lists them as upcoming, overdue, booked, or unset (recent completed visits with none suggested).
- A doctor's patients, under `/api/doctor/patients`:
  - Everyone the doctor has bookings with, family members as their own entries. Search by name, account holder, city, condition, reason or code.
  - Show all, those with a visit coming up, or family members only. Sort by last visit, name, number of visits or next visit, 12 to a page.
  - `GET /{patientId}?memberId=` gives one person's details, the rest of their household this doctor has seen, and every booking with its notes and prescription.
- `GET /api/doctor/prescriptions` searches the doctor's prescriptions by patient, diagnosis, medicine or code, between two dates, with counts for the last 30 days.
- For patients, under `/api/patient`:
  - `GET /prescriptions?memberId=` lists everyone's, the account holder's own (`self`) or one family member's.
  - `GET /visits/{appointmentId}/summary` shows the doctor's notes without the private note, the prescription and the follow-up.
- Hours and booking settings, `GET` and `PUT /api/doctor/schedule`:
  - Hours per day (up to 8 ranges a day), 15, 20 or 30 minute slots, days off, instant booking and whether new patients can book.
  - Every range is checked: valid times, end after start, room for one slot, and no overlaps.
  - Days off can be up to a year ahead. Past days are dropped and repeats removed.
  - Days off are shown as runs of days, each with the number of bookings still held on it. Taking days off doesn't cancel those bookings.
  - Free slots (B3) follow the new hours at once.
- Migration `V14` adds indexes for a doctor's prescriptions and for booked follow-ups.
- 161 tests pass.

### Phase B8: Notifications ✅
- In-app notifications, unread counts and mark as read, pushed live with Server-Sent Events.
- An email outbox that records what would be sent. Nothing is actually emailed.
- Forgotten-password reset with a one-time, short-lived link recorded in the outbox.

**Result:**
- Notifications, under `/api/notifications`, for every role:
  - `GET` lists the account's notifications, newest first, 20 at a time. It can show unread ones only or one type, and counts all, unread and each type, as the app's notifications page does.
  - `GET /unread-count` gives the bell's number.
  - Mark one as read or unread, mark all as read, remove one, or remove all. Each answers with the new unread count. Another account's notification is `404`.
- Live updates with `GET /api/notifications/stream` (Server-Sent Events):
  - A new notification appears in every open tab of the account, and the unread count follows reads and removals in other tabs.
  - Events are sent only after the change is saved, so a booking that fails sends nothing.
  - The stream ends when the access token runs out, telling the app to refresh it and connect again.
  - It ends with `signed-out` at once when the password is changed or reset, and within half a minute if the account is suspended. The app then refreshes the token and connects again, and goes to sign-in only if the refresh is refused.
  - Each account may have 5 streams (tabs) open; a sixth ends the oldest. A quiet stream gets a keep-alive every 25 seconds.
  - Streams are held in memory, which suits the single server this project deploys.
- Email outbox:
  - Nothing is emailed. Every email the server would send is recorded in the `email_outbox` table, in English and Hindi, and kept for 30 days.
  - One-time links are hidden in the stored copy, so reading the outbox can't take over an account. Admins can read it at `GET /api/admin/outbox`.
  - In local development the log also shows each email in full, so a reset link can be opened there.
- Forgotten password:
  - `POST /api/auth/forgot-password` gives the same answer whether or not an account uses the email, so it can't be used to find accounts.
  - For an active account, it records a link to the app's `/reset-password` page that works once, for 30 minutes. Each account gets at most 3 links an hour, and a new link ends the earlier ones.
  - Only a hash of the link's token is stored. The token sits after `#` in the link, which browsers never send to a server.
  - `POST /api/auth/reset-password` sets the new password and ends every sign-in of the account. Its access tokens and live streams are refused at once, not when they run out (fixed after B8). It also lifts a sign-in lock on the email. The account gets a notification and an email. It doesn't sign anyone in.
  - Changing the password in the app also records an email and a notification.
- 150 tests pass.

### Phase B9: Reviews and support ✅
- Reviews only after a completed visit, within 30 days, one per visit; doctor replies, helpful votes and moderation.
- Support tickets with a reference number.

**Result:**
- Public reviews, with no sign-in: `GET /api/doctors/{doctorId}/reviews` lists a doctor's published reviews, 5 at a time (at most 50), newest first or by highest or lowest rating. It also gives the rating, the review count and how many reviews have each star count. Reviews show the writer as a first name and initial, "Rohan M.", and never the patient's id or visit.
- A patient's reviews, under `/api/patient/reviews`:
  - `GET` lists the patient's reviews with the doctor and the visit. It also lists completed visits still waiting for a review, with the days left, how many visits are past the 30 days, and the patient's average rating.
  - `POST` reviews a completed visit, the patient's own or a family member's, up to 30 days after it. Each visit gets one review. A rating of 1 to 5 and 20 to 1000 characters are needed; a title and tags from the app's list are optional. Reviews from a visit are marked as verified.
  - `PUT /{reviewId}` edits a review, with an optional version that refuses a stale edit with `409`. A tag already on the review stays allowed even if the form no longer offers it, so older reviews with "Good listener" can be edited. `DELETE /{reviewId}` removes it, and the visit can then be reviewed again.
- Review lists go up to page 1000; a higher page is refused with `400`.
- The doctor's reviews, under `/api/doctor/reviews`: `GET` lists them 8 at a time, filtered by star count or "awaiting reply", with the counts and the reply rate. `PUT /{reviewId}/reply` sets the doctor's reply (5 to 600 characters); the patient is told the first time.
- Ratings: the doctor's rating and review count follow every published review as it is added, edited, deleted, hidden or shown again, in the same transaction, rounded to one decimal.
- A review with an email address, a phone number or a link is held as "flagged" instead of published, and the admins are told. Editing a published review to add one holds it too. It counts in no rating until an admin publishes it.
- Helpful votes: `POST /api/reviews/{reviewId}/helpful` counts once per account, for any signed-in user except the writer and the doctor reviewed. `GET /api/reviews/helpful?doctorId=` gives the reviews the user has voted for, so the app can show them as voted.
- Support, under `/api/support`:
  - `POST /tickets` (signed in) and `POST /guest-tickets` (no sign-in) send a message from the help page's contact form. Each gets a reference such as `TKT-7KQ2MX`, and the admins are told.
  - Each account may send 5 in 24 hours. Guests are counted by email address, among guest messages only, so a guest using someone's address cannot use up that person's own limit. Guests may also send 10 an hour from one client address. Past that the answer is `429` with `Retry-After`.
  - `GET /tickets` lists the account's own tickets, newest first.
- For the admin phase (B10), `ReviewModeration` publishes, holds, hides or deletes a review, keeping the rating in step, and `TicketDesk` moves a ticket to in progress or resolved. Both write to the activity log.
- Every review, reply, hold and ticket is written to the activity log.
- Migration `V17` adds the helpful-vote table and indexes for a patient's reviews and for ticket limits.
- 182 tests pass.

### Phase B10: Admin ✅
- Dashboard figures, users (suspend and reactivate), doctor approval, appointments, payments and refunds, review moderation, the activity log and CSV exports.

**Result:**
- Everything is under `/api/admin` and needs an admin sign-in; other roles get `403`. Lists take `q`, where every word must appear, plus their own filters, and pages count from 0, with at most 100 a page.
- Dashboard, `GET /stats`: totals for patients, doctors, appointments and simulated revenue, the last 30 days of visits, appointments by specialization, revenue for the last 8 weeks, sign-ups for the last 12 weeks, doctors waiting for approval and the latest activity. Days and weeks are India dates, and weeks start on Monday.
- Accounts, under `/users`:
  - List and view accounts, with their role and status.
  - `PATCH /{id}/status` suspends or reactivates an account. Suspending raises the account's token version, so it is signed out everywhere at once: its old sign-in gets `401`, and signing in again gets `403 suspended`. An admin cannot suspend their own account (`409 self`).
  - `POST /{id}/password-reset` records a reset link in the email outbox, as "forgot password" does. A suspended account is refused (`409 not-active`).
  - A suspended doctor's profile leaves the site. Reactivating the account brings it back only if the suspension took it off: a doctor an admin had deactivated, or whose status an admin changed while the account was suspended, keeps that status (migration `V19`).
- Patients, under `/patients`: list, view one with visit counts, family and latest appointments, and `PATCH /{id}/status` to activate or deactivate. Deactivating a patient suspends their account too.
- Doctors, under `/doctors`:
  - `POST` adds a doctor with a sign-in, waiting for approval unless `publish` is set. Instead of a password, an invite link valid for 7 days is recorded in the email outbox. An email already in use is refused with `409 email-taken`.
  - `PUT /{id}` edits the profile with the app's checks, and the version you loaded refuses a stale edit with `409`.
  - `PATCH /{id}/status` approves, deactivates or sends a doctor back to pending, and the doctor is told. Bookings already made are kept. A suspended account can't be approved (`409 not-active`).
- Specializations, under `/specializations`: list with doctor counts, add (the id is made from the English name, such as `sports-medicine`) and edit. Names must be unique. There is no delete; set `active` to false to hide one.
- Appointments, under `/appointments`:
  - List with search, dates, status, doctor, specialization and mode filters, with the total value of the matches.
  - `GET /{id}` views one with its history.
  - `POST /{id}/cancel` cancels with a reason. A paid booking is refunded in full.
  - `PATCH /{id}/status` accepts, rejects, cancels, completes or marks a visit as missed, with the same rules as for the doctor; a change that doesn't fit gets `409` with the reason.
  - The patient is told the change came from MediEase, and the doctor is told an admin made it.
- Payments, under `/payments`: list with search, dates, status and method filters and totals. Payments are simulated, and a refund only comes from cancelling the appointment.
- Reviews, under `/reviews`: list by status, doctor and rating; `PATCH /{id}/status` publishes, holds, hides or flags a review, and `DELETE /{id}` removes it. The doctor's rating follows, through B9's `ReviewModeration`.
- Support, under `/tickets`: list with open tickets first, and `PATCH /{id}/status` to move a ticket to in progress or resolved, through B9's `TicketDesk`. Support answers inside the app.
- Activity log, `GET /activity`: search, and filter by level, the actor's role and day, with counts per level.
- Reports, `GET /reports`: appointments and simulated revenue by day, doctor or specialization, for at most 366 days (the last 30 by default). By day, days with no appointments are listed too; the CSV leaves them out and ends with a Total row.
- CSV exports, `GET /activity/export`, `/appointments/export`, `/payments/export` and `/reports/export`: the list's filters, at most 10,000 rows, in UTF-8 with a byte-order mark so Excel opens it. A cell that starts like a formula is escaped. Every export is written to the activity log.
- No email is sent: invite and reset links are recorded in the outbox (B8). `GET /api/admin/outbox?kind=` takes `password-reset`, `password-changed` or `doctor-invite`.
- Every admin change is written to the activity log; a cancellation is a warning. Migration `V18` makes the activity log append-only: the database refuses to change, delete or truncate its rows, whoever asks. It also adds indexes for the admin lists.
- The sign-in and appointment code (B1 and B5) has the hooks the admin needs: `AccountAdmin` for account status, reset links and invites, which runs inside the admin's transaction, and the admin as a caller of `AppointmentService`.
- 14 admin API tests; 281 tests pass in all.

### Phase B11: Video consultation ✅
- Join only in the allowed window (from 10 minutes before), with a short-lived room token.
- The server relays the WebRTC connection setup between doctor and patient over a WebSocket.

**Result:**
- The room, at `GET /api/video-rooms/{appointmentId}`:
  - Only the visit's doctor and the patient account that booked it (also for a family member's visit) can see it. Anyone else gets `404`.
  - It shows the visit's mode and status, the room's state (`open`, `soon`, `over` or `closed`), when it opens and closes, who is on the other side, and whether they are connected.
  - It opens 10 minutes before the start and closes 15 minutes after the booked end, for confirmed video visits only. `/api/config` gives both numbers.
- Tickets, at `POST /api/video-rooms/{appointmentId}/tickets`:
  - While the room is open, this gives a ticket for the WebSocket. It works once, for 60 seconds, and an account holds 5 at most; a sixth drops the oldest. Tickets are held in memory and never stored.
  - Too early, too late, a pending or cancelled visit, or an in-person visit gets `409` `not-active` with a message saying why.
  - The ticket also comes with the STUN and TURN servers the browser should use.
- The WebSocket, at `/ws/video?ticket=…`:
  - Only the app's allowed origins may connect (`403` otherwise). A missing, used or expired ticket gets `401`. The ticket goes in the address because browsers can't send headers on a WebSocket. Since it works once and only briefly, an address left in a log is of no use.
  - The server sends `ready` first: which side you are, whether you give way when both sides send an offer at once (the patient does), who the other side is, whether it is connected, its microphone and camera, and when the room closes. Then `peer-joined` and `peer-left` (`left` or `lost`).
  - Each side sends `offer`, `answer`, `ice`, `media` (microphone and camera on or off), `chat` and `leave`. The server checks each message and its size, then passes it on to the other side. Chat messages are up to 500 characters and are never stored.
  - A message that can't be passed on gets an `error` with a code (`bad-message`, `peer-absent` or `chat-invalid`) and an English and Hindi message, and the connection stays open.
  - The server ends a connection with `end` and a reason:
    - `time-up`: the window closed.
    - `visit-changed`: the visit was cancelled or moved.
    - `signed-out`: the password was changed or the account suspended.
    - `replaced`: the same side joined from another tab or device.
    - `too-many-messages`: more than 100 in 10 seconds.
    - `not-responding`: three missed pings. A ping goes out every 25 seconds.
    - `shutdown`: the server is restarting.
  - A visit the doctor marks complete during the call keeps its room until the window closes.
- Sound and video go straight from browser to browser (WebRTC); the server only passes on the connection setup. The default STUN server is free and needs no key. A TURN server, for networks that block direct connections, can be set with `MEDIEASE_TURN_URL`, `MEDIEASE_TURN_USERNAME` and `MEDIEASE_TURN_CREDENTIAL`. Nothing paid is needed.
- Rooms are held in memory, which suits the single server this project deploys.
- 195 tests pass.

### Phase B12: MediAssist on the server ✅
- The same rule-based assistant and emergency guidance as the app, plus answers from the user's own data (next appointment, today's medicines).
- No diagnosis, no prescribing; a clear "not a doctor" notice. There is a plug-in point for a free or self-hosted AI later.

**Result:**
- Endpoints:
  - Signed in: `GET /api/assist/greeting?lang=` and `POST /api/assist/messages` (`{message, lang}`).
  - Guests: `GET /api/assist/guest/greeting` and `POST /api/assist/guest/messages`, with no sign-in.
  - The greeting gives the provider's id, the notice ("Informational helper, not a doctor" and the disclaimer), the welcome reply and the quick actions. A message gets one reply: intent, severity (`normal`, `caution` or `emergency`), paragraphs, bullets, buttons, follow-up chips and whether to show the disclaimer. It has the same shape as the app's `AssistantReply`.
  - Messages are 1–500 characters; `lang` is `en` or `hi`, and a message written in Devanagari is answered in Hindi. Messages are not stored or logged.
  - At most 20 messages a minute per account, or per client address for guests (`429` with `Retry-After`).
- The rules are the app's engine, ported word for word: safety first, then the how-to intents, symptom-to-specialist routing, personal facts and small talk.
  - The safety checks run in the service before any provider, so an emergency, a mention of self-harm, or a request to diagnose, prescribe or change treatment always gets the fixed safety reply. Emergency replies put the 112 and 108 call buttons first.
  - Six replies are worded for the server: the data is kept on the server, not in the browser (privacy, records), reset links are recorded rather than emailed (account help), the video call is live (video, doctor consultation), and demo accounts are listed by email only. The demo password is never sent; the reply points to the README.
- Personal facts come from the database, never guessed. An unknown fact sends the user to the right page instead of claiming there are none.
  - A patient: the next 4 visits that are pending or confirmed and not over, soonest first, and today's next dose of their own medicines.
  - A doctor: today's visits (not declined or cancelled) and the booking requests waiting for an answer.
  - An admin: the doctor profiles waiting for approval.
  - Everyone: unread notifications. Dates read "Today", "Tomorrow" or "Fri, 18 Dec" in the hospital's time zone; Hindi uses सुबह, दोपहर, शाम or रात instead of AM and PM.
- `AssistantProvider` is the plug-in point for a free or self-hosted model later; `RuleBasedAssistant` (`rule-based-v1`) is the only one, and no API key is needed.
- Parity with the app: `node scripts/assist-parity.mjs` runs the app's TypeScript engine over every chip and about 140 more messages, in both languages, for guests and each role with and without facts, and writes `backend/src/test/resources/assist/parity.json` (4,564 cases). `AssistParityTest` checks the server gives the same replies; the six reworded intents are compared on intent and severity only. Run the script again after changing either engine.
  - One known difference: for October in Hindi, Java's locale data writes "अक्तू॰" and the browser's writes "अक्टू॰". It appears only in a visit's date label.
- Tests cover the safety rules, words that must not trigger them ("collapse the sidebar", "booked by accident", "emergency contact"), routing ("heartburn" to gastroenterology, a child's rash to pediatrics, a child's toothache to dentistry), every chip leading to a real answer, the facts, validation, the limit, and that no reply contains the demo password.
- 220 tests pass.

### Phase B13: Connect the app and deploy
- The app's services call the API instead of localStorage, keeping the same screens.
- Deployment to Render and Neon, security headers, and updated README, FAQ and help text.
- Notes from earlier phases:
  - The app needs a `/reset-password` page that reads the token after `#token=`, removes it from the address bar, and sends it with the new password (B8). Deployments set `MEDIEASE_APP_URL` so the links point at the app.
  - Read the live stream with `fetch()`, since it needs the access token in a header, which `EventSource` can't send.
  - `POST /api/auth/change-password` answers `200` with a new access token, shaped like a sign-in but without a new cookie. Use it from then on, since the old one is refused with `signed-out`. A `409` `conflict` from it means the password was already changed, so nothing more is needed.
  - The video room page gets a ticket, opens `/ws/video` with it, and uses the ICE servers that come with it. It follows "perfect negotiation", using the `polite` flag from `ready`. Get a new ticket each time it reconnects. After an `end`, reconnect only for `not-responding` or `shutdown`, or for `signed-out` once the token is refreshed (B11). The join button uses `videoJoinEarlyMinutes` and `videoRoomOpenAfterMinutes` from `/api/config`.
  - The booking flow should show the server's `coupon` field error, since the prototype lets WELCOME50 apply to any booking. Send a new `Idempotency-Key` for each new booking, and the same one only when retrying it unchanged.
  - MediAssist (B12): a `RemoteAssistant` in the app calls `/api/assist` (the guest endpoints when signed out) and shows the server's notice, greeting and quick actions. The app no longer builds facts from localStorage. Its local engine stays only for when the API can't be reached. The app's own texts still say data stays in the browser (the FAQ's "runs entirely in your browser", the privacy and records answers), and its demo-accounts answer shows the demo password. Update them to match the server's wording.

**Progress** (B13 is pushed in steps):
- **B13.1, deploy groundwork ✅**
  - A [Dockerfile](../Dockerfile) builds the Angular app, packs it into the Spring Boot jar and runs it on a Java 21 runtime as a user without privileges, sized for a 512 MB instance.
  - [render.yaml](../render.yaml) is now one free Docker web service in Singapore, with a generated JWT secret, the production profile, DEMO DATA, and the liveness health check, which never wakes the database. The database is Neon's free PostgreSQL; the README has the steps.
  - Production links (password reset) default to `RENDER_EXTERNAL_URL`.
  - Security headers on every response:
    - Content-Security-Policy: scripts from this site only, plus the build's one inline stylesheet loader, allowed by its SHA-256 hash, which is read from `index.html` at start-up.
    - `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`.
    - `Referrer-Policy: strict-origin-when-cross-origin` and `Cross-Origin-Opener-Policy: same-origin`.
    - A Permissions-Policy allowing only the camera, microphone, location, clipboard and full screen.
  - Caching: build files named after their content (`main-…js`, `chunk-…js`, `media/`) are cached for a year as `immutable`. `index.html` and the app's routes get `no-cache`. A file from an older build is a plain 404, never the app's page.
  - Text responses (scripts, styles, JSON) are gzip-compressed; live updates are not.
  - CI: [image.yml](../.github/workflows/image.yml) builds the image and starts it as Render would (production profile, 512 MB, PostgreSQL 17). It then checks an app route, the headers, caching and compression of the bundle, the DEMO DATA, a demo sign-in, and that API docs are off.
- **B13.2, the app's API layer and sign-in through the server ✅**
  - Opt-in while B13 is under way: open the app with `?api=1` (remembered in that browser; `?api=0` goes back). At start-up the app asks `GET /api/config` and uses the server only if it answers. Otherwise it runs on its browser-only sample data, as before.
  - `ng serve` passes `/api` and `/ws` on to `http://localhost:8080` ([proxy.conf.json](../proxy.conf.json)), so the app and the API share one address, as they do when deployed.
  - An API client in [src/app/core/api/](../src/app/core/api/):
    - It uses `fetch`. Failures become the app's `ApiError`, with the server's code, its message in English and Hindi, and its field errors; `offline` when the server can't be reached.
    - The access token is kept in memory only. It is renewed through the refresh cookie 30 seconds before it expires, or once when the server refuses it, with one renewal at a time for every waiting request.
  - With the server, the app's data store is an empty in-memory cache of the server's answers. Nothing is saved to localStorage, and the browser-only sample data is neither loaded nor created.
  - Sign-in, registration, sign-out (in every open tab), change password, the welcome tour flag, and resuming the sign-in after a reload. The demo cards on the login page come from the server's demo accounts and are hidden when it has none.
  - Password reset with the server: the forgot-password page asks for a link, and a new `/reset-password` page reads the token after `#token=`, removes it from the address and sets the new password. Every sign-in of the account ends.
  - The server's field errors are shown on the register and reset forms.
  - Settings: with the server, the demo-data section says the data is kept on the server, and there is no reset button.
  - Checked in headless Chrome against the backend: 18 checks covering sign-in, reload, reset links, sign-out and the browser-only mode.
- **B13.2, reviews and support tickets through the server ✅**: the patient's and doctor's review pages, a profile's published reviews and helpful votes, and help-center tickets, signed in or as a guest.
- **B13.2, patient data, consultations and the doctor's hours through the server ✅**
  - Patient: the profile, family members, health records and reminders. Record files are uploaded to the server and downloaded when opened. Medicine schedules include marking a dose as taken and undoing it, and adding the medicines from a prescription.
  - Saves send back the version they read. A save over a newer one (from another tab) is refused, and the app reads the data again.
  - Doctor: a visit's notes and prescription, and follow-up dates, are saved on the server. The consult page reads them when it opens and shows the server's field errors on its forms. The record viewer downloads a patient's file when it is opened.
  - Doctor: the availability page reads and saves the weekly hours, slot length, days off and booking settings. It counts the bookings still on the saved days off.
  - The API calls were checked with the demo accounts against the backend: saves, version conflicts, field errors and dose marks.
  - Doctor: the prescriptions page waits for the server's list and offers a retry if it fails. The patient list and patient details take each person's age, gender and health details from `/api/doctor/patients`, family members included.
  - With the appointments read from the server (B13.4), the doctor's patient list, patient details and follow-ups, and the visits in the patient's records timeline, show the server's data. Saving the hours makes open pages read the free times again.
  - Checked in headless Chrome against the backend: the doctor's prescriptions, availability, patients, patient details and follow-ups pages, and the patient's timeline.
  - When the server answers again after it couldn't be reached, the family, records, reminders and prescriptions, the doctor's patients and saved hours, and the reviews and help tickets on the page are read again. Checked in headless Chrome by blocking the API and then letting it through, on 8 patient and doctor pages.
  - Your own reviews, and a doctor's own profile, show the helpful count without the Helpful button: `GET /api/reviews/helpful` also returns `ownReviewIds`, the reviews the account wrote. Checked in headless Chrome as the patient and as the doctor.
  - When a review edit is refused because the review was changed in another tab or device, the form shows the saved review and says so.
  - When the server has a TURN relay, the video help and FAQ say the call can go through a relay, which passes it on encrypted.
- **B13.3, the doctor catalogue through the server ✅**
  - Backend: `GET` and `PUT /api/doctor/profile`, the signed-in doctor's own profile with its approval status (readable while pending). Saving replaces the bio, fees, consultation types, languages, expertise, services and awards; text is trimmed and repeated list entries dropped. The video fee is required with video and removed without it.
  - Backend: the fee limit and fee sorting use the fee for the chosen consultation type, or the lowest fee the doctor offers, as the app's cards show. Cards and profiles list the 3 soonest free slots (`nextSlots`).
  - At start-up the app reads the specializations, hospitals and every active doctor from the server. `DbService.ready` waits for that first read, so the skeletons show until there is real data. The catalogue stays across sign-in and sign-out.
  - Search asks the server, with its total and pages. A page past the end shows the last page. The filter sheet's "Show N doctors" counts with the server. If the search fails, the page says so and offers to retry.
  - A doctor's profile page reads the profile, the month's free days and the chosen day's slots from the server, with loading states on the calendar and slot list. Times now too soon to book are shown as past. A doctor who isn't listed shows "Doctor not found".
  - The doctor's profile page saves through the server and shows its field errors. Awards may be up to 120 characters (the other list entries 60), as the sample awards are.
  - Checked in headless Chrome against the backend (search, pages, the filter count, a profile's days and slots, saving the doctor's profile and its errors) and without the server.
- **B13.4, booking, appointments and payments through the server ✅**
  - On sign-in, the patient's or doctor's appointments are read from the server, and the patient's payments too. The list pages read them again when opened. A detail page opened from a link reads that one appointment.
  - Booking: the wizard reads the doctor's free days and times from the server, with loading states, and accepts a time from the link before they arrive. A coupon is checked with the server's price; a first-booking coupon used again is refused when booking, and the wizard goes back to the review step with the coupon removed. Field errors from the server are shown on the details step.
  - A booking is sent with an `Idempotency-Key`. If the answer is lost, trying again sends the same key, and the server keeps one booking. A time booked by someone else meanwhile sends the patient back to the times, which are read again.
  - Moving a booking reads the times for that appointment, so its own time shows as free. Cancelling shows the server's refund, then reads the payments and reminders again. The doctor's accept, reject, complete and no-show go to the server; a refused action reads the appointment again.
  - With the server, admin actions on appointments stay in the browser until the admin phase.
  - Checked in headless Chrome against the backend (26 checks: sign-in, coupons, a lost answer, a taken time, reschedule, cancel, refusals and the doctor's actions) and without the server.
- **B13.5, notifications through the server, live ✅**
  - On sign-in, the notifications are read from the server and a live stream opens. A new notification, such as a booking's, shows in the bell without a reload.
  - Marking as read or unread, marking all, removing and clearing are shown at once and sent to the server. If the server refuses, the list is read again.
  - A change in another tab reaches this one through the stream's unread count. After a reconnect the list is read again, since missed events are not resent. A dropped stream retries after a growing wait of up to 30 seconds. A tab whose stream a newer tab took reconnects when shown again. Signing out closes the stream.
  - Without the server, notifications stay in the browser as before.
  - Checked in headless Chrome against the backend (14 checks: the first read, a live notification, another tab, each change, a refusal, a replaced stream and sign-out) and without the server. The dev server's proxy passes the stream on without holding it back.
- **B13.6, video visits through the server ✅**
  - A confirmed video visit is a real call between the patient and the doctor. Sound and video go straight between the browsers (WebRTC), and the server passes the connection setup and the chat. The device-check screen shows whether the other side is in the room, and the room's state is read from the server.
  - The side already in the room calls the other when they join. Mute and camera-off are shown to the other side, along with the strength of the connection, a voice light, and a note when the other side leaves or the link drops. A dropped connection tries again on its own until the room closes.
  - Chat goes only to the other side and is not stored. Joining from another tab or device moves the call there, and this tab says so. When the time is up or the visit changes, the app reads the appointment again.
  - The call is not recorded and nothing paid is used: free STUN, with an optional TURN server.
  - Without the server, the room is the simulation as before, with no requests.
  - Checked with two headless Chromes (patient and doctor, fake camera and microphone) against the backend, 26 checks: both join, the video and sound arrive, the voice light, chat both ways, mute and camera-off, a side leaving and coming back, another device taking the call, and ending it. Also checked without the server (10 checks).
- **B13.7, MediAssist through the server ✅**
  - With the server, MediAssist's answers come from the server's engine and use the account's own facts. The greeting and quick actions are read each time the chat opens and when the account or language changes; the built-in ones show until they arrive.
  - Emergency advice never depends on the server. The built-in safety rules run on every message, and their emergency answer is shown when the server's missed one, or when the server can't answer.
  - When the server can't be reached or fails, the built-in engine answers. Past the limit of 20 messages a minute, the chat shows the server's message.
  - What the server sends is checked first: plain text, known icons and buttons, and links inside the app only.
  - Chat history stays on the device, and the chat says the server doesn't keep messages. Without the server, MediAssist works in the browser as before.
  - Checked in headless Chrome against the backend, 27 checks: guest and patient, Hindi, the limit, an emergency while limited, the server unreachable or failing, a mixed answer cleaned, a missed emergency, and without the server.
- **B13, texts that are true with the server ✅**
  - Texts that say where data is kept or that the call is simulated have a server version, shown when the app runs on the server. These include sign-in and sign-up, the home page, booking and appointment notes, profile and family, the sidebar, the tour, help, the FAQs and MediAssist's built-in answers. Without the server, the texts are as before.
  - The server versions say the data is kept on a demo server and is not a secure records system, and that video calls are live and not recorded.
  - With a TURN relay set up (`MEDIEASE_TURN_URL`), `GET /api/config` says so (`videoRelay`), and the call page's note and the server's video FAQ say the call may go through the relay. The chat note in a call says the server passes messages on without saving them.
  - Checked in headless Chrome in both modes: the pages, a Hindi text, and MediAssist's built-in answers while the server can't answer.
- **B13, fixes from testing ✅**
  - The app's booking window is the server's: today and the next 29 days. A failed read of free days or times shows an error with Try again, on the booking page, the reschedule dialog and the doctor's profile, instead of loading forever.
  - The server accepts UPI IDs that are a mobile number. It counts a payment label's digits however they are written (separators, other spaces, full-width digits), and a UPI payment's label must be a UPI ID. When the server refuses a label, the app goes back to the payment step and marks the field.
  - Appointment lists read again when a notification about an appointment arrives, so the doctor's requests page updates without being reopened.
- **B13, when the server can't be reached ✅**
  - A call that doesn't reach the server (no network, or a proxy's or host's own error page) starts a check of `GET /api/config`. If that fails too, a bar at the top of every page says the server can't be reached and changes can't be saved, with Try again.
  - The server is checked again on its own, after a growing wait of up to 30 seconds, and at once when the browser is back online or the tab is shown again. When it answers, a toast says so; the appointments, any free times that failed, and the live notifications are read again.
  - A single failed call while the server answers shows no bar. Without the server, there is no bar and no check.
  - Checked in headless Chrome against the backend (17 checks: a single failure, the server unreachable, a host's 502 page, Try again, back on its own, free times read again, Hindi, browser-only mode).
  - Opening the app while the server it was set to use (`?api=1`) can't be reached, or answers with an error, no longer starts the browser-only demo, which would look like the user's own data. A page says the app is waiting for the server and checks again in the same way (Try again; on its own; when back online or shown again). Once the server answers, the app starts as usual, still signed in, on the page that was opened. "Use the demo in this browser instead" starts the demo for that visit only. A host's own page with no server at all (a 404) still means the browser-only demo. Checked in headless Chrome (28 checks: the waiting page with no demo data written, checked on its own and on Try again, opened signed in once the server is back, Hindi, a proxy's 502 page, the demo, the demo picked while a check hangs, a static host).
  - Two fixes from QA:
    - Once the server was chosen, any error but 404 from `GET /api/config` is waited out, such as a proxy's 403 or 429 page or a 408. Before, only 5xx was. An error in the server's own format, such as being busy, also means the server is there.
    - Signed in, the login and register pages go on to `returnUrl` when it is one of the user's own pages, otherwise to the dashboard. After the demo was used while the server was down, the next visit therefore lands where it was, not on the dashboard.
    - Checked in headless Chrome: 10 checks for the server's answers and 12 for the return page. The 28 earlier checks still pass.
- **B13, the admin specializations and reports pages through the server ✅**
  - Specializations: the cards, including hidden ones, and their doctor counts come from the server. Adding and editing save there, then the public catalogue is read again, so search filters show the change at once.
  - A name another specialization already has is refused under the name field, even when the page didn't know about it yet. Another field the server refuses shows its message under that field.
  - If someone else saved the specialization after it was opened, the editor says so and keeps the changes unsaved. "Load the latest" opens the current version.
  - Reports: the totals, the chart and the table by day, doctor or specialization come from the server for the chosen dates. The CSV export is the server's, too. A range the page already knows is wrong isn't sent.
  - Both pages show a placeholder while loading, and a notice with Try again when the read fails.
  - Checked in headless Chrome against the backend (42 checks: the server's lists and counts, add, the two kinds of taken name, an edit saved elsewhere, a field error, hiding, loading and failure, report totals and fees against the server, grouping, the export, empty and wrong ranges, browser-only mode).
- **B13, every page checked with the server ✅**
  - The admin menu's "pending doctors" count comes from the server. It is read again on each page and when the tab is shown again.
  - A headless Chrome sweep opened every guest, patient, doctor and admin page with the server, plus one page of each kind that needs an id: no failed calls, errors or loaders that never finish. Only settings, the server choice, the sign-in hint and the collapsed menu are kept in the browser.
- **B13, the rest of the admin area through the server ✅**
  - The dashboard, activity log, doctors, users, patients and appointments pages filter, search, sort and page on the server, and their counts are the server's. The lists show a placeholder while loading, and every page shows a notice with Try again when a read fails. The activity log's and the appointments' CSV exports come from the server.
  - Approving, verifying, deactivating and reactivating doctors, suspending accounts, and password resets go through the admin endpoints. A reset link, like a new doctor's link to choose a password, is recorded in the email outbox: no email is sent.
  - The doctor edit page saves with the version it was read at. A save after someone else's change is refused, keeps the typed changes and offers "Load the latest". Adding a doctor creates their login without a password.
  - Appointments: the status menu offers only the changes the server allows (accept or decline a request, cancel before the visit starts, mark it completed or missed once it's due), and a closed visit offers none. A refused change shows the server's reason. Cancelling refunds a paid visit in full (simulated) and says how much. The details drawer reads the visit with its history.
  - In the browser-only demo the pages work as before. Reactivating an account there brings back only a doctor the suspension took off the site, as the server does.
  - Checked in headless Chrome against the backend, and each page in browser-only mode too. Appointments alone: 29 checks (paging, every filter, the drawer, accept, a too-early "completed", cancel with refund, closed visits, the CSV file, failed reads and Try again).
- **B13, the server by default ✅**
  - The app uses the server whenever it answers `GET /api/config`, without `?api=1`. `?api=0` opens the browser-only demo instead and is remembered in that browser; `?api=1` goes back.
  - With no server (a static host, or `npm start` without the backend) the app still runs on its browser-only sample data.
  - The README says how to run the app with the backend, what goes through it, and how to start the demo data afresh.

**Each backend phase:** tests pass, then it is committed and pushed to `main`.

---

## Requirement coverage (spec section → phase)

| Spec section | Phase |
|---|---|
| §1 Free technology | 0 |
| §2 UI/UX design | 1, applied in every phase |
| §3 User roles | 4, 5, 8, 9 |
| §4 Homepage | 3 |
| §5 Doctor discovery | 6 |
| §6 Doctor profile | 6 |
| §7 Booking workflow | 7 |
| §8 MediAssist | 10 |
| §9 Onboarding tour | 10 |
| §10 Health records | 11 |
| §11 Family members | 5 (selected while booking in 7) |
| §12 Reminders | 11 (booking reminders created in 7) |
| §13 Online consultation | 12 |
| §14 Payment interface | 7 |
| §15 Reviews and ratings | 6 (view), 11 (submit) |
| §16 Nearby hospitals | 12 |
| §17 Language and accessibility | 2 (foundation), 13 |
| §18 Help and support | 13 |
| §19 Architecture | 0, 2 |
| §20 Functionality | every phase, verified in 14 |
| §22 Backend readiness | 2, 14 |

## Working rules
- Every phase ends with a working build and no broken routes. Each completed phase is committed and pushed to GitHub (`main` of github.com/ayushsaha56789-star/Doctor-Appointment).
- Data persists in localStorage. A "Reset demo data" option restores the samples.
- Everything simulated (payments, video, SMS and email, AI) says so on screen.
- No paid services, API keys or account sign-ups.
- Doctor photos: illustrated portraits generated locally (no stock-photo licences, work offline). Real photos can replace them later by adding files to `public/images/doctors/`.
