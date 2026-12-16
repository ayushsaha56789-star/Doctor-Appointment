# MediEase – Smart Healthcare & Doctor Appointment Platform

MediEase is a doctor-appointment and healthcare management web app with three role experiences: **Patient**, **Doctor** and **Admin**.

This repository is the **frontend** (Angular). It runs entirely in the browser with sample data and `localStorage`. There is no backend, no paid service and no API key. The backend comes in a later phase.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm start          # http://localhost:4200
npm run build      # production build in dist/mediease
```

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
  core/        storage, i18n, settings, API layer
  models/      TypeScript interfaces
  mock-data/   sample data
  services/    domain services
  guards/      route guards
  shared/      reusable UI components, pipes, directives
  layouts/     public, auth, patient, doctor and admin layouts (+ role routes)
  features/    feature pages
```

## Build progress

The app is built in phases. See [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) for the full plan and status.
