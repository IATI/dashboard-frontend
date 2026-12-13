<script setup>
/**
 * One recipient country: the publishers with spending there and their assessments,
 * sorted and weighted by their average yearly spending in IATI data or in the OECD CRS.
 */
import vSelect from 'vue-select'

definePageMeta({ active: 'country' })
const { t, locale } = useI18n({ useScope: 'global' })
// The overview is only within reach with ?full, so the crumb links to it only then.
const { full: fullSite } = usePreviewScope()
const route = useRoute()

const code = computed(() => String(route.params.slug || 'KE').toUpperCase())
const { file: published, status, countries, assessments } = useCountrySpending(code)
// Countries the CRS reports no spending for are left out: they are mostly not aid recipients.
const file = computed(() => (published.value?.crs?.average?.total_usd ? published.value : null))
const { lookup: countryNameFor } = useCodelist('Country')
const countryName = computed(() => countryNameFor(code.value))

// Which spending the publishers are sorted and weighted by: 'iati' or 'crs'.
// Kept when moving from one country to another.
const source = useState('country-source', () => 'iati')
// Spending under either is the yearly average over the five years the file gives.
const average = name => file.value?.[name]?.average
const sourceName = name => t(name === 'iati' ? 'countrySourceIati' : 'countrySourceCrs', { from: average(name)?.from_year, to: average(name)?.to_year })
const sourceOptions = computed(() => ['iati', 'crs'].map(name => ({ value: name, text: sourceName(name) })))

const publisherAssessments = computed(() => assessments.value?.publishers ?? null)
const rows = computed(() => publisherRows(file.value, publisherAssessments.value, source.value))
const outsideCrs = computed(() => publishersOutsideCrs(file.value, publisherAssessments.value))
const withoutPublisher = computed(() => crsEntitiesWithoutPublisher(file.value))
const shares = computed(() => goodOrBetterShares(rows.value))

const countryOptions = computed(() =>
  (countries.value ?? [])
    .filter(entry => entry.crs_average_usd)
    .map(entry => ({ code: entry.country, name: countryNameFor(entry.country) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale.value)))
const openCountry = chosen => navigateTo(`/countries/${chosen}`)

const number = (value, digits) =>
  value.toLocaleString(locale.value, { minimumFractionDigits: digits, maximumFractionDigits: digits })
const amount = usd => (usd >= 1e9
  ? t('countryUsdBillions', { n: number(usd / 1e9, 2) })
  : t('countryUsdMillions', { n: number(usd / 1e6, 1) }))
const percent = share => Math.round(share * 100)

const calculated = computed(() => (assessments.value?.calculated
  ? new Date(assessments.value.calculated).toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  : null))

// The sentences under the summary figures, joined by spaces.
const summaryNote = computed(() => [
  t('countrySummaryNote', { source: sourceName(source.value), country: countryName.value }),
  shares.value.assessedShare !== null && t('countrySummaryAssessed', { share: percent(shares.value.assessedShare) }),
  calculated.value && t('countryAssessmentsCalculated', { date: calculated.value }),
].filter(Boolean).join(' '))
</script>

<template>
  <div>
    <Crumbs :path="[{ label: t('breadPublishingQuality'), href: fullSite ? '/' : null }, { label: t('navCountry'), href: '/countries' }, { label: countryName }]" />
    <TitleBar :eyebrow="t('countryEyebrow')" :title="countryName">
      <template v-if="file" #meta>
        <span><strong>{{ file.publishers.length }}</strong> {{ t('countryMetaPublishers') }}</span>
        <span v-for="name in ['iati', 'crs']" :key="name">
          <strong>{{ sourceName(name) }}:</strong> {{ amount(average(name).total_usd) }}
        </span>
      </template>
    </TitleBar>

    <main class="main">
      <div class="country-controls">
        <div v-if="countryOptions.length" class="country-controls__country">
          <label for="country-select">{{ t('countrySelectLabel') }}</label>
          <vSelect
            :model-value="code" :options="countryOptions" label="name" :reduce="option => option.code"
            :clearable="false" input-id="country-select" class="country-select"
            @update:model-value="openCountry"
          />
        </div>
        <div v-if="file" class="country-controls__source">
          <span id="country-source-label">{{ t('countryWeightLabel') }}</span>
          <BFormRadioGroup
            v-model="source" :options="sourceOptions" buttons
            class="about-detail-toggle" aria-labelledby="country-source-label"
          />
        </div>
      </div>

      <p v-if="status === 'pending'">{{ t('loading') }}</p>
      <p v-else-if="!file">{{ t('countryNoData') }}</p>

      <template v-else>
        <h2 class="section-title">{{ t('countrySummaryTitle') }}</h2>
        <BRow cols="1" cols-md="3" cols-lg="5" gutter-x="3" gutter-y="3" class="mb-sm">
          <BCol v-for="name in ['overall', ...ASSESSED_DIMENSIONS]" :key="name">
            <Card :accent="name === 'overall' ? 'blue' : null">
              <p class="iati-card__subtitle">{{ name === 'overall' ? t('countryOverall') : t(labelKey('dim', name)) }}</p>
              <div v-if="shares[name] !== null" class="bignum">
                {{ percent(shares[name]) }}<span class="bignum__unit">%</span>
              </div>
              <div v-else class="bignum">&ndash;</div>
            </Card>
          </BCol>
        </BRow>
        <p class="country-note">{{ summaryNote }}</p>

        <Card :kicker="t('orgSummaryTitle')">
          <OrgFinancialChart :country-code="code" />
        </Card>

        <h2 class="section-title country-section">{{ t('countryTableTitle', { country: countryName }) }}</h2>
        <CountryPublisherTable
          :key="source" :rows="rows"
          :caption="t('countryTableTitle', { country: countryName })"
          :spending-label="sourceName(source)"
        />

        <template v-if="source === 'crs'">
          <template v-if="outsideCrs.length">
            <h2 class="section-title country-section">{{ t('countryOutsideCrsTitle') }}</h2>
            <p class="country-note">{{ t('countryOutsideCrsIntro', { country: countryName }) }}</p>
            <CountryPublisherTable
              :rows="outsideCrs" :caption="t('countryOutsideCrsTitle')" :spending-label="sourceName('iati')"
            />
          </template>

          <template v-if="withoutPublisher.length">
            <h2 class="section-title country-section">{{ t('countryNoPublisherTitle') }}</h2>
            <p class="country-note">{{ t('countryNoPublisherIntro', { country: countryName }) }}</p>
            <Card flush>
              <div class="iati-table">
                <table class="country-table">
                  <caption class="visually-hidden">{{ t('countryNoPublisherTitle') }}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{{ t('countryColDonor') }}</th>
                      <th scope="col" class="num">{{ sourceName('crs') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="entity in withoutPublisher" :key="entity.id">
                      <td class="org">{{ entity.name }}</td>
                      <td class="num">{{ amount(entity.spending) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          </template>
        </template>
      </template>
    </main>
  </div>
</template>
