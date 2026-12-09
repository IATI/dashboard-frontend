<script setup>
/**
 * A brief explanation of the methodology, for publishers arriving from the
 * consultation email.
 *
 * Short by design: it is the one-page account of how an assessment is reached,
 * the full reasoning lives in the proposal document, which is linked. The two
 * things it does carry in full are the thresholds and the indicator
 * descriptions, because those are what someone looking at their own assessment
 * needs in front of them.
 *
 * Both tables are generated rather than written out: the thresholds by
 * DimensionDetail, from the same methodology.json the assessment is scored
 * against, and the indicator rows from the framework's own list and the shared
 * description file.
 */
definePageMeta({ active: 'about' })
const { t } = useI18n({ useScope: 'global' })
const { full: fullSite } = usePreviewScope()
const { seesAll } = useAccess()
const { indicatorHelp, indicatorNote, componentHelp, indicatorName } = useIndicatorHelp()

// Mirrors the organisation page's panel order, so the dimensions read the same
// way in both places.
const DIMENSIONS = ['availability', 'timeliness', 'coverage', 'comprehensiveness']

// Computed, not a plain array: t() in a one-off .map runs at setup and keeps
// whatever the locale was then, so switching language left these labels behind
// while the descriptions beside them, translated in the template, updated.
const CATEGORIES = [
  { category: 'needs_improvement', what: 'aboutCategoryNeedsImprovementWhat' },
  { category: 'good',              what: 'aboutCategoryGoodWhat' },
  { category: 'very_good',         what: 'aboutCategoryVeryGoodWhat' },
  { category: 'excellent',         what: 'aboutCategoryExcellentWhat' },
]
const categories = computed(() =>
  CATEGORIES.map(r => ({ ...r, label: t(labelKey('category', r.category)) })))

// One flat list, with a sub-heading row per component, so the whole set can be
// read down the page or scanned by number.
const indicatorGroups = computed(() => FRAMEWORK_INDICATORS.map(group => ({
  id: group.component,
  label: t(labelKey('sub', group.component)),
  help: componentHelp(group.component),
  rows: group.ids.map(id => ({
    id,
    number: indicatorNumber(id),
    name: indicatorName(id),
    help: indicatorHelp(id),
    note: indicatorNote(id),
  })),
})))

// Whether the indicator table also shows each indicator's tests and their
// definitions. A link to one indicator, such as /about#2.8_sector, opens them.
const route = useRoute()
const isIndicator = hash => FRAMEWORK_INDICATORS.some(group => group.ids.includes(hash.slice(1)))
const fullDetail = ref(isIndicator(route.hash))
const detailOptions = computed(() => [
  { text: t('aboutSummary'), value: false },
  { text: t('aboutFullDetail'), value: true },
])
onMounted(() => {
  if (fullDetail.value) nextTick(() => document.getElementById(route.hash.slice(1))?.scrollIntoView())
})

const FRAMEWORK_URL = 'https://connect.iatistandard.org/post/reimagining-data-quality-consultation-new-metrics-and-dashbaord-13842373'
// Where the consultation happens: one issue per indicator and per component.
const TESTS_URL = 'https://github.com/IATI/dashboard-tests'
// The reference sources, how periods are matched, and the total-budget
// fallback — all set out in full rather than summarised here.
const COVERAGE_URL = 'https://iati.github.io/dashboard-coverage/methodology/'
const VALIDATOR_URL = 'https://validator.iatistandard.org/'
</script>

<template>
  <div>
    <Crumbs :path="[
      { label: t('breadPublishingQuality'), href: fullSite && seesAll ? '/' : null },
      { label: t('aboutBreadcrumb') },
    ]" />
    <TitleBar :eyebrow="t('aboutEyebrow')" :title="t('aboutTitle')" />

    <main class="main">
      <p class="about-lead">{{ t('aboutLead') }}</p>

      <!-- First, before any of the detail: what organisations are asked to do. -->
      <BAlert :model-value="true" variant="warning" class="about-draft">
        <h2 class="about-draft__title">{{ t('aboutDraftTitle') }}</h2>
        <p>{{ t('aboutDraftBody') }}</p>
        <!-- GitHub first: issues are raised there, one per indicator and per
             component. The support address is the fallback for anyone who
             cannot use it, rather than the first thing offered. The link sits
             inside the sentence as a slot rather than trailing it, so a
             translation can place it where its grammar needs. -->
        <i18n-t keypath="aboutDraftFeedback" tag="p" scope="global">
          <template #github>
            <a :href="FEEDBACK_URL">{{ t('aboutDraftGithubLink') }}</a>
          </template>
        </i18n-t>
        <p class="mb-0">
          {{ t('aboutDraftMore') }}
          <a :href="`mailto:${SUPPORT_EMAIL}`">{{ SUPPORT_EMAIL }}</a>.
        </p>
      </BAlert>

      <BRow gutter-x="3" gutter-y="3" class="mt">
        <BCol cols="12" lg="7">
          <Card :kicker="t('aboutHowTitle')">
            <div class="about-prose">
              <p>{{ t('aboutHowBody') }}</p>
              <p>{{ t('aboutHowWeakest') }}</p>
              <p>{{ t('aboutHowIntention') }}</p>
              <p>{{ t('aboutHowWeighting') }}</p>
              <p>{{ t('aboutHowFocus') }}</p>
            </div>
          </Card>
        </BCol>
        <BCol cols="12" lg="5">
          <Card :kicker="t('aboutCategoriesTitle')">
            <div class="iati-table">
              <table class="about-table about-table--categories">
              <caption class="visually-hidden">{{ t('aboutCategoriesTitle') }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ t('aboutCategoriesCol') }}</th>
                  <th scope="col">{{ t('aboutCategoriesMeans') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="cat in categories" :key="cat.category">
                  <th scope="row" class="about-table__category">
                    <span class="about-table__category-name">{{ cat.label }}</span>
                    <Stars :category="cat.category" size="sm" decorative />
                  </th>
                  <td>{{ t(cat.what) }}</td>
                </tr>
              </tbody>
              </table>
            </div>
          </Card>
        </BCol>
      </BRow>

      <Card :kicker="t('aboutDimensionsTitle')" class="mt">
        <p class="about-prose">{{ t('aboutDimensionsIntro') }}</p>

        <div class="about-dimensions">
          <section v-for="id in DIMENSIONS" :key="id" class="about-dimension">
            <h3 class="about-dimension__title">{{ t(labelKey('dim', id)) }}</h3>
            <DimensionDetail :id="id" />
          </section>
        </div>
      </Card>

      <Card :kicker="t('aboutIndicatorsTitle')" class="mt">
        <div class="about-prose">
          <p>{{ t('aboutIndicatorsIntro') }}</p>
          <p>{{ t('aboutIndicatorsOrgFileNote') }}</p>
        </div>
        <BFormRadioGroup
          v-model="fullDetail" :options="detailOptions" buttons
          class="about-detail-toggle" :aria-label="t('aboutDetailToggleLabel')"
        />

        <div class="iati-table">
          <table class="about-table about-table--indicators">
          <caption class="visually-hidden">{{ t('aboutIndicatorsTitle') }}</caption>
          <thead>
            <tr>
              <th scope="col" class="about-table__number">#</th>
              <th scope="col">{{ t('aboutColIndicator') }}</th>
              <th scope="col">{{ t('aboutColMeasures') }}</th>
              <th scope="col">{{ t('aboutColNotes') }}</th>
            </tr>
          </thead>
          <!-- A tbody per component: the group heading is a row so it stays with
               its indicators however the table is read. -->
          <tbody v-for="group in indicatorGroups" :key="group.id">
            <tr class="about-table__group">
              <th scope="colgroup" colspan="4">
                <span class="about-table__group-name">{{ group.label }}</span>
                <span class="about-table__group-help">{{ group.help }}</span>
              </th>
            </tr>
            <template v-for="row in group.rows" :key="row.id">
              <tr :id="row.id">
                <td class="about-table__number">{{ row.number }}</td>
                <th scope="row">{{ row.name }}</th>
                <td>{{ row.help }}</td>
                <td class="about-table__note">{{ row.note }}</td>
              </tr>
              <tr v-if="fullDetail" class="about-table__detail">
                <td />
                <td colspan="3"><IndicatorDetail :id="row.id" definitions-open /></td>
              </tr>
            </template>
          </tbody>
          </table>
        </div>
      </Card>

      <Card :kicker="t('aboutSourceTitle')" class="mt mb">
        <div class="about-prose">
          <p>
            {{ t('aboutSourceFramework') }}
            <a :href="FRAMEWORK_URL">{{ t('aboutSourceLinkFramework') }}</a>
          </p>
          <!-- One paragraph per dimension, in the order the assessment
               presents them, then the caveats that apply across all four. -->
          <p>{{ t('aboutSourceValidator') }} <a :href="VALIDATOR_URL">{{ t('aboutSourceLinkValidator') }}</a></p>
          <p>{{ t('aboutSourceTimeliness') }}</p>
          <p>
            {{ t('aboutSourceCoverage') }}
            <a :href="COVERAGE_URL">{{ t('aboutSourceLinkCoverage') }}</a>
          </p>
          <p>
            {{ t('aboutSourceComprehensiveness') }}
            <a :href="TESTS_URL">{{ t('aboutSourceLinkTests') }}</a>
          </p>
          <!-- What "current" means, which the comprehensiveness figures on an
               organisation's page are counted against. -->
          <p id="current-activities">{{ t('aboutSourceCurrent') }}</p>
          <p>{{ t('aboutSourceStats') }}</p>
        </div>
      </Card>
    </main>
  </div>
</template>
