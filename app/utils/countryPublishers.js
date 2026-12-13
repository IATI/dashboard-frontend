/**
 * The tables on a country page, worked out from the country's spending file and
 * the publishers' assessments.
 *
 * A country file lists every publisher with spending in the country in any of
 * the last five years:
 *
 *   { publisher_slug, publisher_name, iati_average_usd,
 *     crs_entity_id, crs_entity, crs_average_usd, publishers_sharing_crs_entity }
 *
 * Both amounts are yearly averages over five years. `iati_average_usd` is what
 * the publisher's own IATI data reports. The three `crs_` fields are what the
 * OECD Creditor Reporting System reports for the donor or agency the publisher
 * is matched to, and are null for a publisher that does not report to it.
 *
 * `source` is 'iati' or 'crs', and decides which of the two amounts publishers
 * are sorted and weighted by.
 */

export const ASSESSED_DIMENSIONS = ['availability', 'timeliness', 'coverage', 'comprehensiveness']

const REACHES_GOOD = new Set(['good', 'very_good', 'excellent'])

/**
 * Each publisher's CRS spending, by slug.
 *
 * The CRS reports one amount for a donor or agency, and the file repeats it on
 * every publisher matched to that one. It is split between them in proportion
 * to their IATI spending in the country, or equally where none of them has
 * any, so that it is counted once in the country's total.
 */
function crsSpendingBySlug(publishers) {
  const groups = new Map()
  for (const publisher of publishers.filter(p => p.crs_average_usd)) {
    const group = groups.get(publisher.crs_entity_id) ?? []
    groups.set(publisher.crs_entity_id, [...group, publisher])
  }

  const spending = {}
  for (const group of groups.values()) {
    const iatiTotal = group.reduce((sum, p) => sum + (p.iati_average_usd || 0), 0)
    for (const publisher of group) {
      const part = iatiTotal ? (publisher.iati_average_usd || 0) / iatiTotal : 1 / group.length
      spending[publisher.publisher_slug] = publisher.crs_average_usd * part
    }
  }
  return spending
}

function row(publisher, spending, total, assessments, source) {
  return {
    slug: publisher.publisher_slug,
    name: publisher.publisher_name || publisher.publisher_slug,
    spending,
    share: total ? spending / total : null,
    assessments: assessments?.[publisher.publisher_slug] ?? null,
    // Whether the amount is a CRS figure split between several publishers.
    sharesCrsEntity: source === 'crs' && (publisher.publishers_sharing_crs_entity || 1) > 1,
  }
}

const bySpending = (a, b) => b.spending - a.spending

/**
 * The publishers with spending under `source`, largest first, each with its
 * share of their total and its assessments (null for a publisher with none).
 */
export function publisherRows(file, assessments, source) {
  const publishers = file?.publishers ?? []
  const crsSpending = source === 'crs' ? crsSpendingBySlug(publishers) : null
  const withSpending = publishers
    .map(publisher => [publisher, crsSpending ? crsSpending[publisher.publisher_slug] : publisher.iati_average_usd])
    .filter(([, spending]) => spending)
  const total = withSpending.reduce((sum, [, spending]) => sum + spending, 0)
  return withSpending.map(([publisher, spending]) => row(publisher, spending, total, assessments, source)).sort(bySpending)
}

/**
 * Publishers that the CRS has no figure for, with their IATI spending, largest
 * first. Shown beside the CRS table and never mixed into it.
 */
export function publishersOutsideCrs(file, assessments) {
  const outside = (file?.publishers ?? []).filter(p => !p.crs_average_usd && p.iati_average_usd)
  const total = outside.reduce((sum, p) => sum + p.iati_average_usd, 0)
  return outside.map(p => row(p, p.iati_average_usd, total, assessments, 'iati')).sort(bySpending)
}

/** Donors and agencies the CRS reports spending for that no IATI publisher is matched to. */
export function crsEntitiesWithoutPublisher(file) {
  return (file?.crs_entities_without_publisher ?? [])
    .filter(entity => entity.crs_average_usd)
    .map(entity => ({
      id: `${entity.crs_donor_code}-${entity.crs_agency_code}`,
      name: entity.crs_entity,
      spending: entity.crs_average_usd,
    }))
    .sort(bySpending)
}

/**
 * How much of the rows' spending comes from publishers assessed as Good or better,
 * overall and on each dimension.
 *
 * Only assessed publishers are counted, and a dimension only among publishers it
 * is measured for; `assessedShare` says how much of the spending that is. Each
 * share is null when no spending is assessed.
 */
export function goodOrBetterShares(rows) {
  const total = rows.reduce((sum, r) => sum + r.spending, 0)
  const assessed = rows.filter(r => r.assessments)
  const assessedTotal = assessed.reduce((sum, r) => sum + r.spending, 0)

  const share = name => {
    const measured = assessed.filter(r => r.assessments[name])
    const measuredTotal = measured.reduce((sum, r) => sum + r.spending, 0)
    if (!measuredTotal) return null
    const good = measured.filter(r => REACHES_GOOD.has(r.assessments[name])).reduce((sum, r) => sum + r.spending, 0)
    return good / measuredTotal
  }

  return {
    assessedShare: total ? assessedTotal / total : null,
    overall: share('overall'),
    ...Object.fromEntries(ASSESSED_DIMENSIONS.map(name => [name, share(name)])),
  }
}
