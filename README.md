# MediEase – Smart Healthcare & Doctor Appointment Platform

MediEase is a doctor-appointment and healthcare management web app with three role experiences: **Patient**, **Doctor** and **Admin**.

This repository is the **frontend** (Angular). It runs entirely in the browser with sample data and `localStorage`. There is no backend, no paid service and no API key. The backend comes in a later phase. See [docs/BACKEND_INTEGRATION.md](docs/BACKEND_INTEGRATION.md).

## Run locally

Requirements: Node.js 22.22 or newer, or 24.15 or newer.

```bash
npm install
npm start          # http://localhost:4200
npm run build      # production build in dist/mediease
```

Only the map tiles (OpenStreetMap) need an internet connection. Everything else works offline.

## Deploy to Render (free)

The repository includes [render.yaml](render.yaml). On [render.com](https://render.com) choose **New → Blueprint**, pick this repository and confirm. Render builds the app, serves it as a static site and redeploys on every push to `main`.

To set it up by hand instead, create a **Static Site** with:

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run build` |
| Publish directory | `dist/mediease/browser` |
| Environment variable | `NODE_VERSION` = `24.16.0` |
| Redirects/Rewrites | `/*` → `/index.html`, action **Rewrite** |

Data still lives in each visitor's browser, so every visitor gets their own copy of the demo data.

## Demo accounts

On the login page, use the **Log in as demo patient / doctor / admin** buttons, or sign in by hand:

| Role | Email | Password |
|---|---|---|
| Patient | `patient@mediease.demo` | `Demo@123` |
| Doctor | `doctor@mediease.demo` | `Demo@123` |
| Admin | `admin@mediease.demo` | `Demo@123` |

These are sample accounts stored in the browser. You can also register a new patient account. It is saved in `localStorage` too.

Sample appointments, reminders and notifications are dated relative to today, so there is always something upcoming to try.

## Reset demo data

Go to **Settings → Reset demo data**. This restores every sample record (appointments, payments, records, reviews, tickets and so on). If you were signed in with an account you registered yourself, you are signed out, because that account is removed too. **Reset settings** on the same page only resets theme, language and accessibility preferences.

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
- Video consultation room (simulated: uses your own camera preview, no call is placed).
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
| Video calls | Simulated room with a local camera preview. No call is placed. |
| SMS and email | Not sent. Notifications and reminders appear inside the app only. |
| MediAssist | Local rules and a built-in knowledge base. No AI service, no API key. |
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
- [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md): the phased build plan and its status.
- [docs/BACKEND_INTEGRATION.md](docs/BACKEND_INTEGRATION.md): notes for the backend team (endpoints, data models, what to replace).
