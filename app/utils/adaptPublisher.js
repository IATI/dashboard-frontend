// Adapter over the dashboard's /api/reporting-orgs/{slug}.json?show_stats=1 payload.
//
// That payload is ~300KB of raw counts with names and shapes that follow the
// dashboard's internals rather than our methodology. Everything in the app reads
// the normalised output of this module instead, so when the API changes only
// this file has to change.
//
// Pure functions, no fetching: pass in the raw payload, get plain objects back.

// stats.timelag is a display string; map it onto the methodology's enum values.
const TIMELAG_TO_VALUE = {
  'one month':          'one_month',
  'a quarter':          'one_quarter',
  'six months':         'six_months',
  'one year':           'one_year',
  'more than one year': 'more_than_one_year',
}

// stats.frequency_old.frequency, mapped onto the methodology's enum values.
const FREQUENCY_TO_VALUE = {
  'monthly':          'monthly',
  'quarterly':        'quarterly',
  'six-monthly':      'six_monthly',
  'annual':           'annually',
  'less than annual': 'less_than_annual',
}

/**
 * The API scores timelag and frequency as a 0-4 ordinal. Everything downstream
 * works in named values — the methodology thresholds, the displayed value, the
 * star tooltips — so an index comes back as 'one_quarter' rather than a bare 3.
 */
const ORDINAL_VALUE = {
  timelag:   ['more_than_one_year', 'one_year', 'six_months', 'one_quarter', 'one_month'],
  frequency: ['less_than_annual', 'annually', 'six_monthly', 'quarterly', 'monthly'],
}

// The API's component ids differ from the methodology file's; map them once
// here rather than renaming either side.
const COMPONENT_ID = {
  basic: 'basic_fields',
  advanced: 'advanced_fields',
  financials: 'financial_fields',
  organisation: 'organisation_fields',
  timelag: 'timeliness',
  no_critical: 'no_critical_errors',
  no_error: 'no_errors',
}

// Values arrive on three different scales: ratios for coverage and the
// comprehensiveness components, a plain count for disaggregation, and a band
// number (0-3) for timelag and frequency, whose readable value is an enum.
const AS_PERCENT = new Set(['coverage', 'basic', 'advanced', 'financials', 'organisation'])

/**
 * The share of files with an error, as a whole percentage.
 *
 * The API sends `no_error` as the share of files WITHOUT an error, from 0 to 1.
 * Rounded up, so that a publisher with any file in error never shows 0%.
 */
function percentOfFilesWithError(shareWithoutError) {
  // Trimmed before rounding up, because (1 - 0.7) * 100 is 30.000000000000004.
  const percent = Number(((1 - shareWithoutError) * 100).toFixed(6))
  return Math.ceil(percent)
}

/**
 * The scored assessment, from stats.assessment_new.
 *
 * The API bands every component and dimension, so the thresholds and the
 * aggregation rules live there rather than being reimplemented here.
 */
function adaptAssessment(stats) {
  const raw = stats.assessment_new
  if (!raw?.dimensions) return null

  const dimensions = {}
  for (const [dimId, dim] of Object.entries(raw.dimensions)) {
    // A dimension the API could not score at all comes through as null (e.g.
    // coverage, for a publisher with no spending figures to compare against).
    if (!dim) continue

    const components = {}
    for (const [rawId, comp] of Object.entries(dim.components ?? {})) {
      const id = COMPONENT_ID[rawId] ?? rawId
      const scale = ORDINAL_VALUE[rawId]

      // Checked before any arithmetic: `null * 100` is 0 in JavaScript, so a
      // component the API could not measure would otherwise become a real 0
      // here and render as "0%  Needs improvement" beside "No tests available".
      if (comp.value === null || comp.value === undefined) continue
      // Band the exact value but display it rounded: 98.51% shows as "99%",
      // and banding the rounded figure would hand it the 99% star it has not
      // earned.
      const exact = scale ? (scale[comp.value] ?? null)
        : AS_PERCENT.has(rawId) ? comp.value * 100
        : rawId === 'no_error' && typeof comp.value === 'number' ? percentOfFilesWithError(comp.value)
        : comp.value
      components[id] = {
        value: AS_PERCENT.has(rawId) ? Math.round(exact) : exact,
        category: comp.category ?? null,
      }
    }

    // Nothing measurable in the whole dimension — leave it out rather than
    // showing an empty panel with a band on it.
    if (!Object.keys(components).length) continue

    dimensions[dimId] = { category: dim.category ?? null, components }
  }

  return { overall: { category: raw.overall?.category ?? null }, dimensions }
}

/** Coverage and disaggregation, from stats.coverage_dict_from_external_repo. */
function adaptCoverageFromStats(stats) {
  const raw = stats.coverage_dict_from_external_repo
  if (!raw?.coverage) return null
  const c = raw.coverage
  const d = raw.disaggregation ?? {}

  // Whether this publisher has anything to be compared against. A publisher
  // with no reference reports `coverage: 0` under `no_reference: true`, and
  // that 0 is an absence of a measurement rather than a measured zero — taking
  // it as a score would mark down the ~500 publishers who appear in no
  // register.
  const hasReference = c.no_reference !== true && c.coverage != null

  // The spending figure the ratio was computed from, so the three numbers on
  // the panel agree. Coverage is gross — disbursements plus expenditure — for
  // every reference source; the net figure is published alongside it and is
  // only a fallback for an entity missing the gross one.
  const spendingUsd = c.iati_spending_usd ?? c.iati_net_spending_usd ?? null

  const reference = adaptReferenceYear(c.reference_year)

  return {
    hasReference,
    coveragePercent:   hasReference && c.coverage != null ? Math.round(c.coverage * 100) : null,
    coverageBasis:     c.coverage_basis ?? null,
    iatiSpendingUsd:   spendingUsd,
    referenceValueUsd: c.reference_value_usd ?? null,
    referenceCurrency: c.reference_currency ?? null,
    // The same two figures before conversion.
    //
    // iati_currency is NOT the publisher's reporting currency. CDFD, which
    // dashboard-coverage counts IATI spending from, exposes only value_usd and
    // value_eur — value_gbp returns "Invalid aggregate" — so it is whichever of
    // those two was used. A Dutch charity's EUR reference matches one of them
    // and is compared natively; a UK charity's GBP reference cannot be, so its
    // £362.6m is converted to $469.2m and compared against a USD total.
    //
    // Where the pair is EUR, the USD conversion differs from the chart's: the
    // coverage dataset applies one rate for the reference period while CDFD
    // converts each transaction at its own date. Oxfam Novib is 124,905,528 EUR
    // either way, $146.8m at 1.175 against $139.3m at CDFD's dated rates.
    iatiSpending:      c.iati_spending ?? null,
    iatiCurrency:      c.iati_currency ?? null,
    referenceValue:    c.reference_value ?? null,
    referenceSource:   c.reference_source ?? null,
    referenceEntity:   c.reference_entity ?? null,
    referenceEntityId: c.reference_entity_id ?? null,
    referenceYear:     reference.year,
    referencePeriodEnd: reference.periodEnd,
    publishersSharingReference: c.publishers_sharing_reference ?? null,
    quartersPerYear: d.quarters_per_year ?? null,
    quartersByYear:  d.quarters_by_year ?? null,
    totalQuarters:   d.total_quarters ?? null,
    yearsReporting:  d.years_reporting ?? null,
  }
}

/**
 * A { 'YYYY-MM': n } series over the given months, in the order given.
 * The series omits months with no activity, so those are filled with zero.
 */
function seriesOverMonths(series, months) {
  return Object.fromEntries((months ?? []).map(month => [month, series?.[month] ?? 0]))
}

/**
 * Files that failed to download, out of all files the publisher has registered.
 * Returns null when the key is absent, so the panel can leave it unstated
 * rather than claiming zero failures.
 */
function adaptDownloadsByType(byType) {
  if (!byType || typeof byType !== 'object') return null
  const entries = Object.entries(byType).filter(([, n]) => typeof n === 'number')
  if (!entries.length) return null

  const files  = entries.reduce((sum, [, n]) => sum + n, 0)
  const failed = entries.filter(([type]) => type !== 'null').reduce((sum, [, n]) => sum + n, 0)

  return {
    files,
    failed,
    // Reasons, worst first, for the tooltip — e.g. { http_non_200: 130 }.
    byType: Object.fromEntries(entries.filter(([type]) => type !== 'null').sort((a, b) => b[1] - a[1])),
  }
}

/**
 * reference_year is not always a year. The charity registers report the end of
 * each organisation's own accounting period — "2025-03-31T00:00:00" for Oxfam
 * GB — because those periods do not line up with calendar years. Keep both: the
 * year for the inline label, the exact date for the detail panel.
 */
function adaptReferenceYear(value) {
  if (value === null || value === undefined) return { year: null, periodEnd: null }
  if (typeof value === 'number') return { year: value, periodEnd: null }

  const text = String(value)
  if (/^\d{4}$/.test(text)) return { year: Number(text), periodEnd: null }

  // Read off the string rather than through Date. "2025-03-31T00:00:00" carries
  // no timezone, so parsing it lands in local time and converting back to UTC
  // moves it a day in any zone ahead of UTC — 31 March became 30 March here.
  // It is a calendar date, not an instant, so keep it as one.
  const date = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (date) {
    const [, year, month, day] = date
    return { year: Number(year), periodEnd: `${year}-${month}-${day}` }
  }
  return { year: null, periodEnd: null }
}

/** The most recent "YYYY-MM" key in an update series, or null if it is empty. */
function latestMonth(series) {
  const months = Object.keys(series ?? {}).filter(k => /^\d{4}-\d{2}$/.test(k))
  return months.length ? months.sort().at(-1) : null
}

/** Identity fields for the page header. */
function adaptIdentity(raw) {
  return {
    shortName:        raw.short_name ?? null,
    name:             raw.human_readable_name ?? null,
    iatiIdentifier:   raw.organisation_identifier ?? null,
    organisationType: raw.organisation_type ?? null,
    datasetCount:     raw.dataset_count ?? null,
    website:          raw.website ?? null,
  }
}

// An indicator id's leading section number is the component it belongs to, so
// no separate mapping table is needed: '2.4_title' is a basic field.
const COMPONENT_BY_SECTION = {
  1: 'organisation_fields',
  2: 'basic_fields',
  3: 'financial_fields',
  4: 'advanced_fields',
}

/** '4.8.7_performance_and_evaluation' -> 'Performance and evaluation' */
function humaniseGroupId(groupId) {
  const words = groupId.replace(/^[\d.]+_/, '').replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * Orders indicators by their number, section by section.
 *
 * Comparing the ids as strings put 2.10 before 2.2, because "2.1" sorts before
 * "2.2" one character at a time. Array.prototype.sort is stable and this
 * compares only the number, so the checks within one indicator stay in the
 * order the API listed them — sorting those by name once put the organisation
 * budget's checks in the order one / three / two.
 */
function byIndicatorNumber(a, b) {
  const parts = id => String(id).split('_')[0].split('.').map(Number)
  const x = parts(a.groupId), y = parts(b.groupId)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? -1) - (y[i] ?? -1)
    if (d) return Number.isNaN(d) ? String(a.groupId).localeCompare(String(b.groupId)) : d
  }
  return 0
}

/** The shared parts of a row, however the check was measured. */
function testGroupMeta(groupId) {
  return {
    groupId,
    group: humaniseGroupId(groupId),
    component: COMPONENT_BY_SECTION[Number(groupId.split('.')[0])] ?? null,
  }
}

/**
 * The Gherkin checks, counted pass / fail / not-applicable per activity.
 *
 * Read from gherkin_tests_hierarchy_exclusions, which respects the exclusions a
 * publisher has agreed — FCDO is not assessed on aid type for its hierarchy 1
 * activities, for instance. Plain gherkin_tests, which ignores those, is the
 * fallback for a publisher the exclusions variant is missing.
 *
 * Shape is { "<group id>": { "<test name>": { None, True, False } } }, and the
 * denominator is True + False. `None` holds everything the check was not
 * scored against: a publisher's non-current activities, and the current ones
 * the check does not apply to. So FCDO's title check counts 5,832 — its
 * current activities exactly — out of 25,386 in total, and its aid type check
 * counts 5,149 of those, the rest being excluded at hierarchy 1.
 *
 * 3.3 and 4.7 appear here as empty objects and are skipped;
 * comprehensiveness_new_non_gherkin holds their real figures.
 *
 * For a publisher with more than one hierarchy level, each activity check also
 * carries `byLevel`: the same counts for each level, from stats.by_hierarchy. Those
 * counts ignore the agreed exclusions, so an excluded level is marked
 * `assessed: false` and its counts left out. A level is excluded for the whole
 * indicator, or for single checks where stats.hierarchy_exclusions_by_test
 * says so.
 */
function gherkinRows(stats) {
  const rows = []
  const groups = stats.gherkin_tests_hierarchy_exclusions ?? stats.gherkin_tests ?? {}
  const nonGherkin = stats.comprehensiveness_new_non_gherkin ?? {}
  const byHierarchy = stats.by_hierarchy ?? {}
  const levels = Object.keys(byHierarchy).sort()
  const exclusions = stats.hierarchy_exclusions ?? {}
  const exclusionsByTest = stats.hierarchy_exclusions_by_test ?? {}

  for (const [groupId, tests] of Object.entries(groups)) {
    // Not a check — it reports how many activities count as current
    if (groupId === 'current_data') continue
    if (groupId in nonGherkin) continue
    const meta = testGroupMeta(groupId)
    // Organisation fields are about the organisation file, which has no
    // hierarchy.
    const assessedByLevel = levels.length > 1 && meta.component !== 'organisation_fields'

    for (const [name, counts] of Object.entries(tests ?? {})) {
      const passed = counts?.True ?? 0
      const failed = counts?.False ?? 0
      const denominator = passed + failed
      rows.push({
        ...meta,
        id: `${groupId}::${name}`,
        name,
        notApplicable: counts?.None ?? 0,
        numerator: passed,
        denominator,
        value: denominator ? Math.round((100 * passed) / denominator) : null,
        byLevel: assessedByLevel
          ? levels.map(level => levelCounts(
            level,
            byHierarchy[level]?.gherkin_tests?.[groupId]?.[name],
            excludedLevels(exclusionsByTest[groupId]?.[name] ?? exclusions[groupId]).includes(level),
          ))
          : [],
      })
    }
  }
  return rows
}

/**
 * The hierarchy levels an indicator is not assessed at, from one value of
 * stats.hierarchy_exclusions: "1", or "2;3" for more than one level.
 */
function excludedLevels(value) {
  return String(value ?? '').split(';').map(level => level.trim()).filter(Boolean)
}

/** One check's pass count and number assessed at one hierarchy level. */
function levelCounts(level, counts, excluded) {
  const passed = counts?.True ?? 0
  const denominator = passed + (counts?.False ?? 0)
  const assessed = !excluded && denominator > 0
  return {
    level,
    assessed,
    numerator: assessed ? passed : null,
    denominator: assessed ? denominator : null,
  }
}

/**
 * The checks that are not expressed as Gherkin scenarios, from
 * stats.comprehensiveness_new_non_gherkin.
 *
 * Four indicators are calculated this way rather than activity by activity:
 * 1.5 country strategy or MoU, 1.8 country budgets, 3.3 traceability and
 * 4.7 organisation identifiers. They slot into the same components as the rest,
 * by the same section numbering in their ids.
 *
 * Shape is { "<group id>": { "<Test name>": <ratio|null> } } — a proportion
 * already, not a pass / fail count, so there is no denominator to show. `ratio`
 * marks them so the expanded row does not offer a meaningless "0.68 of 1".
 *
 * A null ratio is the API saying the check does not apply to this publisher,
 * which is how an organisation type that is only assessed for traceability in
 * one direction comes through: the World Bank reports downward traceability and
 * null upward. Those are given a zero denominator, the same as a Gherkin check
 * with nothing to assess, which keeps them out of the indicator's average
 * rather than counting as a failure.
 *
 * `reason` says why a check has no result, where stats.not_assessed gives one.
 */
function nonGherkinRows(stats) {
  const rows = []
  for (const [groupId, tests] of Object.entries(stats.comprehensiveness_new_non_gherkin ?? {})) {
    const meta = testGroupMeta(groupId)

    for (const [name, ratio] of Object.entries(tests ?? {})) {
      const measured = typeof ratio === 'number' && Number.isFinite(ratio)
      rows.push({
        ...meta,
        id: `${groupId}::${name}`,
        name,
        ratio: true,
        reason: stats.not_assessed?.[groupId]?.[name] ?? null,
        notApplicable: 0,
        numerator: measured ? ratio : 0,
        denominator: measured ? 1 : 0,
        value: measured ? Math.round(100 * ratio) : null,
      })
    }
  }
  return rows
}

/**
 * How many of a publisher's activities count as current.
 *
 * Every activity-level check is scored against these rather than against the
 * whole set, so this is the denominator behind the comprehensiveness figures —
 * FCDO is assessed on 5,832 of its 25,386 activities. Read from the same
 * property the checks come from, so the two always agree.
 */
function adaptCurrentActivities(stats) {
  const groups = stats.gherkin_tests_hierarchy_exclusions ?? stats.gherkin_tests ?? {}
  const counts = Object.values(groups.current_data ?? {})[0]
  return counts?.True ?? null
}

function adaptTests(stats) {
  return [...gherkinRows(stats), ...nonGherkinRows(stats)].sort(byIndicatorNumber)
}

/** The parts of `stats` we actually use, renamed and typed consistently. */
function adaptStats(stats) {
  // The twelve months before the current one, which is the window frequency
  // and time lag are assessed over.
  const assessedMonths = stats.frequency_old?.previous_months
  return {
    activityCount:             stats.activities ?? null,
    // Identifiers used by more than one activity, counted across ALL of this
    // publisher's files. The Validator's own uniqueness rule (1.1.2) only looks
    // within a single document, so a duplicate split across two files passes
    // there and shows up only here.
    duplicateIdentifiers:      Object.keys(stats.publisher_duplicate_identifiers ?? {}).length,
    // Activity files only. Every registered dataset, which is this plus the
    // organisation files, is identity.datasetCount.
    activityFiles:             stats.activity_files ?? null,
    organisationFiles:         stats.organisation_files ?? null,
    transactionTotal:          stats.transaction_total ?? null,
    fileSizeBytes:             stats.file_size ?? null,

    // Shape of the dataset: how deep the activity hierarchy goes, which version(s)
    // are published, and the span of dates the data covers.
    hierarchyLevels: Object.keys(stats.hierarchies ?? {}).map(Number).filter(Boolean).sort(),
    // Indicator id -> the hierarchy levels it is not assessed at for this
    // publisher, as agreed with them. Empty for most publishers.
    hierarchyExclusions: Object.fromEntries(
      Object.entries(stats.hierarchy_exclusions ?? {})
        .map(([indicator, value]) => [indicator, excludedLevels(value)])
        .filter(([, levels]) => levels.length),
    ),
    // Indicator id -> check name -> the levels that check is not assessed at,
    // for indicators whose checks are assessed at different levels.
    hierarchyExclusionsByTest: Object.fromEntries(
      Object.entries(stats.hierarchy_exclusions_by_test ?? {}).map(([indicator, tests]) => [
        indicator,
        Object.fromEntries(Object.entries(tests).map(([name, value]) => [name, excludedLevels(value)])),
      ]),
    ),
    activitiesByHierarchy: stats.hierarchies ?? null,
    // Each hierarchy level that has activities, with how many, in level order.
    // From by_hierarchy, which is what the checks are counted against: it puts
    // an activity that declares no hierarchy at level 1.
    activitiesByLevel: Object.entries(stats.by_hierarchy ?? {})
      .map(([level, levelStats]) => ({ level, activities: levelStats?.activities ?? 0 }))
      .filter(({ activities }) => activities > 0)
      .sort((a, b) => a.level.localeCompare(b.level)),
    versions: Object.keys(stats.versions ?? {}).sort(),
    earliestDate: stats.date_extremes?.min?.overall ?? null,
    latestDate:   stats.date_extremes?.max?.overall ?? null,

    mostRecentTransactionDate: stats.most_recent_transaction_date ?? null,

    // Display string, plus its methodology enum equivalent
    // download_errors_by_type is a per-FILE breakdown: the `null` key counts
    // files that downloaded cleanly, every other key a failure reason. The
    // values therefore sum to the publisher's whole file set — which is the
    // right denominator, and a larger one than activity_files, since that counts
    // only the files the dashboard could actually parse (UNFPA: 124 vs 254).
    downloads: adaptDownloadsByType(stats.download_errors_by_type),

    timelag:      stats.timelag ?? null,
    timelagValue: TIMELAG_TO_VALUE[String(stats.timelag ?? '').toLowerCase()] ?? null,

    // Per-document Validator counts, which are what the availability panel
    // draws its bars from.
    validationSummary: adaptValidationSummary(stats.validation_summary_precalc),

    // `validation` only carries the outcomes that occurred, so an absent
    // `fail` key means nothing failed — not that the data is missing.
    validation: {
      pass: stats.validation?.pass ?? 0,
      fail: stats.validation?.fail ?? 0,
    },

    tests: adaptTests(stats),
    // Whether withAdjustedFigures() replaced some of the API's tests and ratings.
    adjustedFigures: stats.adjusted_figures === true,
    // Whether the count of files with errors is one of the replaced figures.
    adjustedFilesWithErrors: stats.adjusted_files_with_errors === true,
    adjustedDataDownloaded: stats.adjusted_data_downloaded ?? null,
    adjustedCalculated: stats.adjusted_calculated ?? null,
    currentActivities: adaptCurrentActivities(stats),

    assessment: adaptAssessment(stats),
    coverage:   adaptCoverageFromStats(stats),
    // The month this publisher last updated a file — "YYYY-MM", or null when
    // there is no history. When they last PUBLISHED, which is a different
    // question from how current the data is (timelag) or when money last moved
    // (mostRecentTransactionDate).
    lastPublished: latestMonth(stats.frequency_old?.updates_per_month),

    frequency: {
      label: stats.frequency_old?.frequency ?? null,
      value: FREQUENCY_TO_VALUE[String(stats.frequency_old?.frequency ?? '').toLowerCase()] ?? null,
      updatesByMonth: seriesOverMonths(stats.frequency_old?.updates_per_month, assessedMonths),
    },
    transactionsByMonth: seriesOverMonths(stats.transaction_months_with_year, assessedMonths),
  }
}

/**
 * A raw reporting-org payload with adjusted figures laid over its stats.
 *
 * `adjusted` holds replacements for the tests in
 * comprehensiveness_new_non_gherkin, the ratings in assessment_new that
 * follow from them, and `not_assessed`: why each test with no result has
 * none, as { "<group id>": { "<Test name>": "<reason>" } }. Its
 * `data_downloaded` is when the data behind those figures was downloaded,
 * and `calculated` when the figures were worked out from it.
 * Its `download_errors_by_type` holds the download results those ratings were
 * based on, so the download failures shown match the Availability rating.
 * It may also hold `validation_summary_precalc`, with replacement counts of
 * files and of files with errors, and the number of files each Validator rule
 * counts in; and, for indicators whose checks are assessed
 * at different hierarchy levels, their results in
 * `gherkin_tests_hierarchy_exclusions` and the levels each check is left out at
 * in `hierarchy_exclusions_by_test`.
 */
export function withAdjustedFigures(raw, adjusted) {
  if (!raw?.stats || !adjusted) return raw
  return {
    ...raw,
    stats: {
      ...raw.stats,
      comprehensiveness_new_non_gherkin: {
        ...raw.stats.comprehensiveness_new_non_gherkin,
        ...adjusted.comprehensiveness_new_non_gherkin,
      },
      assessment_new: adjusted.assessment_new ?? raw.stats.assessment_new,
      validation_summary_precalc: {
        ...raw.stats.validation_summary_precalc,
        ...adjusted.validation_summary_precalc,
      },
      gherkin_tests_hierarchy_exclusions: {
        ...raw.stats.gherkin_tests_hierarchy_exclusions,
        ...adjusted.gherkin_tests_hierarchy_exclusions,
      },
      download_errors_by_type: adjusted.download_errors_by_type ?? raw.stats.download_errors_by_type,
      hierarchy_exclusions_by_test: adjusted.hierarchy_exclusions_by_test ?? {},
      adjusted_files_with_errors: adjusted.validation_summary_precalc != null,
      not_assessed: adjusted.not_assessed ?? {},
      adjusted_figures: true,
      adjusted_data_downloaded: adjusted.data_downloaded ?? null,
      adjusted_calculated: adjusted.calculated ?? null,
    },
  }
}

/**
 * Normalise a raw reporting-org payload.
 * `stats` is null unless the request was made with ?show_stats=1.
 */
export function adaptPublisher(raw) {
  if (!raw) return null
  return {
    identity: adaptIdentity(raw),
    stats: raw.stats ? adaptStats(raw.stats) : null,
  }
}

/**
 * Collapse the flat check list into one row per indicator.
 *
 * Several checks can test the same indicator — Location has two, Title has two —
 * so the indicator's score is the mean of its tests, with the tests kept on the
 * row so the UI can drill into them.
 */
export function groupTestsByIndicator(tests = []) {
  const rows = new Map()
  for (const test of tests) {
    const key = test.group ?? test.name
    if (!rows.has(key)) {
      // groupId as well as the display name: the name is humanised from the id
      // and gets reworded, so anything keyed on an indicator — its description,
      // for one — needs the id that does not move.
      rows.set(key, {
        id: key,
        groupId: test.groupId ?? null,
        indicator: key,
        component: test.component,
        tests: [],
      })
    }
    rows.get(key).tests.push(test)
  }
  // Average only the tests that had something to assess. A check with a zero
  // denominator applies to none of this publisher's activities — adaptTests
  // gives it a null value — and counting it dragged the indicator down as if it
  // had scored zero: WFP's "Country or region" read 67% off 100%, 100% and a
  // check for regions, which it reports none of.
  return [...rows.values()].map(row => {
    const scored = row.tests.filter(t => t.denominator > 0)
    return {
      ...row,
      // null, not 0, when nothing applied: "not assessed" is not "failed".
      value: scored.length
        ? Math.round(scored.reduce((sum, t) => sum + t.value, 0) / scored.length)
        : null,
    }
  })
}

/**
 * Upstream timestamps arrive in two shapes: ISO 8601, and a space-separated
 * variant ("2026-09-10 03:46:45+00:00"). Normalise so consumers see one format.
 */
function toIso(value) {
  if (!value) return null
  const parsed = Date.parse(String(value).replace(' ', 'T'))
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
}

/**
 * Validator findings for one publisher, from stats.validation_summary_precalc.
 *
 * `documents_with_*` answers "is this publisher OK?"; the bare severity counts
 * count instances and only say how bad — one publisher has 144 affected
 * documents and 292,726 instances.
 *
 * An empty object means nothing could be checked rather than nothing being
 * wrong: a publisher whose only file failed to download reports `{}`, not
 * zeros. That comes back null, so the page leaves the measures unstated instead
 * of showing a clean bill of health.
 *
 * `errorRules` lists the rules behind `documentsWithError` as
 * [{ id, documents }], the rule with the most files first. It is empty where
 * the figures do not say which rules they are.
 */
function adaptValidationSummary(raw) {
  const documents = raw?.documents ?? null
  if (!documents) return null

  return {
    documents,
    documentsWithCritical: raw.documents_with_critical ?? 0,
    documentsWithError:    raw.documents_with_error ?? 0,
    errorRules: Object.entries(raw.documents_with_error_by_rule ?? {})
      .map(([id, files]) => ({ id, documents: files }))
      .sort((a, b) => b.documents - a.documents || a.id.localeCompare(b.id, undefined, { numeric: true })),
    critical: raw.critical ?? 0,
    error:    raw.error ?? 0,
    warning:  raw.warning ?? 0,
    advisory: raw.advisory ?? 0,
  }
}

