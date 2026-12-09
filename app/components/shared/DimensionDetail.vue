<script setup>
/**
 * How one dimension is assessed: why it matters, how its components combine,
 * and what each component asks for at each category.
 *
 * The thresholds come from the same methodology.json the assessment is scored
 * against, so a threshold change cannot leave this stating the old one.
 */
import methodology from '~~/sample-data/methodology.json'

const props = defineProps({
  id: { type: String, required: true },
})

const { t } = useI18n({ useScope: 'global' })
const { componentHelp } = useIndicatorHelp()

const BANDS = ['good', 'very_good', 'excellent']

// `note` says how the components combine, where it is more than "all of them".
const DIMENSIONS = {
  availability:      { why: 'aboutDimAvailabilityWhy', note: 'aboutDimAvailabilityRule',
    components: ['downloadable', 'no_critical_errors', 'no_errors'] },
  timeliness:        { why: 'aboutDimTimelinessWhy', note: 'aboutDimTimelinessRule',
    components: ['frequency', 'timeliness'] },
  coverage:          { why: 'aboutDimCoverageWhy',
    components: ['coverage', 'disaggregation'] },
  comprehensiveness: { why: 'aboutDimComprehensivenessWhy',
    components: ['organisation_fields', 'basic_fields', 'financial_fields', 'advanced_fields'] },
}

/**
 * How one component's requirement for one band reads.
 *
 * Empty string, not a dash, where a band asks nothing of a component: the
 * cell is genuinely blank. Organisation fields and advanced fields have no
 * "good" threshold, because the first star does not require them.
 */
function threshold(componentId, band) {
  const meta = methodology.components[componentId]
  const value = meta?.thresholds?.[band]
  if (value === undefined) return ''
  if (meta.unit === 'percent') return `${value}%`
  if (meta.unit === 'count')   return t('aboutThresholdQuarters', { n: value })
  if (meta.unit === 'boolean') return t('aboutThresholdAll')
  // A ceiling rather than a floor: the share of files that may have an error.
  if (meta.unit === 'max_share') {
    return value === 0 ? t('aboutThresholdNoFiles') : t('aboutThresholdMaxShare', { value })
  }
  return t(labelKey('value', value))
}

/**
 * Collapses a run of identical requirements into one cell spanning them.
 *
 * Several components ask the same thing of more than one category, and
 * repeating the words across a row reads as separate requirements that happen
 * to coincide. One cell spanning the columns says what is actually true.
 *
 * Blanks never merge. An empty cell means that category asks nothing of this
 * component, and two categories asking nothing are not one shared requirement.
 */
function mergeRuns(values) {
  const out = []
  for (const text of values) {
    const last = out.at(-1)
    if (last && text && last.text === text) last.span++
    else out.push({ text, span: 1 })
  }
  return out
}

const dimension = computed(() => DIMENSIONS[props.id])
const label = computed(() => t(labelKey('dim', props.id)))
const rows = computed(() => dimension.value.components.map(id => ({
  id,
  label: t(labelKey('sub', id)),
  help: componentHelp(id),
  cells: mergeRuns(BANDS.map(band => threshold(id, band))),
})))
</script>

<template>
  <div class="dimension-detail">
    <p class="about-dimension__why">{{ t(dimension.why) }}</p>
    <p v-if="dimension.note" class="about-dimension__why">{{ t(dimension.note) }}</p>
    <div class="iati-table">
      <table class="about-table">
        <caption class="visually-hidden">{{ label }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ t('aboutColComponent') }}</th>
            <th scope="col" class="about-table__measures">{{ t('aboutColMeasures') }}</th>
            <th v-for="(band, i) in BANDS" :key="band" scope="col" class="about-table__band">
              <span class="about-table__band-name">{{ t(labelKey('category', band)) }}</span>
              <Stars :category="band" size="sm" decorative />
              <span class="visually-hidden">{{ i + 1 }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <th scope="row">{{ row.label }}</th>
            <td class="about-table__measures">{{ row.help }}</td>
            <td
              v-for="(cell, i) in row.cells" :key="i"
              :colspan="cell.span > 1 ? cell.span : undefined"
              class="about-table__band"
            >
              <span v-if="cell.text">{{ cell.text }}</span>
              <span v-else class="about-table__blank">
                <span class="visually-hidden">{{ t('aboutThresholdNotRequired') }}</span>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <DimensionMore :id="id" />
  </div>
</template>
