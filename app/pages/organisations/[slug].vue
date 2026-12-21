<script setup>
import methodology from '~~/sample-data/methodology.json'

definePageMeta({ active: 'org' })
const { t, te, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const slug = route.params.slug

// Real data, keyed on the slug (the API's short_name).
//
// Deliberately not awaited: a top-level await makes this component suspend, and
// the password gate mounts the page behind a v-if — together those left the page
// rendering with no publisher data at all. The 404 is raised from a watcher.
const { data: publisher, error: publisherError } = usePublisher(slug, { stats: true })
watch(publisherError, err => { if (err) showError(err) }, { immediate: true })

// Everything on this page is fetched client-side, so there is a real window
// where the publisher is neither loaded nor failed. Without saying so the page
// renders empty headings and labels with nothing after them.
const loading = computed(() => !publisher.value && !publisherError.value)

// A reporting organisation that has not published an activity file yet. Most of
// this page is derived from activities, so rather than leaving it to be inferred
// from empty panels, say so and point at the guidance.
const noActivities = computed(() => stats.value != null && !stats.value.activityCount)

/**
 * Published once, but not for a long time.
 *
 * Two years, not one: plenty of organisations publish annually, and flagging
 * them the month before their yearly update would be wrong. The threshold is
 * not finely balanced either way — across a 120-publisher sample the population
 * splits in two, 43% having published within the year and 42% not for over
 * three years, with little in between.
 */
const STALE_AFTER_MONTHS = 24

const monthsSincePublished = computed(() => {
  const last = stats.value?.lastPublished
  if (!last) return null
  const [y, m] = last.split('-').map(Number)
  const now = new Date()
  return (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m)
})

// Only for publishers that did start: one with no activity file gets the other
// callout, and telling them to resume would be wrong.
// Activities published, but no transactions at all. Worth saying, because the
// time lag below is computed from transaction dates and so cannot mean anything
// for these publishers — all seven in a 120-publisher sample come back as
// "More than one year", which is the bottom of the scale rather than a finding.
const noTransactions = computed(() =>
  stats.value != null && stats.value.activityCount > 0 && !stats.value.transactionTotal,
)

const publishingStopped = computed(() =>
  !noActivities.value
  && monthsSincePublished.value !== null
  && monthsSincePublished.value > STALE_AFTER_MONTHS,
)

// Whole years, for the heading. Always at least 2, since that is the threshold.
const yearsSincePublished = computed(() =>
  monthsSincePublished.value === null ? null : Math.floor(monthsSincePublished.value / 12),
)

const lastPublishedLabel = computed(() => {
  const last = stats.value?.lastPublished
  if (!last) return null
  const [y, m] = last.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1))
    .toLocaleDateString(locale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' })
})
const publishGuidanceUrl = computed(() =>
  `https://iatistandard.org/${locale.value}/guidance/publishing-data/how-to-publish-data/`,
)

// Only the Validator findings now: download failures arrive with the stats.

// With the rest of the site out of reach, "Publishing Quality" has nowhere to
// go — a crumb that redirects straight back is worse than plain text.
const { full: fullSite } = usePreviewScope()
const { seesAll } = useAccess()
const { lookup: organisationTypeName } = useCodelist('OrganisationType')

const identity = computed(() => publisher.value?.identity ?? null)
const stats    = computed(() => publisher.value?.stats ?? null)
// Coverage and update frequency used to need their own fetches (a JSON dataset
// and a CSV of every publisher); the stats payload now carries both.
const coverage = computed(() => stats.value?.coverage ?? null)

const orgName = computed(() => identity.value?.name ?? '')
const orgType = computed(() => organisationTypeName(identity.value?.organisationType))

const mostRecentTransaction = computed(() => {
  const iso = stats.value?.mostRecentTransactionDate
  if (!iso) return null
  return new Date(iso).toLocaleDateString(locale.value, {
    day: 'numeric', month: 'short', year: 'numeric',
  })
})

// Activity-level checks. BTable handles sorting; the default is the framework's
// own order, see testsSortBy below.
const tests = computed(() => stats.value?.tests ?? [])
// Empty, so the table shows the indicators in the order the adapter returns
// them: the framework's own numbering, 3.1 then 3.2 then 3.3, the same order
// the About page lists them in. It used to default to score descending, which
// scattered the numbering and put an indicator somewhere different on every
// publisher's page. The columns are still sortable; this is only the default.
const testsSortBy = ref([])
const expandedIndicators = ref([])

// Which files each comprehensiveness component is read from, with this
// organisation's counts. Asked for because the components do not say: the
// organisation fields come from a different file than the other three, and
// "Reporting organisation" exists in both, so the heading alone is ambiguous.
const comprehensivenessSource = computed(() => {
  const st = stats.value
  if (!st) return null
  const org = st.organisationFiles ?? 0
  const act = st.activityFiles ?? 0
  const files = {
    org: t('orgCompSourceOrgFiles', { n: org.toLocaleString() }, org),
    act: t('orgCompSourceActFiles', { n: act.toLocaleString() }, act),
  }

  // Every activity-level check is scored against the current activities rather
  // than all of them, which is why the figures above are out of a smaller
  // number than this publisher's activity count. Around a tenth of publishers
  // have checks but no current_data group, and those get the sentence without
  // the clause rather than a blank in the middle of it.
  const current = st.currentActivities
  if (current != null) {
    files.current = t('orgCompSourceCount', { n: current.toLocaleString() }, current)
  }

  // A quarter of publishers have no organisation file at all. "Assessed against
  // no organisation file" is true but unhelpful: what they need to know is that
  // the column reads zero because the file does not exist.
  if (org) return t(current != null ? 'orgCompSourceCurrent' : 'orgCompSource', files)
  return t(current != null ? 'orgCompSourceNoOrgFileCurrent' : 'orgCompSourceNoOrgFile', files)
})

// What each indicator measures, from i18n/locales/indicators.<lang>.json —
// the same text the table on /about shows. Keyed on the stable group id rather
// than the displayed name.
const { indicatorHelp, indicatorName, testName } = useIndicatorHelp()

/**
 * Whether this publisher's indicators are narrowed by hierarchy, for the note
 * under the comprehensiveness panel.
 *
 * Only shown where there is more than one hierarchy to choose between: a
 * publisher with a single level has nothing to exclude, so the question does
 * not arise. Which indicators are narrowed, and at which level, is on each
 * indicator's own row — this says only whether any are.
 */
const hierarchyNote = computed(() => {
  const st = stats.value
  const levels = st?.hierarchyLevels?.length ?? 0
  if (levels < 2) return null

  const restricted = Object.keys({ ...st.hierarchyExclusions, ...st.hierarchyExclusionsByTest }).length > 0
  const key = restricted ? 'orgCompHierarchyRestricted'
    : levels === 2 ? 'orgCompHierarchyAllTwo'
    : 'orgCompHierarchyAllMany'
  return t(key, { email: SUPPORT_EMAIL })
})

// Whether the table of hierarchy exclusions is open.
const hierarchyDetails = ref(false)

// The indicator whose detail is open, or null.
const detailIndicator = ref(null)
// The dimension whose explanation is open in a modal, or null.
const detailDimension = ref(null)

/**
 * One row per indicator that is not assessed at every hierarchy level, in
 * indicator order, saying for each level whether it is assessed there. An
 * indicator whose checks are assessed at different levels has a row per check.
 */
const hierarchyExclusionRows = computed(() => {
  const levels = stats.value?.activitiesByLevel ?? []
  const byTest = stats.value?.hierarchyExclusionsByTest ?? {}
  const row = (groupId, excluded, test) => ({
    key: test ? `${groupId}::${test}` : groupId,
    number: indicatorNumber(groupId),
    name: (indicatorName(groupId) ?? groupId) + (test ? `: ${testName(test) ?? test}` : ''),
    assessed: levels.map(({ level }) => !excluded.includes(level)),
  })
  const wholeIndicators = Object.entries(stats.value?.hierarchyExclusions ?? {})
    .filter(([groupId]) => !(groupId in byTest))
    .map(([groupId, excluded]) => row(groupId, excluded))
  const singleChecks = Object.entries(byTest).flatMap(([groupId, tests]) =>
    Object.entries(tests)
      .filter(([, excluded]) => excluded.length)
      .map(([test, excluded]) => row(groupId, excluded, test)))
  return [...wholeIndicators, ...singleChecks]
    .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
})

const INDICATOR_FIELDS = computed(() => [
  // Not empty: an unnamed column header reads as blank when navigating a table
  { key: 'expand',    label: t('orgColExpand'),    thStyle: { width: '34px' } },
  { key: 'indicator', label: t('orgColIndicator'), sortable: true },
  { key: 'value',     label: t('orgColScore'),     sortable: true, thStyle: { width: '140px' } },
])

// One row per indicator (averaging its tests), grouped by the comprehensiveness
// component those indicators contribute to.
const CHECK_COMPONENT_ORDER = [
  'organisation_fields', 'basic_fields', 'financial_fields', 'advanced_fields',
]

// Display order of components within a dimension. The order the API happens to
// return them in is incidental, and the summary cards at the top of the page
// were listing timeliness before frequency while the panel below listed them the
// other way round. Components not named here keep the order they arrive in.
const COMPONENT_ORDER = {
  // Frequency first — how often files change — then how current the data is,
  // matching the timeliness panel.
  timeliness:        ['frequency', 'timeliness'],
  availability:      ['downloadable', 'no_critical_errors', 'no_errors'],
  coverage:          ['coverage', 'disaggregation'],
  comprehensiveness: CHECK_COMPONENT_ORDER,
}

function orderedComponents(dimensionId, components = {}) {
  const order = COMPONENT_ORDER[dimensionId] ?? []
  const rank = id => (order.indexOf(id) === -1 ? order.length : order.indexOf(id))
  return Object.entries(components).sort(([a], [b]) => rank(a) - rank(b))
}
// Organisation checks are the 1.x section of the same list now
const allChecks = computed(() => tests.value)
// NB: indicatorGroups is declared further down, after dimensionBands, since it
// reads component bands from it.

// Availability at a glance: how many datasets could not be fetched, and how many
// documents the Validator flagged. null means "cannot say" (stale or unassessed)
// rather than zero — the panel renders those as an em dash.
// The Validator keys its organisation pages on the same short name we use as
// the page slug, so the counts in this panel link straight through to the
// findings behind them.
const validatorUrl = computed(() => `https://validator.iatistandard.org/organisation/${slug}`)

const availabilityStats = computed(() => {
  const d = stats.value?.downloads
  const v = stats.value?.validationSummary
  const rows = []

  // Every bar is a full-width split: green for the share that is fine, then the
  // problem share in red/amber. So a clean measure reads as a solid green bar and
  // a bad one as a solid coloured one, rather than an empty track either way.
  const measure = ({ key, label, affected, total, variant }) => ({
    key, label, variant, affected, total,
    ok: affected === 0,
    value: affected === 0 ? t('availNone') : t('availNFiles', { n: affected.toLocaleString() }),
    okPct:       total ? Math.round(((total - affected) / total) * 100) : null,
    affectedPct: total ? Math.round((affected / total) * 100) : null,
    note: total ? t('availOfChecked', { n: total.toLocaleString() }) : null,
  })

  // Download failures now come from the stats payload, which breaks them down
  // per file: its counts sum to the publisher's whole file set, so numerator and
  // denominator come from the same place. That avoids the mismatch the registry's
  // dataset_count used to give (UNFPA: 124 registered against 130 failures).
  if (d?.files) {
    rows.push(measure({
      key: 'failed', label: t('availDownloadErrors'),
      affected: d.failed, total: d.files, variant: 'bad',
    }))
  }
  // Null when nothing could be checked, so the measures are left unstated
  // rather than reported as clean. See adaptValidationSummary.
  if (v) {
    rows.push(measure({ key: 'critical', label: t('availCritical'),
      affected: v.documentsWithCritical, total: v.documents, variant: 'bad' }))
    rows.push(measure({ key: 'errors', label: t('availErrors'),
      affected: v.documentsWithError, total: v.documents, variant: 'bad' }))
  }
  return rows
})

// Timeliness: how often files are updated, and how current the data in them is.
// The two month series measure different things — updates vs transactions
// reported — so both are shown rather than treating one as a proxy.
const timelinessPanel = computed(() => {
  if (!stats.value) return null
  const freq = stats.value.frequency

  const updates = Object.entries(freq?.updatesByMonth ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const txns    = Object.entries(stats.value.transactionsByMonth ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const peak    = Math.max(1, ...txns.map(([, n]) => n))

  return {
    frequency: freq?.value ? t(labelKey('value', freq.value)) : freq?.label ?? null,
    // IATI-Stats derives timelag purely from transaction_months_with_year, so
    // with no transactions it falls through to the worst band. Withhold it
    // rather than report the bottom of a scale nothing was measured against.
    timeLag: stats.value.transactionTotal
      ? (stats.value.timelagValue
          ? t(labelKey('value', stats.value.timelagValue))
          : stats.value.timelag)
      : null,
    timeLagMeasurable: Boolean(stats.value.transactionTotal),
    updates:      updates.map(([month, n]) => ({ month, active: n > 0, count: n })),
    monthsActive: updates.filter(([, n]) => n > 0).length,
    txns:         txns.map(([month, n]) => ({ month, count: n, pct: Math.round((n / peak) * 100) })),
    monthsWithData: txns.filter(([, n]) => n > 0).length,
  }
})

// Shape of the published dataset, for the panel beside the spending chart.
function fmtBytes(n) {
  if (!n) return null
  const units = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'KB']]
  for (const [size, suffix] of units) {
    if (n >= size) return `${(n / size).toFixed(n / size >= 10 ? 0 : 1)} ${suffix}`
  }
  return `${n} B`
}

const datasetFacts = computed(() => {
  const st = stats.value
  if (!st) return []
  const levels = st.hierarchyLevels ?? []
  const rows = []

  const add = (label, value, help, note) => { if (value) rows.push({ label, value, help, note }) }
  // A duplicate identifier is worth saying beside the count it inflates.
  const dupes = st.duplicateIdentifiers ?? 0
  add(t('orgDsActivities'), st.activityCount?.toLocaleString(),
    dupes ? `${t('orgDsHelpActivities')} ${t('orgDsHelpDuplicates')}` : t('orgDsHelpActivities'),
    dupes ? t('orgDsDuplicates', { n: dupes.toLocaleString() }, dupes) : null)
  add(t('orgDsTransactions'), st.transactionTotal?.toLocaleString(), t('orgDsHelpTransactions'))
  // Every registered dataset, activity and organisation files together, which
  // is what "total number of files" claims and what the organisations list
  // shows in its Files column.
  add(t('orgDsFiles'), identity.value?.datasetCount?.toLocaleString(), t('orgDsHelpFiles'))
  add(t('orgDsHierarchy'),    levels.length
    ? (levels.length === 1 ? t('orgDsOneLevel') : t('orgDsLevels', { n: levels.length }))
    : null, t('orgDsHelpHierarchy'))
  // date_extremes spans activity date types 1-4 — planned and actual start and
  // end — not transactions. AfDB runs 1967 to 2040, where 2040 is a planned end
  // date and its most recent transaction is 2026.
  add(t('orgDsDateRange'), st.earliestDate && st.latestDate
    ? `${st.earliestDate.slice(0, 4)} – ${st.latestDate.slice(0, 4)}`
    : null, t('orgDsHelpDateRange'))
  add(t('orgDsVersion'), st.versions?.join(', '), t('orgDsHelpVersion'))
  add(t('orgDsSize'),    fmtBytes(st.fileSizeBytes), t('orgDsHelpSize'))
  return rows
})

// Compact USD, e.g. 37461372036 -> "$37.5bn"
function fmtUsd(value) {
  if (value == null) return '—'
  const units = [[1e12, 'tn'], [1e9, 'bn'], [1e6, 'm'], [1e3, 'k']]
  for (const [size, suffix] of units) {
    if (Math.abs(value) >= size) return `$${(value / size).toFixed(1)}${suffix}`
  }
  return `$${Math.round(value)}`
}

// The same shape as fmtUsd, with whatever currency the figure is actually in.
// narrowSymbol so EUR reads "€124.9m" rather than "EUR 124.9m"; the code
// itself is the fallback for a currency the runtime has no symbol for.
function currencySymbol(code) {
  try {
    return new Intl.NumberFormat(locale.value, {
      style: 'currency', currency: code, currencyDisplay: 'narrowSymbol',
    }).formatToParts(0).find(part => part.type === 'currency')?.value ?? `${code} `
  } catch { return `${code} ` }
}

function fmtMoney(value, currency) {
  if (value == null) return '—'
  if (!currency || currency === 'USD') return fmtUsd(value)
  const symbol = currencySymbol(currency)
  const units = [[1e12, 'tn'], [1e9, 'bn'], [1e6, 'm'], [1e3, 'k']]
  for (const [size, suffix] of units) {
    if (Math.abs(value) >= size) return `${symbol}${(value / size).toFixed(1)}${suffix}`
  }
  return `${symbol}${Math.round(value)}`
}

/**
 * The coverage pair, in the currency the ratio was actually computed in.
 *
 * Shown natively only when both figures are there and in the same currency.
 * Where they differ — IATI in USD against a GBP reference, say — two currencies
 * side by side would not read as a comparison, so both fall back to the USD the
 * dataset converted them to. reference_value is missing for some publishers,
 * which is the other reason to fall back.
 */
const coveragePair = computed(() => {
  const c = coverage.value
  if (!c) return null
  const native = c.iatiSpending != null && c.referenceValue != null
    && c.iatiCurrency && c.iatiCurrency === c.referenceCurrency
  if (native) {
    return {
      iati: fmtMoney(c.iatiSpending, c.iatiCurrency),
      reference: fmtMoney(c.referenceValue, c.referenceCurrency),
    }
  }
  // Falling back to USD. Where the reference was filed in something else —
  // sterling, for every UK charity — name that figure too, so the number the
  // reader would recognise from the register is on the page.
  const filed = c.referenceValue != null && c.referenceCurrency && c.referenceCurrency !== 'USD'
    ? ` (${fmtMoney(c.referenceValue, c.referenceCurrency)})`
    : ''
  return {
    iati: fmtUsd(c.iatiSpendingUsd),
    reference: `${fmtUsd(c.referenceValueUsd)}${filed}`,
  }
})

const coverageDetails = ref(false)

const referencePeriodEndLabel = computed(() => {
  const d = coverage.value?.referencePeriodEnd
  if (!d) return null
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
    .toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
})

const coverageGenerated = computed(() => {
  const iso = coverage.value?.generatedAt
  if (!iso) return null
  return new Date(iso).toLocaleDateString(locale.value, {
    day: 'numeric', month: 'short', year: 'numeric',
  })
})

// A check with nothing to assess says what it found none of. Organisation
// checks are counted against organisation records, every other component
// against activities — confirmed by their denominators (USAID: 2 organisations
// against 56,577 activities).
// One hierarchy level's result for a check, for the line under its name.
const levelLabel = ({ level, assessed, numerator, denominator }) => (assessed
  ? t('orgTestLevelCount', { level, n: numerator.toLocaleString(), total: denominator.toLocaleString() })
  : t('orgTestLevelNotAssessed', { level }))

const notApplicableLabel = component =>
  t(component === 'organisation_fields' ? 'orgTestNoOrganisations' : 'orgTestNoActivities')

const longDate = iso => (iso
  ? new Date(iso).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  : null)
// The day the data behind the adjusted figures was downloaded, and the day
// the figures were calculated from it.
const adjustedDownloadedLabel = computed(() => longDate(stats.value?.adjustedDataDownloaded))
const adjustedCalculatedLabel = computed(() => longDate(stats.value?.adjustedCalculated))

/** Why a check has no result, where the data gives a reason we have wording for. */
const notAssessedReason = test =>
  test.reason && te(`orgNotAssessed.${test.reason}`) ? t(`orgNotAssessed.${test.reason}`) : null

function testVariant(pct) {
  if (pct >= 80) return 'success'
  if (pct >= 40) return 'warning'
  return 'danger'
}

const overall           = computed(() => assessed.value.overall ?? null)
const publisherID       = computed(() => identity.value?.iatiIdentifier ?? '')

// Teal is the base. The three bands above it tint the hero card progressively
// greener — see iati-quality.scss for why the common band stays neutral.
// What is holding the overall band where it is, and what the next rung up would
// be. The overall band needs three of the four dimensions to reach it, and all
// four for the top band, so the dimensions still below the next rung are the
// candidates — and often not all of them have to move.
const BAND_LADDER_UP = ['needs_improvement', 'good', 'very_good', 'excellent']
const DIMENSIONS_ASSESSED = 4

const nextBandUp = computed(() => {
  const i = BAND_LADDER_UP.indexOf(overall.value?.category)
  return i >= 0 && i < BAND_LADDER_UP.length - 1 ? BAND_LADDER_UP[i + 1] : null
})

// The dimensions below the next band, and how many of them have to reach it.
// A dimension that is not measured (coverage, with no reference figure) counts
// as not having reached the band, but is not something to "focus on", so it is
// left out of the names while still counting against the total.
const focus = computed(() => {
  const target = BAND_LADDER_UP.indexOf(nextBandUp.value)
  if (target < 0) return null
  const rank = d => BAND_LADDER_UP.indexOf(d.category)
  const reached = dimensions.value.filter(d => rank(d) >= target).length
  const below = dimensions.value.filter(d => rank(d) < target)
  const required = nextBandUp.value === 'excellent' ? DIMENSIONS_ASSESSED : DIMENSIONS_ASSESSED - 1
  return { names: below.map(d => d.label), needed: required - reached }
})

// "Availability", or "Availability and Timeliness" — and the locale's own
// conjunction, rather than a hard-coded "and". A disjunction where only some of
// them have to move: "Availability or Timeliness".
function listOf(names, type) {
  if (names.length < 2) return names[0] ?? ''
  return new Intl.ListFormat(locale.value, { style: 'long', type }).format(names)
}

const methodologyFocus = computed(() => {
  if (!overall.value?.category || loading.value) return null
  const name = orgName.value
  if (!nextBandUp.value) return t('methodologyTop', { name })
  const { names, needed } = focus.value ?? { names: [], needed: 0 }
  // Nothing to say where the figures do not add up to a clear instruction: the
  // API has not caught up with the rule, or the gap cannot be closed by the
  // measured dimensions alone.
  if (needed < 1 || needed > names.length) return null
  const params = {
    name,
    from: t(labelKey('category', overall.value.category)),
    to:   t(labelKey('category', nextBandUp.value)),
  }
  if (needed === names.length) {
    const key = names.length === 1 ? 'methodologyFocusOne' : 'methodologyFocusMany'
    return t(key, { ...params, dimensions: listOf(names, 'conjunction') })
  }
  const key = needed === 1 ? 'methodologyFocusAnyOne' : 'methodologyFocusAnySome'
  return t(key, { ...params, n: needed, dimensions: listOf(names, 'disjunction') })
})

const heroBandClass = computed(() =>
  (overall.value?.category ? `hero-band--${overall.value.category}` : null))


// Headline spending figure. Declared after publisherID because it keys off it.
// This is deliberately not coverage.iatiSpendingUsd: that figure is pinned to
// whichever year the comparison dataset covers (2024 for USAID), because its job
// is to be the numerator of the coverage ratio. The headline wants the most
// recent complete year instead, so it comes straight from CDFD.
const { spending } = useCdfdSpending(publisherID)


// Dimensions are keyed by id in the API; display order is a presentation concern
const DIMENSION_ORDER = ['availability', 'timeliness', 'coverage', 'comprehensiveness']

// Dimensions with a panel further down the page, which the summary cards link to.
const PANEL_DIMENSIONS = new Set(DIMENSION_ORDER)

// API ids are snake_case; i18n keys are the same id camel-cased behind a prefix,
// e.g. ('sub', 'passes_validation') -> 'subPassesValidation'
// Returns null rather than throwing on a missing id: these ids come from the
// API, and a null one used to take the whole page down with it. `t(null)`
// renders nothing, so a missing label degrades to a blank cell.
// Counts whose number means nothing on its own. Disaggregation is quarters per
// year, so "1.6" alone reads as a score out of something unstated.
const COMPONENT_UNIT = { disaggregation: 'unitQuarters' }

function displayValue(id, value) {
  if (typeof value === 'boolean') return value ? '✓' : '✗'
  if (typeof value === 'string')  return t(labelKey('value', value))
  if (COMPONENT_UNIT[id])         return t(COMPONENT_UNIT[id], value)
  if (methodology.components[id]?.unit === 'max_share') return t('valueShareOfFiles', { value })
  return methodology.components[id]?.unit === 'percent' ? `${value}%` : String(value)
}

// Star position -> the band you reach by clearing it
const STAR_BANDS = ['good', 'very_good', 'excellent']

// Hover text for each of a component's three stars, from the methodology thresholds.
// A band with no threshold is not required to earn that star.
function starTooltips(id) {
  const meta = methodology.components[id]
  return STAR_BANDS.map(band => {
    const threshold = meta?.thresholds?.[band]
    if (threshold === undefined) return t('starNotRequired')
    if (meta.unit === 'percent') return t('starRequiresPercent', { value: threshold })
    if (meta.unit === 'count')   return t('starRequiresCount',   { value: threshold })
    if (meta.unit === 'boolean') return t('starRequiresPass')
    if (meta.unit === 'max_share') {
      return threshold === 0 ? t('starRequiresNoFiles') : t('starRequiresMaxShare', { value: threshold })
    }
    return t('starRequiresValue', { value: t(labelKey('value', threshold)) })
  })
}

// The assessment comes scored from the API. Only timeliness is still adjusted
// here. The download and validation files are still
// fetched, but now only for the availability panel's file counts, which the
// assessment does not carry.
const assessed = computed(() => {
  const scored = publisher.value?.stats?.assessment
  return {
    overall: scored?.overall?.category ? scored.overall : null,
    ...(scored?.dimensions ?? {}),
  }
})

const bandFor = id => dimensionBands.value?.[id]?.category ?? null

// A dimension that earns no stars gets a tinted card, so it is visible while
// scrolling rather than only on reading the stars.
const NO_STAR_BANDS = new Set(['needs_improvement'])
const cardTone = id => (NO_STAR_BANDS.has(bandFor(id)) ? 'iati-card--flag' : null)

// The methodology sets thresholds per component, not per dimension, so a
// dimension's stars name the band each one represents instead of a requirement.
const dimensionStarTooltips = () =>
  STAR_BANDS.map(band => t(labelKey('category', band)))

const componentBandFor = (dimensionId, componentId) =>
  dimensionBands.value?.[dimensionId]?.components?.[componentId]?.category ?? null

const componentValueFor = (dimensionId, componentId) =>
  dimensionBands.value?.[dimensionId]?.components?.[componentId]?.value ?? null

const dimensionBands = computed(() =>
  Object.fromEntries(Object.entries(assessed.value).filter(([k]) => k !== 'overall')),
)

// One row per indicator (averaging its tests), grouped by the comprehensiveness
// component those indicators contribute to. Declared here rather than beside the
// other check helpers because it reads component bands from dimensionBands.
const indicatorGroups = computed(() => {
  const rows = groupTestsByIndicator(allChecks.value)
  return CHECK_COMPONENT_ORDER
    // A component with neither a score nor any checks was not assessed; an
    // empty panel saying "No tests available" is noise, not information.
    .filter(id => componentBandFor('comprehensiveness', id) || rows.some(r => r.component === id))
    .map(id => ({
    key: id,
    label: t(labelKey('sub', id)),
    category: componentBandFor('comprehensiveness', id),
    // The score behind the stars. Taken from the assessment, not averaged from
    // the table below: the API scores the component from
    // comprehensiveness_new_by_component, which is not the mean of these rows.
    value: componentValueFor('comprehensiveness', id),
    items: rows.filter(row => row.component === id),
  }))
})

const dimensions = computed(() =>
  DIMENSION_ORDER.filter(id => dimensionBands.value[id]).map(id => {
    const dim = dimensionBands.value[id]
    return {
      key:      id,
      label:    t(labelKey('dim', id)),
      category: dim.category,
      // Only link to a dimension that actually rendered a panel below.
      href:     PANEL_DIMENSIONS.has(id) ? `#dimension-${id}` : null,
      metrics:  orderedComponents(id, dim.components).map(([cid, c]) => ({
        label:    t(labelKey('sub', cid)),
        display:  displayValue(cid, c.value),
        category: c.category,
        tooltips: starTooltips(cid),
      })),
    }
  })
)
</script>

<template>
  <div>
    <Crumbs :path="[
      { label: t('breadPublishingQuality'), href: fullSite && seesAll ? '/' : null },
      { label: t('navOrganisations'), href: '/organisations' },
      { label: orgName },
    ]" />
    <TitleBar :eyebrow="t('orgEyebrow')" :title="orgName">
      <template #meta>
        <Skeleton v-if="loading" width="18rem" height="1.1rem" />
        <span v-if="publisherID"><strong>{{ t('orgReportingID') }}</strong> {{ publisherID }}</span>
        <span v-if="orgType"><strong>{{ t('orgType') }}</strong> {{ orgType }}</span>
        <span v-if="mostRecentTransaction">
          <strong>{{ t('orgMostRecentTransaction') }}</strong> {{ mostRecentTransaction }}
        </span>
        <span v-if="spending">
          <strong>{{ t('orgIatiSpendYear', { year: spending.year }) }}</strong>
          {{ fmtUsd(spending.usd) }}
        </span>
      </template>
    </TitleBar>

    <main class="main main--full" :aria-busy="loading">
      <!-- Anything above the hero. Takes no height of its own when empty,
           so the band stays flush against the title bar. -->
      <div class="main__inner main__inner--top">
      <OrganisationCallout
        v-if="noActivities" class="mb"
        heading-level="h2" variant="info" icon="i"
        :title="t('orgNoActivitiesTitle')"
      >
        <p>{{ t('orgNoActivitiesText', { name: orgName }) }}</p>
        <p class="mt-sm">
          <a :href="publishGuidanceUrl" target="_blank" rel="noopener">
            {{ t('orgNoActivitiesLink') }}
          </a>
        </p>
      </OrganisationCallout>

      <OrganisationCallout
        v-if="noTransactions" class="mb"
        heading-level="h2" variant="info" icon="i"
        :title="t('orgNoTxnTitle')"
      >
        <p>{{ t('orgNoTxnText', { name: orgName, n: stats.activityCount.toLocaleString() }) }}</p>
        <p class="mt-sm">
          <a :href="publishGuidanceUrl" target="_blank" rel="noopener">
            {{ t('orgStoppedLink') }}
          </a>
        </p>
      </OrganisationCallout>

      <OrganisationCallout
        v-if="publishingStopped" class="mb"
        heading-level="h2" variant="info" icon="i"
        :title="t('orgStoppedTitle', yearsSincePublished)"
      >
        <p>{{ t('orgStoppedText', { name: orgName, date: lastPublishedLabel }) }}</p>
        <p class="mt-sm">
          <a :href="publishGuidanceUrl" target="_blank" rel="noopener">
            {{ t('orgStoppedLink') }}
          </a>
        </p>
      </OrganisationCallout>

      </div>

      <!-- Hero — the assessment, as a band across the page.
           Full width so it reads as part of the page's identity block rather
           than the first of five panels, with the content held at the same
           1280px as everything else: let the four dimension cards span a wide
           monitor and the medallion-plus-cards arrangement falls apart. Same
           shape as .titlebar above it, which is flush against this. -->
      <section class="hero-band" :class="heroBandClass">
        <div class="hero-band__inner">
          <Card :title="t('orgOverallQuality')" class="hero-card">
            <div v-if="loading" class="hero-metrics">
              <div class="hero-metrics__overall">
                <Skeleton width="150px" height="150px" />
              </div>
              <div class="hero-metrics__cards">
                <Card v-for="n in 4" :key="n" flat class="dimension-card">
                  <Skeleton width="60%" height="1.4rem" />
                  <Skeleton width="100%" height="3.2rem" class="mt-sm" />
                </Card>
              </div>
            </div>
            <div v-else class="hero-metrics">
              <div class="hero-metrics__overall">
                <div v-if="overall" class="hero-metrics__badge">
                  <Stars :category="overall.category" size="xl" decorative />
                  <p class="hero-metrics__category">{{ t(labelKey('category', overall.category)) }}</p>
                </div>
              </div>
              <div class="hero-metrics__cards">
                <DimensionCard
                  v-for="dim in dimensions" :key="dim.key"
                  :label="dim.label"
                  :category="dim.category"
                  :metrics="dim.metrics"
                  :href="dim.href"
                />
              </div>
            </div>
          </Card>
        </div>
      </section>

      <div class="main__inner">
        <!-- Flat on the page rather than in a card: it explains the band above
             it, and boxing it would make it look like another finding. -->
        <div v-if="!loading" class="methodology-note">
          <p>
            {{ t('methodologyNote') }}
            <NuxtLink to="/about">{{ t('methodologyLink') }}</NuxtLink>
          </p>
          <p v-if="methodologyFocus" class="methodology-note__focus">{{ methodologyFocus }}</p>
        </div>

        <!-- Above the panels rather than at the foot of the page: a publisher
             arriving from the invitation email should meet the request to
             review their data before the detail, not after it. The two clauses either
             side of the links are separate strings because a link cannot sit
             inside an i18n message; orgFeedbackAnd carries its own spacing. -->
        <BAlert :model-value="true" variant="info" class="org-feedback mt">
          <h2 class="org-feedback__title">{{ t('orgFeedbackTitle') }}</h2>
          <p class="mb-0">
            {{ t('orgFeedbackBody') }}
            <a :href="FEEDBACK_URL">{{ t('orgFeedbackGithub') }}</a>{{ t('orgFeedbackAnd')
            }}<NuxtLink to="/about">{{ t('orgFeedbackMethodology') }}</NuxtLink>.
            {{ t('orgFeedbackEmail') }}
            <a :href="`mailto:${SUPPORT_EMAIL}`">{{ SUPPORT_EMAIL }}</a>.
          </p>
        </BAlert>


      <BRow gutter-x="3" gutter-y="3" class="mt">
        <BCol cols="12" lg="8">
          <Card :kicker="t('orgSummaryTitle')">
            <OrgFinancialChart v-if="publisherID" :org-id="publisherID" />
          </Card>
        </BCol>
        <BCol v-if="loading" cols="12" lg="4">
          <Card :kicker="t('orgDatasetTitle')">
            <Skeleton v-for="n in 6" :key="n" height="1.1rem" class="mt-sm" />
          </Card>
        </BCol>
        <BCol v-else-if="datasetFacts.length" cols="12" lg="4">
          <Card :kicker="t('orgDatasetTitle')">
            <dl class="dataset-facts">
              <template v-for="fact in datasetFacts" :key="fact.label">
                <dt>
                  <span class="dataset-facts__term">
                    {{ fact.label }}
                    <BTooltip v-if="fact.help" :title="fact.help" placement="top" noninteractive>
                      <template #target>
                        <span
                          class="indicator-cell__help"
                          role="img"
                          :aria-label="`${fact.label}: ${fact.help}`"
                        >?</span>
                      </template>
                    </BTooltip>
                  </span>
                </dt>
                <dd>
                  {{ fact.value }}
                  <span v-if="fact.note" class="dataset-facts__note">({{ fact.note }})</span>
                </dd>
              </template>
            </dl>
          </Card>
        </BCol>
      </BRow>

      <!-- Prioritised issues -->
      <!-- Prioritised issues — hidden while it is still placeholder data -->
      <Card v-if="false" class="mt" :kicker="t('orgIssuesTitle')">
        <div class="iati-table">
        <table>
          <thead>
            <tr>
              <th style="width: 50px">#</th>
              <th>{{ t('orgColIssue') }}</th>
              <th>{{ t('orgColWhy') }}</th>
              <th style="width: 140px">{{ t('orgColCurrent') }}</th>
              <th style="width: 130px">{{ t('orgColTrend') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="num">1</td>
              <td class="org">{{ t('orgIssue1n') }}<small>{{ t('orgIssue1s') }}</small></td>
              <td>{{ t('orgIssue1w') }}</td>
              <td><Bar :pct="6" variant="bad" /></td>
              <td><span class="heat heat-1">−2</span></td>
            </tr>
            <tr>
              <td class="num">2</td>
              <td class="org">{{ t('orgIssue2n') }}<small>{{ t('orgIssue2s') }}</small></td>
              <td>{{ t('orgIssue2w') }}</td>
              <td><Bar :pct="12" variant="bad" /></td>
              <td><span class="heat heat-1">−4</span></td>
            </tr>
            <tr>
              <td class="num">3</td>
              <td class="org">{{ t('orgIssue3n') }}<small>{{ t('orgIssue3s') }}</small></td>
              <td>{{ t('orgIssue3w') }}</td>
              <td><Bar :pct="22" variant="bad" /></td>
              <td><span class="heat heat-3">±0</span></td>
            </tr>
            <tr>
              <td class="num">4</td>
              <td class="org">{{ t('orgIssue4n') }}<small>{{ t('orgIssue4s') }}</small></td>
              <td>{{ t('orgIssue4w') }}</td>
              <td><Bar :pct="0" variant="bad" /></td>
              <td><span class="heat heat-0">N/A</span></td>
            </tr>
            <tr>
              <td class="num">5</td>
              <td class="org">{{ t('orgIssue5n') }}</td>
              <td>{{ t('orgIssue5w') }}</td>
              <td><Bar :pct="48" variant="warn" /></td>
              <td><span class="heat heat-4">+3</span></td>
            </tr>
          </tbody>
        </table>
        </div>
      </Card>

      <!-- Coverage vs reference -->
      <!-- Availability — headline counts only; the detail lives in the source files -->
      <!-- While the stats payload is in flight, stand the four panels up with
           their real headings so the page does not reflow as each arrives. -->
      <template v-if="loading">
        <Card v-for="dim in DIMENSION_ORDER" :key="dim" class="mt" :kicker="t(labelKey('dim', dim))">
          <Skeleton height="1rem" class="mt-sm" />
          <Skeleton width="80%" height="1rem" class="mt-sm" />
          <Skeleton height="2.4rem" class="mt-sm" />
        </Card>
      </template>

      <Card v-if="availabilityStats.length && !loading" :class="['mt', cardTone('availability')]" :kicker="t('dimAvailability')" :id="`dimension-availability`" tabindex="-1">
        <template #kicker-help>
          <button
            type="button" class="indicator-cell__help"
            :aria-label="t('orgDimensionHelpFor', { name: t(labelKey('dim', 'availability')) })"
            @click="detailDimension = 'availability'"
          >?</button>
        </template>
        <template v-if="bandFor('availability')" #kicker-actions>
          <DimensionBand :category="bandFor('availability')" :tooltips="dimensionStarTooltips()" />
        </template>
        <div class="measure-grid measure-grid--3 mt-sm">
          <div v-for="stat in availabilityStats" :key="stat.key" class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ stat.label }}</span>
              <span class="measure__value" :class="stat.ok ? 'is-ok' : `is-${stat.variant}`">
                {{ stat.value }}
              </span>
            </div>
            <div v-if="stat.okPct !== null" class="avail-bar">
              <!-- BTooltip renders its target unwrapped, so the flex sizing has to go
                   on the target itself — on the BTooltip it lands on the popover. -->
              <BTooltip
                v-if="stat.okPct > 0"
                :title="t('availTipOk', { n: (stat.total - stat.affected).toLocaleString(), total: stat.total.toLocaleString() })"
                placement="top" noninteractive
              >
                <template #target>
                  <BProgress
                    :max="100" height="1rem" class="avail-bar__seg"
                    :style="{ flex: `${stat.okPct} 0 0%` }"
                    :aria-label="t('availTipOk', {
                      n: (stat.total - stat.affected).toLocaleString(),
                      total: stat.total.toLocaleString(),
                    })"
                  >
                    <BProgressBar :value="100" variant="success" />
                  </BProgress>
                </template>
              </BTooltip>
              <BTooltip
                v-if="stat.affectedPct > 0"
                :title="t('availTipAffected', { n: stat.affected.toLocaleString(), total: stat.total.toLocaleString() })"
                placement="top" noninteractive
              >
                <template #target>
                  <BProgress
                    :max="100" height="1rem" class="avail-bar__seg"
                    :style="{ flex: `${stat.affectedPct} 0 0%` }"
                    :aria-label="t('availTipAffected', {
                      n: stat.affected.toLocaleString(),
                      total: stat.total.toLocaleString(),
                    })"
                  >
                    <BProgressBar :value="100" :variant="stat.variant === 'warn' ? 'warning' : 'danger'" />
                  </BProgress>
                </template>
              </BTooltip>
            </div>
            <p v-if="stat.note" class="measure__note">{{ stat.note }}</p>
          </div>
        </div>

        <ValidatorErrorRules
          v-if="stats?.validationSummary?.errorRules.length"
          :rules="stats.validationSummary.errorRules" class="mt-sm"
        />
        <p v-if="stats?.adjustedFilesWithErrors" class="comp-source">{{ t('availAdjusted') }}</p>
        <p class="coverage-note mt-sm">
          <a :href="validatorUrl" target="_blank" rel="noopener">{{ t('availValidatorLink') }}</a>
        </p>
      </Card>

      <!-- Timeliness — update cadence and how current the data is -->
      <Card v-if="timelinessPanel" :class="['mt', cardTone('timeliness')]" :kicker="t('dimTimeliness')" :id="`dimension-timeliness`" tabindex="-1">
        <template #kicker-help>
          <button
            type="button" class="indicator-cell__help"
            :aria-label="t('orgDimensionHelpFor', { name: t(labelKey('dim', 'timeliness')) })"
            @click="detailDimension = 'timeliness'"
          >?</button>
        </template>
        <template v-if="bandFor('timeliness')" #kicker-actions>
          <DimensionBand :category="bandFor('timeliness')" :tooltips="dimensionStarTooltips()" />
        </template>

        <div class="measure-grid mt-sm">
          <!-- Each measure sits with the evidence behind it: frequency is how
               often files change, time lag is how current the data in them is. -->
          <!-- Gated on the verdict, not on the month strip below it: a
               publisher with no updates in the last twelve months still has a
               frequency, and hiding the measure left an empty panel. -->
          <div v-if="timelinessPanel.frequency" class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ t('orgTlFrequency') }}</span>
              <span class="measure__value">{{ timelinessPanel.frequency }}</span>
            </div>
            <!-- Decoration: the note under it states the same thing in words, and
                 the per-month figures are in tooltips a pointer alone can reach. -->
            <div v-if="timelinessPanel.updates.length" class="month-strip__cells" aria-hidden="true">
              <BTooltip
                v-for="m in timelinessPanel.updates" :key="m.month"
                :title="`${m.month} — ${t('orgTlUpdatesCount', { n: m.count })}`"
                placement="top" noninteractive
              >
                <template #target>
                  <span class="month-strip__cell" :class="{ 'is-active': m.active }" />
                </template>
              </BTooltip>
            </div>
            <p v-if="timelinessPanel.updates.length" class="measure__note">
              {{ t('orgTlUpdates') }} · {{ t('orgTlOfMonths', { n: timelinessPanel.monthsActive }) }}
            </p>
            <p v-else class="measure__note">{{ t('orgTlNoUpdates') }}</p>
          </div>

          <div v-if="timelinessPanel.timeLag || !timelinessPanel.timeLagMeasurable" class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ t('orgTlTimeLag') }}</span>
              <span v-if="timelinessPanel.timeLag" class="measure__value">{{ timelinessPanel.timeLag }}</span>
              <span v-else class="measure__value measure__value--muted">{{ t('orgTlNotMeasurable') }}</span>
            </div>
            <!-- Decoration: the note under it states the same thing in words, and
                 the per-month figures are in tooltips a pointer alone can reach. -->
            <div v-if="timelinessPanel.txns.length" class="month-strip__bars" aria-hidden="true">
              <BTooltip
                v-for="m in timelinessPanel.txns" :key="m.month"
                :title="`${m.month} — ${t('orgTlTxnsCount', { n: m.count.toLocaleString() })}`"
                placement="top" noninteractive
              >
                <template #target>
                  <span class="month-strip__bar" :style="{ height: Math.max(3, m.pct) + '%' }" />
                </template>
              </BTooltip>
            </div>
            <p v-if="timelinessPanel.txns.length" class="measure__note">
              {{ t('orgTlTransactions') }} · {{ t('orgTlOfMonths', { n: timelinessPanel.monthsWithData }) }}
            </p>
            <p v-else class="measure__note">{{ t('orgTlNoTransactions') }}</p>
          </div>
        </div>

        <p v-if="mostRecentTransaction" class="coverage-note">
          {{ t('orgMostRecentTransaction') }}: {{ mostRecentTransaction }}
        </p>

      </Card>

      <!-- Coverage vs reference — real figures from the dashboard-coverage dataset -->
      <Card
        v-if="coverage && (coverage.hasReference || coverage.quartersByYear)"
        :class="['mt', cardTone('coverage')]" :kicker="t('dimCoverage')"
        :id="`dimension-coverage`" tabindex="-1"
      >
        <template #kicker-help>
          <button
            type="button" class="indicator-cell__help"
            :aria-label="t('orgDimensionHelpFor', { name: t(labelKey('dim', 'coverage')) })"
            @click="detailDimension = 'coverage'"
          >?</button>
        </template>
        <template v-if="bandFor('coverage')" #kicker-actions>
          <DimensionBand :category="bandFor('coverage')" :tooltips="dimensionStarTooltips()" />
        </template>
        <div class="measure-grid mt-sm">
          <!-- Coverage: IATI spending against the reference total.
               94 of the 381 publishers with a reference source have no
               reference figure at all — 80 of them Dutch publishers that carry
               nl_charities as a source but are not in the CBF register. There
               is nothing to compare against, which is not the same as scoring
               zero, so the measure says so rather than showing a bar. -->
          <div v-if="!coverage.hasReference" class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ t('subCoverage') }}</span>
            </div>
            <p class="measure__note">{{ t('orgCovNoReference') }}</p>
            <p class="measure__note mt-sm">{{ t('orgCovNoReferenceDetail') }}</p>
            <p class="measure__note mt-sm">
              <a href="https://iati.github.io/dashboard-coverage/methodology" target="_blank" rel="noopener">
                {{ t('orgCovMethodology') }}
              </a>
            </p>
          </div>
          <div v-else class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ t('subCoverage') }}</span>
              <span class="measure__value">{{ coverage.coveragePercent }}%</span>
            </div>
            <Bar
              :pct="coverage.coveragePercent" variant="good" label="" height="1rem"
              :aria-label="t('ariaCoverageBar', { pct: coverage.coveragePercent })"
            />
            <p class="measure__note measure__note--split">
              <span>
                <!-- Same pair as the details box, in the currency the ratio
                     was computed in; see coveragePair for when that is USD. -->
                {{ t('orgCovOfReference', {
                  spend: coveragePair.iati,
                  reference: coveragePair.reference,
                }) }}
                <!-- The year the reference figure is for. 131 of 381 publishers
                     have none — every nl_charities one, plus a few UK/US
                     charities — so it is omitted rather than shown empty. -->
                <template v-if="coverage.referenceYear">· {{ coverage.referenceYear }}</template>
              </span>
              <button type="button" class="link-button" @click="coverageDetails = true">
                {{ t('orgCovMoreDetails') }}
              </button>
            </p>
            <!-- Where several organisations sit under one reference figure, each
                 is divided by the whole of it. UN (Secretariat) reads 0.013%
                 across four publishers, which reads as a fault unless this is
                 said next to the number rather than inside the modal. -->
            <p v-if="coverage.publishersSharingReference > 1" class="measure__note">
              {{ t('orgCovShared', { n: coverage.publishersSharingReference }) }}
            </p>
          </div>

          <!-- Disaggregation: quarters actually reported in, by year -->
          <div v-if="coverage.quartersByYear" class="measure">
            <div class="measure__head">
              <span class="measure__label">{{ t('subDisaggregation') }}</span>
              <span class="measure__value">
                {{ t('orgCovQuartersValue', { n: coverage.quartersPerYear }) }}
              </span>
            </div>
            <div class="quarter-grid">
              <div v-for="(n, year) in coverage.quartersByYear" :key="year" class="quarter-grid__year">
                <!-- A count, not a calendar: the API says how many quarters of
                     the year have spending, not which ones. -->
                <span
                  class="quarter-grid__meter"
                  role="img" :aria-label="t('ariaQuartersYear', { year, n })"
                >
                  <span class="quarter-grid__fill" :style="{ width: `${(n / 4) * 100}%` }" />
                </span>
                <span class="quarter-grid__label">{{ year }} · {{ t('orgTestCount', { n, total: 4 }) }}</span>
              </div>
            </div>
            <p class="measure__note">
              {{ t('orgCovQuartersNote', {
                n: coverage.totalQuarters,
                total: (coverage.yearsReporting || 0) * 4,
                years: t('orgCovYearsCount', coverage.yearsReporting || 0),
              }) }}
            </p>
          </div>
        </div>


        <!-- BModal teleports to <body>, outside .iati-design-system--enabled, so
             neither the design system's styles nor our overrides reach it. Put
             the wrapper class on the modal itself rather than restyling it. -->
        <BModal
          v-model="coverageDetails"
          :title="t('orgCovDetailsTitle')"
          modal-class="iati-design-system--enabled"
        >
          <template #footer>
            <button type="button" class="iati-button" @click="coverageDetails = false">
              {{ t('orgCovClose') }}
            </button>
          </template>
          <!-- Every field here comes from the reference figure, so without one
               they are all null — and labelKey on a null source threw, taking
               the whole page down for the ~505 publishers in that state. -->
          <p v-if="!coverage.hasReference" class="coverage-note">
            {{ t('orgCovNoReference') }}
          </p>
          <dl v-else class="coverage-meta">
            <div class="coverage-meta__entity">
              <dt>{{ t('orgCovEntity') }}</dt>
              <dd>{{ coverage.referenceEntity }}</dd>
            </div>
            <div class="coverage-meta__row">
              <div>
                <dt>{{ t('orgCovSource') }}</dt>
                <dd>{{ t(labelKey('coverageSource', coverage.referenceSource)) }}</dd>
              </div>
              <!-- The charity registers report each organisation's own
                   accounting period rather than a calendar year, so name the
                   period end when there is one. -->
              <div v-if="coverage.referencePeriodEnd">
                <dt>{{ t('orgCovPeriodEnd') }}</dt>
                <dd>{{ referencePeriodEndLabel }}</dd>
              </div>
              <div v-else-if="coverage.referenceYear">
                <dt>{{ t('orgCovYear') }}</dt>
                <dd>{{ coverage.referenceYear }}</dd>
              </div>
              <div>
                <dt>{{ t('orgCovCurrency') }}</dt>
                <dd>{{ coverage.referenceCurrency }}</dd>
              </div>
              <div v-if="coverage.coverageBasis">
                <dt>{{ t('orgCovBasis') }}</dt>
                <dd>{{ t(labelKey('coverageBasis', coverage.coverageBasis)) }}</dd>
              </div>
            </div>
            <div class="coverage-meta__row">
              <div>
                <dt>{{ t('orgCovIatiLabel') }}</dt>
                <dd>{{ coveragePair.iati }}</dd>
              </div>
              <div>
                <dt>{{ t('orgCovRefLabel') }}</dt>
                <dd>{{ coveragePair.reference }}</dd>
              </div>
            </div>
          </dl>

          <!-- Only where the reference is an accounting period: that is what
               makes this figure cover different months than the chart above. -->
          <p v-if="coverage.referencePeriodEnd" class="coverage-note mt-sm">
            {{ t('orgCovPeriodNote', { entity: coverage.referenceEntity }) }}
          </p>
          <p v-if="coverage.publishersSharingReference > 1" class="coverage-note mt-sm">
            {{ t('orgCovShared', { n: coverage.publishersSharingReference }) }}
          </p>
          <p v-if="coverageGenerated" class="coverage-note">
            {{ t('orgCovGenerated', { date: coverageGenerated }) }}
          </p>
          <!-- What this modal cannot cover: which period each source compares,
               gross vs net, the EU handling, and why a zero with no reference is
               not a measured zero. Complements methodology.json, which describes
               the scoring thresholds rather than how the number is derived. -->
          <p class="coverage-note">
            <a href="https://iati.github.io/dashboard-coverage/methodology" target="_blank" rel="noopener">
              {{ t('orgCovMethodology') }}
            </a>
          </p>
        </BModal>

      </Card>
      <!-- Activity checks, straight from stats.gherkin_tests -->
      <Card v-if="tests.length" :class="['mt', cardTone('comprehensiveness')]" :kicker="t('dimComprehensiveness')" :id="`dimension-comprehensiveness`" tabindex="-1">
        <template v-if="bandFor('comprehensiveness')" #kicker-actions>
          <DimensionBand :category="bandFor('comprehensiveness')" :tooltips="dimensionStarTooltips()" />
        </template>
        <div class="comprehensiveness-grid mt-sm">
        <div v-for="group in indicatorGroups" :key="group.key" class="comprehensiveness-grid__panel">
          <div class="indicator-group-heading">
            <span>{{ group.label }}</span>
            <span v-if="group.category" class="indicator-group-heading__score">
              <span v-if="group.value !== null" class="indicator-group-heading__pct">{{ group.value }}%</span>
              <span class="indicator-group-heading__band">{{ t(labelKey('category', group.category)) }}</span>
              <Stars
                :category="group.category" size="md" decorative
                :tooltips="starTooltips(group.key)"
              />
            </span>
          </div>
          <p v-if="!group.items.length" class="coverage-note">{{ t('orgNoTests') }}</p>
          <div v-else class="iati-table iati-table--compact">
            <BTable
              small
              :items="group.items"
              :fields="INDICATOR_FIELDS"
              v-model:sort-by="testsSortBy"
              v-model:expanded-items="expandedIndicators"
              primary-key="id"
            >
              <!-- Named for a screen reader, but the word itself would wrap
                   badly in a 34px column, so it is visually hidden. -->
              <template #head(expand)="{ label }">
                <span class="visually-hidden">{{ label }}</span>
              </template>
              <template #cell(expand)="{ toggleExpansion, expansionShowing }">
                <!-- A drawn chevron that turns, rather than the ▸ character:
                     the glyph read as decoration and nothing suggested the row
                     opened. Same reasoning as the stars. -->
                <button
                  type="button" class="expander"
                  :class="{ 'expander--open': expansionShowing }"
                  :aria-expanded="expansionShowing"
                  :aria-label="t('orgShowTests')"
                  @click="toggleExpansion()"
                >
                  <svg class="expander__chevron" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                    <path d="M5.3 3.3a1 1 0 0 1 1.4 0l4 4a1 1 0 0 1 0 1.4l-4 4a1 1 0 1 1-1.4-1.4L8.6 8 5.3 4.7a1 1 0 0 1 0-1.4z"/>
                  </svg>
                </button>
              </template>
              <template #cell(indicator)="{ item }">
                <span class="indicator-cell">
                  <!-- The curated name where there is one; the API's humanised
                       group id is the fallback for an indicator added upstream
                       before it has been named here. -->
                  <span class="org">
                    <span class="indicator-cell__number">{{ indicatorNumber(item.groupId) }}</span>
                    {{ indicatorName(item.groupId) ?? item.indicator }}
                  </span>
                  <!-- Right-aligned so the names stay scannable down the column -->
                  <button
                    v-if="indicatorHelp(item.groupId)"
                    type="button" class="indicator-cell__help"
                    :aria-label="t('orgIndicatorHelpFor', { name: indicatorName(item.groupId) ?? item.indicator })"
                    @click.stop="detailIndicator = item.groupId"
                  >?</button>
                </span>
              </template>
              <template #cell(value)="{ item }">
                <div v-if="item.value === null" class="check-score">
                  <span class="check-score__na">{{ notApplicableLabel(item.component) }}</span>
                </div>
                <div v-else class="check-score">
                  <BProgress
                    class="check-score__bar" :max="100" height=".9rem"
                    :aria-label="t('ariaIndicatorBar', { name: item.indicator, pct: item.value })"
                  >
                    <BProgressBar :value="item.value" :variant="testVariant(item.value)" />
                  </BProgress>
                  <span class="check-score__pct">{{ item.value }}%</span>
                </div>
              </template>
              <template #row-expansion="{ item }">
                <ul class="test-list">
                  <!-- A test with a stated reason for having no result puts the
                       reason on its own line, since it is a full sentence. -->
                  <li
                    v-for="test in item.tests" :key="test.id" class="test-list__item"
                    :class="{ 'test-list__item--reason': !test.denominator && notAssessedReason(test) }"
                  >
                    <span class="test-list__name">
                      {{ testName(test.name) ?? test.name }}
                      <!-- The same check at each hierarchy level, for a
                           publisher with more than one. -->
                      <span
                        v-for="byLevel in test.byLevel" :key="byLevel.level"
                        class="test-list__level"
                      >{{ levelLabel(byLevel) }}</span>
                    </span>
                    <!-- Each check has its own denominator: `None` excludes the
                         activities it does not apply to, so this is not the
                         publisher's activity count and varies check to check. -->
                    <!-- A ratio-based check has no counts behind it, so the
                         "n of total" would read as "0.68 of 1". -->
                    <span
                      v-if="test.denominator && !test.ratio"
                      class="test-list__count"
                      :title="test.notApplicable
                        ? t('orgTestExcluded', { n: test.notApplicable.toLocaleString() })
                        : undefined"
                    >
                      {{ t('orgTestCount', {
                        n: test.numerator.toLocaleString(),
                        total: test.denominator.toLocaleString(),
                      }) }}
                    </span>
                    <div class="test-list__score">
                      <!-- Nothing this check applies to: "0 of 0" and a bare "%"
                           read as a failure rather than as not assessed. -->
                      <div v-if="!test.denominator" class="check-score">
                        <span class="check-score__na">{{ notAssessedReason(test) ?? notApplicableLabel(test.component) }}</span>
                      </div>
                      <div v-else class="check-score">
                        <BProgress
                          class="check-score__bar" :max="100" height=".7rem"
                          :aria-label="t('ariaIndicatorBar', { name: testName(test.name) ?? test.name, pct: test.value })"
                        >
                          <BProgressBar :value="test.value" :variant="testVariant(test.value)" />
                        </BProgress>
                        <span class="check-score__pct">{{ test.value }}%</span>
                      </div>
                    </div>
                  </li>
                </ul>
              </template>
            </BTable>
          </div>
        </div>
        </div>
        <!-- Under the grid rather than above it: it explains what has just been
             read, and at the top it pushed the four panels down the page. -->
        <p v-if="comprehensivenessSource" class="comp-source">
          {{ comprehensivenessSource }}
          <!-- Only when the sentence names a current-activity count, since
               that is the phrase the link explains. -->
          <template v-if="stats?.currentActivities != null && !stats.adjustedFigures">
            {{ t('orgCompSourceAllActivities') }}
          </template>
          <NuxtLink v-if="stats?.currentActivities != null" to="/about#current-activities">
            {{ t('orgCompSourceCurrentLink') }}
          </NuxtLink>
        </p>
        <p v-if="stats?.adjustedFigures" class="comp-source">
          {{ t('orgCompAdjusted') }}
          <template v-if="adjustedDownloadedLabel && adjustedCalculatedLabel">
            {{ t('orgCompAdjustedCalculated', { calculated: adjustedCalculatedLabel, date: adjustedDownloadedLabel }) }}
          </template>
          <template v-else-if="adjustedDownloadedLabel">
            {{ t('orgCompAdjustedDownloaded', { date: adjustedDownloadedLabel }) }}
          </template>
        </p>
        <p v-if="hierarchyNote" class="comp-source">
          {{ hierarchyNote }}
          <button
            v-if="hierarchyExclusionRows.length" type="button" class="link-button"
            @click="hierarchyDetails = true"
          >
            {{ t('orgHierarchyDetailsLink') }}
          </button>
        </p>

        <!-- Which indicators are not assessed at which hierarchy level. The
             wrapper class is on the modal for the same reason as the coverage
             one above. -->
        <BModal
          v-model="hierarchyDetails"
          :title="t('orgHierarchyDetailsTitle')"
          size="lg"
          modal-class="iati-design-system--enabled"
        >
          <template #footer>
            <button type="button" class="iati-button" @click="hierarchyDetails = false">
              {{ t('orgCovClose') }}
            </button>
          </template>
          <div class="iati-table">
            <table class="hierarchy-table">
              <thead>
                <tr>
                  <th scope="col">{{ t('orgColIndicator') }}</th>
                  <th v-for="{ level, activities } in stats.activitiesByLevel" :key="level" scope="col">
                    {{ t('orgHierarchyLevel', { level }) }}
                    <span class="hierarchy-table__count">
                      {{ t('orgHierarchyActivities', { n: activities.toLocaleString() }, activities) }}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in hierarchyExclusionRows" :key="row.key">
                  <th scope="row">{{ row.number }} {{ row.name }}</th>
                  <td
                    v-for="(assessed, i) in row.assessed" :key="i"
                    :class="{ 'hierarchy-table__excluded': !assessed }"
                  >
                    {{ t(assessed ? 'orgHierarchyAssessed' : 'orgHierarchyNotAssessed') }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="coverage-note">{{ t('orgHierarchyOthers', { email: SUPPORT_EMAIL }) }}</p>
        </BModal>

        <BModal
          :model-value="detailIndicator !== null"
          :title="detailIndicator ? `${indicatorNumber(detailIndicator)} ${indicatorName(detailIndicator) ?? ''}` : ''"
          modal-class="iati-design-system--enabled" size="lg" scrollable
          @update:model-value="open => { if (!open) detailIndicator = null }"
        >
          <template #footer>
            <button type="button" class="iati-button" @click="detailIndicator = null">
              {{ t('orgCovClose') }}
            </button>
          </template>
          <!-- Keyed so each indicator starts with its definitions closed. -->
          <IndicatorDetail v-if="detailIndicator" :id="detailIndicator" :key="detailIndicator">
            <template #links>
              <NuxtLink :to="{ path: '/about', hash: `#${detailIndicator}` }">{{ t('detailSeeAll') }}</NuxtLink>
            </template>
          </IndicatorDetail>
        </BModal>
      </Card>

      <!-- Outside the panels, so it is there whichever of them are shown. -->
      <BModal
        :model-value="detailDimension !== null"
        :title="detailDimension ? t(labelKey('dim', detailDimension)) : ''"
        modal-class="iati-design-system--enabled" size="lg" scrollable
        @update:model-value="open => { if (!open) detailDimension = null }"
      >
        <template #footer>
          <button type="button" class="iati-button" @click="detailDimension = null">
            {{ t('orgCovClose') }}
          </button>
        </template>
        <DimensionDetail v-if="detailDimension" :id="detailDimension" />
        <p class="coverage-note">
          <NuxtLink to="/about">{{ t('orgDimensionSeeAll') }}</NuxtLink>
        </p>
      </BModal>

      </div>
    </main>
  </div>
</template>
