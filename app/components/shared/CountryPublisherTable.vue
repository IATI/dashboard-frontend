<script setup>
/**
 * Publishers in a country, with their spending and assessments.
 * Rows come from utils/countryPublishers.js, largest first.
 */
const props = defineProps({
  rows:          { type: Array,  required: true },
  caption:       { type: String, required: true },
  // Column heading for the amounts, which says where they come from.
  spendingLabel: { type: String, required: true },
  // Rows shown before "Show all" is pressed.
  initial:       { type: Number, default: 30 },
})

const { t, locale } = useI18n({ useScope: 'global' })

const showAll = ref(false)
const shown = computed(() => (showAll.value ? props.rows : props.rows.slice(0, props.initial)))
const anyShared = computed(() => shown.value.some(row => row.sharesCrsEntity))

const millions = usd => t('countryUsdMillions', {
  n: (usd / 1e6).toLocaleString(locale.value, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
})
const percent = share => (share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`)
</script>

<template>
  <Card flush>
    <div class="iati-table">
      <table class="country-table">
        <caption class="visually-hidden">{{ caption }}</caption>
        <thead>
          <tr>
            <th scope="col">{{ t('countryColPublisher') }}</th>
            <th scope="col" class="num">{{ spendingLabel }}</th>
            <th scope="col" class="num">{{ t('countryColShare') }}</th>
            <th scope="col">{{ t('countryOverall') }}</th>
            <th v-for="name in ASSESSED_DIMENSIONS" :key="name" scope="col">{{ t(labelKey('dim', name)) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in shown" :key="row.slug">
            <td class="org">
              <NuxtLink :to="`/organisations/${row.slug}`">{{ row.name }}</NuxtLink>
              <span v-if="row.sharesCrsEntity" :title="t('countrySharedCrs')"> *</span>
            </td>
            <td class="num">{{ millions(row.spending) }}</td>
            <td class="num">{{ percent(row.share) }}</td>
            <template v-if="row.assessments">
              <td><Stars :category="row.assessments.overall" size="sm" /></td>
              <td v-for="name in ASSESSED_DIMENSIONS" :key="name">
                <Stars v-if="row.assessments[name]" :category="row.assessments[name]" size="sm" />
                <span v-else class="country-table__none">{{ t('countryNotMeasured') }}</span>
              </td>
            </template>
            <td v-else colspan="5" class="country-table__none">{{ t('countryNotAssessed') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="anyShared" class="country-table__note">* {{ t('countrySharedCrs') }}</p>
    <p v-if="rows.length > initial" class="country-table__more">
      <button type="button" class="chip" :aria-expanded="showAll" @click="showAll = !showAll">
        {{ showAll ? t('countryShowFewer', { n: initial }) : t('countryShowAll', { n: rows.length }) }}
      </button>
    </p>
  </Card>
</template>
