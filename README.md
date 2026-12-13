# IATI Data Quality Dashboard front end

A prototype frontend for a new IATI Dashboard, focused on publisher metrics and data quality assessment, integrating the "exploring the data" section of the existing Dashboard. Built with Nuxt 4 and the IATI Design System.

**Live demo:** https://iati.github.io/dashboard-frontend/

## What's in here

| Section | Route | Description |
|---|---|---|
| Overview | `/` | Aggregate publishing quality scores across availability, characteristics, and added-value fields |
| Country | `/countries/[code]` | Country-level breakdown of publisher coverage and comprehensiveness (e.g. `/countries/KE`) |
| Groups | `/groups/[type]` | Quality metrics by IATI publisher type (e.g. `/groups/10` for Government/Bilateral) |
| Publishers | `/publishers/[slug]` | Organisation-specific dashboards with scores, coverage, and spending charts (e.g. `/publishers/usaid`) |
| Exploring Data | `/exploring-data` | Raw aggregate statistics fetched live from the dashboard API |
| — Publishers | `/exploring-data/publishers` | Full list of IATI reporting organisations with filtering and sorting |
| — Publisher detail | `/exploring-data/publishers/[slug]` | Per-publisher breakdown: activities, files, budgets, validation |
| — Activities | `/exploring-data/activities` | Activity counts over time, by publisher type |
| — Files | `/exploring-data/files` | File sizes, counts, and distribution |
| — Versions | `/exploring-data/versions` | Publisher counts by IATI version |
| — Organisation files | `/exploring-data/organisation` | Share of publishers with an organisation file |
| — Booleans | `/exploring-data/booleans` | Boolean field value distributions |

## Tech stack

- **[Nuxt 4](https://nuxt.com/)** — Vue 3 framework, static site generation
- **[IATI Design System](https://github.com/IATI/iati-design-system)** — shared styles and components
- **[Bootstrap Vue Next](https://bootstrap-vue-next.github.io/)** — layout and UI components
- **[Chart.js](https://www.chartjs.org/) + [vue-chartjs](https://vue-chartjs.org/)** — time-series and bar charts
- **[@nuxtjs/i18n](https://i18n.nuxtjs.org/)** — English and French translations
- **[PapaParse](https://www.papaparse.com/)** — CSV parsing for flat-file data

Data is fetched at runtime from flat files and JSON stats endpoints on `dashboard.iatistandard.org`.

## Getting started

```bash
cd frontend
npm install
npm run dev
```

The dev server runs at `http://localhost:3000`.

> **Note:** Data on the Exploring Data pages is fetched from `dashboard.iatistandard.org`, which does not currently send CORS headers. To work around this in local development, create a `.env` file with:
> ```
> NUXT_PUBLIC_DASHBOARD_BASE=https://black-math-8c4c.dashboard-cors-proxy.workers.dev
> ```
> This routes requests through a Cloudflare Worker CORS proxy. Without this file, client-side data fetches will fail (page refreshes still work because Nuxt fetches server-side). The same proxy is used automatically in the production build.

## Building and previewing

```bash
npm run generate   # builds static site to .output/public/
npm run preview    # serves the built site locally
```

## Deployment

The site deploys automatically to GitHub Pages on push to `main` via the workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

The build sets `NUXT_APP_BASE_URL=/iati-dashboard-frontend/` for the GitHub Pages sub-path and uses a Cloudflare Worker (`black-math-8c4c.dashboard-cors-proxy.workers.dev`) as a CORS proxy for `dashboard.iatistandard.org` so that publisher detail pages can fetch data client-side. This proxy can be replaced with a direct URL once CORS headers are added to the dashboard server.

Dynamic publisher routes (`/exploring-data/publishers/[slug]`) are handled by a `404.html` SPA fallback generated at build time.

## Adjusted figures

Some changes to the tests were agreed or proposed during the consultation
before the Dashboard API applied them. Where `NUXT_PUBLIC_ADJUSTED_BASE` is
set, each organisation page also reads `<base>/<publisher>.json` and lays its
figures over the API's: four indicators (country strategies, country budgets,
organisation identifiers and traceability), the count of files with Validator
errors, document tests assessed at different hierarchy levels, and the ratings
that follow from them. The files come from
[iati-dashboard-adjustments](https://github.com/emergentally/iati-dashboard-adjustments).
With the setting empty, the site shows the API's own figures.

### Removing them

Once the Dashboard API applies these changes itself:

1. Remove `NUXT_PUBLIC_ADJUSTED_BASE` from each deployment, including
   `.github/workflows/deploy.yml`. This alone switches the adjusted figures
   off.
2. Remove the code, all of which has "adjusted" in its name: `adjustedBase` in
   `nuxt.config.ts`, the fetch in `usePublisher.js`, `withAdjustedFigures` and
   the `adjusted…` flags in `adaptPublisher.js`, the two notes and the download
   date label on the organisation page, and the `orgCompAdjusted`,
   `orgCompAdjustedCalculated`, `orgCompAdjustedDownloaded` and
   `availAdjusted` strings.
3. Delete the `orgCompSourceAllActivities` sentence, which says traceability
   and organisation identifiers are assessed against all activities. It is
   hidden while figures are adjusted and is wrong once the API applies the
   agreed rules.
4. Check that the API publishes `hierarchy_exclusions_by_test`, the hierarchy
   levels a single test is left out at, in the shape the adjusted files use.
   The organisation page reads it to say which level each test is assessed
   at. Without it, each test shows its indicator's levels.
5. Check that the API publishes `not_assessed`, the reason each test without a
   result has none, in the shape the adjusted files use. The reasons shown
   beside those tests (`orgNotAssessed.*`) come from there, and disappear
   without it.
6. Decide where the list of Validator rules comes from. The Availability
   detail reads `validator_rules.json` from the adjusted figures
   (`useValidatorRules.js`), to show which rules are kept as errors and which
   are no longer counted. Either have the Dashboard publish that list and
   point the composable at it, or remove the `rules` section from
   `dimensionDetail` in the indicator text files, along with the composable.

## Country pages

A country page (`/countries/<code>`) lists the publishers with spending in one
recipient country, with their assessments, sorted and weighted by their
average yearly spending over five years, in IATI data or in the OECD CRS. It
reads three files and has no data of its own:

- `<NUXT_PUBLIC_COUNTRY_BASE>/countries/<code>.json`: the country's spending
  by publisher, from the
  [coverage pipeline](https://github.com/IATI/dashboard-coverage).
- `<NUXT_PUBLIC_COUNTRY_BASE>/countries/index.json`: the list of countries.
- `<NUXT_PUBLIC_ADJUSTED_BASE>/assessments.json`: each publisher's overall
  assessment and its assessment on each dimension. Without it the page shows
  spending and no assessments. When the adjusted figures are removed, the page
  needs these assessments from the Dashboard instead
  (`useCountrySpending.js`).

The tables are worked out in `app/utils/countryPublishers.js`.

## Internationalisation

Translation strings live in [`i18n/locales/en.json`](i18n/locales/en.json) and [`i18n/locales/fr.json`](i18n/locales/fr.json). The language switcher is in the site header.
