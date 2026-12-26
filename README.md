# MediEase – Smart Healthcare & Doctor Appointment Platform

MediEase is a doctor-appointment and healthcare management web app with three role experiences: **Patient**, **Doctor** and **Admin**.

The **frontend** (Angular) is complete. It runs entirely in the browser with sample data and `localStorage`, with no paid service and no API key. The **backend** (Spring Boot and PostgreSQL, in [backend/](backend/)) is done too. When it answers, every area of the app reads and saves through it (see [Run the app with the backend](#run-the-app-with-the-backend)). Without it, the app runs on its browser-only sample data as before. See [Backend](#backend).

## Run locally

Requirements: Node.js 22.22 or newer, or 24.15 or newer.

```bash
npm install
npm start          # http://localhost:4200
npm run build      # production build in dist/mediease
```

Only the map tiles (OpenStreetMap) need an internet connection. Everything else works offline.

### Run the app with the backend

The app uses the server whenever it answers:

1. Start the backend (see [Backend](#backend)): `cd backend && ./mvnw spring-boot:test-run`.
2. In another terminal, run `npm start`. It passes `/api` on to `http://localhost:8080`.
3. Open http://localhost:4200. To try the browser-only data instead, open http://localhost:4200/?api=0. The browser remembers that choice; http://localhost:4200/?api=1 goes back to the server.

These go through the server:
- signing in, registering, signing out and password reset;
- the doctor catalogue, reviews and support tickets;
- the patient's profile, family, records and reminders;
- the doctor's profile, consultation notes, prescriptions, follow-ups and hours;
- booking, appointments and payments (the payments are still simulated);
- notifications, which arrive live while the app is open (in the app only: no email or SMS is sent);
- video visits: a real call between the patient and the doctor, straight between the two browsers. It is not recorded, and the chat is not stored.
- MediAssist: answers from the server's rule-based engine, using the account's own visits and medicines. Messages are not stored on the server.
- the admin area: the dashboard, users, doctors, patients, appointments, specializations, reports and the activity log, with their CSV exports.

A reset link is not emailed: it is written to the backend's log.

If the server stops answering while the app is open (it restarts, or the connection drops), a bar at the top of the page says so: changes can't be saved until it's back. The app checks again on its own and reads the latest data when the server answers. If this browser was signed in to the server, or chose it with `?api=1`, and the server can't be reached when the app is opened, the app waits for it on a page of its own instead of showing the browser-only demo data, and opens as usual once it answers; that page can also start the demo for that visit. Any other browser opens on the demo data.

## Backend

The API server lives in [backend/](backend/). It was built in phases B1–B13, listed in [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md#backend-phases-b1b13) and explained in [docs/MediEase-Backend-Plan.pdf](docs/MediEase-Backend-Plan.pdf):

- **B1, foundation:** the database schema, error format, security, configuration and content endpoints, and the DEMO DATA loader.
- **B2, accounts and roles:** register, sign in, refresh, sign out, change password and the welcome tour flag. Patient, doctor and admin areas are separated, a suspended account is refused at once, and repeated wrong passwords lock the email for 15 minutes.
- **B3, doctors, hospitals and availability:** public search with the app's filters and sorting, doctor profiles, hospitals, and free slots worked out on the server from each doctor's hours, leave and bookings.
- **B4, appointments:** booking for yourself or family, in person or by video, with the price and coupons worked out on the server. Simulated payments and refunds, rescheduling and cancelling by the app's rules, and the doctor's accept, decline, complete and no-show. The database refuses two bookings for the same time.
- **B5, payments and timers:** the patient's payments with search, filters and totals, and a receipt for each. All payments are simulated. Timers expire requests a doctor hasn't answered in 24 hours, with a full refund, mark visits nobody completed as missed, and show visit reminders in the app.
- **B6, patient data:** profile and family members, and medical records with file upload. Files are checked by their content, and each record is shared only with the doctors the patient picks. Also health reminders, and medicine schedules with a dose log and adherence. Files are kept in the database. This is a demo, so don't upload real medical documents.
- **B7, clinical:** a doctor's patients with their history, consultation notes (the private note is never shown to patients), and prescriptions filed in the patient's records. Follow-ups come with a reminder and a link to book. Also the doctor's hours, days off and booking settings.
- **B8, notifications:** the notification list with unread counts, mark as read and remove, and live updates in every open tab (Server-Sent Events). Forgotten-password reset with a one-time link that lasts 30 minutes. No email is sent: each email is recorded in an outbox instead, with one-time links hidden.
- **B9, reviews and support:** reviews of completed visits, up to 30 days after, with doctor replies and helpful votes. A doctor's rating follows their published reviews. Reviews giving contact details or links are held for an admin. Support messages from the help page get a reference number, with or without signing in, and are limited to 5 a day per person.
- **B10, admin:** the dashboard, accounts (suspend and reactivate, password reset links), patients, doctors (add with an invite link, approve, edit), specializations, appointments (status changes, and cancelling with a full refund), payments, review moderation, support tickets, the activity log and reports, with CSV exports. The activity log can only be added to; the database refuses to change or delete it.
- **B11, video consultation:** a room for each confirmed video visit, open from 10 minutes before the start. The server passes the call's connection setup between doctor and patient over a WebSocket; sound and video go straight between the browsers. Nothing paid is needed.
- **B12, MediAssist on the server:** the app's rule-based assistant, for guests and signed-in users, with answers from the user's own appointments, medicines and counts. It never diagnoses or prescribes, and an emergency always gets the emergency numbers first. No AI service or API key is used.
- **B13, the app on the server:** every area of the app reads and saves through the API, which it uses whenever the server answers. The app and the API are packed into one image for a free Render service, with security headers and caching. Without a server the app still runs on its browser-only sample data.

Every push that changes `backend/` is built and tested by GitHub Actions ([.github/workflows/backend.yml](.github/workflows/backend.yml)). The deployable image is built and started in CI too, see [Deploy](#deploy-free-render-and-neon).

Requirements: Java 21. Nothing else: Maven comes with the project and the database is started for you.

```bash
cd backend
./mvnw spring-boot:test-run   # http://localhost:8080 with a throwaway PostgreSQL and the DEMO DATA
./mvnw verify                 # build and run all tests
```

- API docs: http://localhost:8080/swagger-ui.html
- `spring-boot:test-run` starts an embedded PostgreSQL 17 and loads the same sample data as the app, with dates moved to today. Everything is lost when it stops.
- To use your own PostgreSQL instead, copy `backend/.env.example` to `backend/.env`, set `DB_URL`, `DB_USERNAME` and `DB_PASSWORD`, and run `./mvnw spring-boot:run`. If PostgreSQL refuses the time zone at start-up (Windows reports India as `Asia/Calcutta`, a name newer PostgreSQL versions may not know), run `./mvnw spring-boot:run -Dspring-boot.run.jvmArguments=-Duser.timezone=UTC`.
- Production needs `SPRING_PROFILES_ACTIVE=prod` and `MEDIEASE_JWT_SECRET` (a random value of at least 32 characters). DEMO DATA is off in production unless `MEDIEASE_DEMO_DATA=true`.
- The demo accounts sign in with the password `Demo@123`, as in the app. Try it in Swagger UI: `POST /api/auth/login`, then press **Authorize** and paste the `accessToken`.

| Area | Choice |
|---|---|
| Framework | Java 21, Spring Boot 4.2 |
| Database | PostgreSQL 17, schema managed by Flyway |
| Security | Spring Security, 15-minute JWT access tokens, a rotating refresh token in an httpOnly cookie, BCrypt passwords |
| API docs | OpenAPI and Swagger UI |
| Tests | JUnit 5 and MockMvc on an embedded PostgreSQL (no Docker) |

Payments stay simulated on the server too. Every payment row is marked as simulated, and no payment gateway is connected.

## Deploy (free: Render and Neon)

One free [Render](https://render.com) web service builds the [Dockerfile](Dockerfile): the Angular app is packed into the server, so the app and the API share one address. The database is [Neon](https://neon.tech)'s free PostgreSQL. Neither asks for a card.

1. **Neon:** create a project with PostgreSQL 17 in **AWS Asia Pacific (Singapore)**. Under **Connect**, turn **Connection pooling** off, then note the host, database, user and password.
2. **Render:** choose **New → Blueprint** and pick this repository. Render reads [render.yaml](render.yaml) and asks for three values:

   | Variable | Value |
   |---|---|
   | `DB_URL` | `jdbc:postgresql://HOST/DATABASE?sslmode=require`, with Neon's host and database |
   | `DB_USERNAME` | the Neon user |
   | `DB_PASSWORD` | the Neon password |

   The rest is set for you: the production profile, a generated `MEDIEASE_JWT_SECRET`, and DEMO DATA, which loads once into the empty database.
3. The first deploy takes about 10 minutes. The app then opens at the service's address, for example `https://mediease-app.onrender.com`, and every push to `main` redeploys it.

Good to know:
- A free Render service sleeps after 15 minutes without visits, and the next visit waits about a minute for it to start. Neon sleeps after 5 idle minutes and wakes on the next query.
- Render's health check uses `/actuator/health/liveness`, which never touches the database, so it doesn't keep Neon awake.
- Password-reset links point at the service's own address. With your own domain, set `MEDIEASE_APP_URL`. Other optional settings, such as a TURN server for video calls, are in [backend/.env.example](backend/.env.example).
- Limits per visitor address (sign-in, registration, password resets, MediAssist and guest support requests) use the address Render's proxy adds to `X-Forwarded-For`, the rightmost entry. Entries the visitor sends are ignored. A visitor on IPv6 is counted by their /64 network, which a home line or a phone usually has to itself. The log shows the fewest entries a request has arrived with; if that number stays above 1, more than one proxy adds an entry, so set `MEDIEASE_PROXY_HOPS` to it.
- Every response has security headers:
  - a Content-Security-Policy that runs scripts from this site only;
  - no framing by other sites;
  - a strict Referrer-Policy;
  - a Permissions-Policy that allows only the camera and microphone (video visits), location (nearby hospitals) and the clipboard;
  - HSTS over HTTPS.
- Caching: files named after their content are cached for a year, and `index.html` is checked on every visit, so a new deploy shows at once.
- If you deployed the earlier static site (named `mediease`), delete it in Render once the new service works.
- [.github/workflows/image.yml](.github/workflows/image.yml) builds the same image on every push and starts it as Render does (production profile, 512 MB, a real PostgreSQL) before checking the app, its headers and a demo sign-in.

The deployed app keeps its data in the Neon database, so every visitor sees the same doctors, bookings and accounts. It is a demo: don't enter real medical details.

## Demo accounts

On the login page, use the **Log in as demo patient / doctor / admin** buttons, or sign in by hand:

| Role | Email | Password |
|---|---|---|
| Patient | `patient@mediease.demo` | `Demo@123` |
| Doctor | `doctor@mediease.demo` | `Demo@123` |
| Admin | `admin@mediease.demo` | `Demo@123` |

These are sample accounts. With the server they come from its DEMO DATA; in the browser-only demo (`?api=0`) they are stored in the browser. You can also register a new patient account, which is saved in the same place.

Sample appointments, reminders and notifications are dated relative to today, so there is always something upcoming to try.

## Reset demo data

With the server, the data is the server's: restart `./mvnw spring-boot:test-run` for a fresh copy. In the browser-only demo, go to **Settings → Reset demo data**. This restores every sample record (appointments, payments, records, reviews, tickets and so on). If you were signed in with an account you registered yourself, you are signed out, because that account is removed too. **Reset settings** on the same page only resets theme, language and accessibility preferences.

To start completely fresh, clear the site's `localStorage`. All keys start with `mediease:`.

## Features

**Everyone**
- Home page with doctor search, specialties, featured doctors, how it works and testimonials.
- Doctor search with filters (specialty, city, hospital, fee, rating, experience, language, gender, availability, consultation mode), sorting and pagination. Filters live in the URL, so a search can be shared.
- Doctor profiles with reviews, clinic details, fees and live slot availability.
- Nearby hospitals on an OpenStreetMap map, with distance from your location if you allow it.
- Help center: FAQ search, guides, contact form (creates a demo ticket; no email is sent) and emergency numbers.
- **MediAssist**, a rule-based helper that answers questions about the app and suggests which specialist to see. It does not diagnose, prescribe or replace a doctor, and it points to emergency services for urgent symptoms.
- Guided onboarding tour, available again from Help at any time.

**Patient**
- Dashboard with upcoming visits, reminders and quick actions.
- Booking in steps: patient (yourself or a family member), mode (in-person or video), date and slot, reason and symptoms, shared records, and simulated payment with a receipt.
- Appointments: details, timeline, reschedule and cancel (following the clinic's policy windows), add to calendar (.ics).
- Video consultation room: a real call with the backend; without it, a simulation with your own camera preview and no call placed.
- Family members, health records (upload, filter, share with a doctor), medicine and appointment reminders, payments history, reviews, notifications and profile.

**Doctor**
- Dashboard with today's schedule and charts of the last 30 days (per day, by consultation type, by status).
- Appointment requests (accept or decline), schedule, weekly availability and days off.
- Patient list and patient history, consultation notes and prescriptions (printable), follow-ups, reviews and public profile editing.

**Admin**
- Dashboard and reports with charts and CSV export.
- Manage doctors (add, edit, verify, suspend), patients, users, appointments and specialties.
- Activity log and notifications.

## What is simulated

Everything that would need a real service is clearly labelled as simulated in the app:

| Feature | In this prototype |
|---|---|
| Sign-in | Demo accounts and registrations stored in the browser. Not real authentication. |
| Payments | Simulated. No payment gateway is connected and no money moves. |
| Video calls | Without the backend: a simulated room with a local camera preview, and no call is placed. With the backend: a real call between the two browsers, not recorded. |
| SMS and email | Not sent. Notifications and reminders appear inside the app only. |
| MediAssist | Rules and a built-in knowledge base, in the browser or on the backend. No AI service, no API key. |
| Health records | Kept in this browser's `localStorage`. **Not** securely stored. Use sample files only. |

## Languages and accessibility

- English and Hindi (हिंदी) throughout, including dates, numbers and tab titles. Switch from the top bar or Settings.
- Light, dark and high-contrast themes, larger text sizes, reduced motion, and a **simple mode** with bigger controls and fewer distractions.
- Keyboard navigation, visible focus, skip link, screen-reader labels and live announcements, and layouts tested at 360 px, 768 px and 1280 px.

## Tech stack (all free and open source)

| Area | Choice |
|---|---|
| Framework | Angular 22 (standalone components, signals, zoneless), TypeScript |
| Styling | SCSS design tokens; light, dark and high-contrast themes |
| Icons | Lucide |
| Charts | Chart.js |
| Maps | Leaflet + OpenStreetMap (no API key) |
| Fonts | Inter, Plus Jakarta Sans, Noto Sans Devanagari (self-hosted) |
| Data | Mock data + localStorage |

## Project structure

```
src/app/
  core/        storage, i18n, settings, policies, title strategy
  models/      TypeScript interfaces for every entity
  mock-data/   sample data (generated relative to today)
  services/    domain services (the layer the backend will replace)
  guards/      route guards
  shared/      reusable UI components, pipes, directives
  layouts/     public, auth, patient, doctor and admin layouts (+ role routes)
  features/    feature pages
```

## Documentation

- [docs/MediEase-Project-Overview.pdf](docs/MediEase-Project-Overview.pdf): the whole project in plain language, with a summary of every build phase (22 pages).
- [docs/MediEase-User-Guide.pdf](docs/MediEase-User-Guide.pdf): step-by-step help for patients, doctors and admins, with screenshots (37 pages).
- [docs/MediEase-Backend-Plan.pdf](docs/MediEase-Backend-Plan.pdf): the backend plan and architecture, phase by phase.
- [docs/MediEase-Testing-Guide.pdf](docs/MediEase-Testing-Guide.pdf): step-by-step checks, by hand in a browser, that everything on the live site works, with a one-page checklist (13 pages).
- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): the phased build plan and its status.
- [docs/BACKEND_INTEGRATION.md](docs/BACKEND_INTEGRATION.md): notes for the backend team (endpoints, data models, what to replace).
