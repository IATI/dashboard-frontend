<script setup>
/**
 * Links to the country pages of the countries taking part in the IATI Africa
 * Dialogue workshop. Every other country is reached from the picker on a country page.
 */
definePageMeta({ active: 'country' })
const { t, locale } = useI18n({ useScope: 'global' })
// The overview is only within reach with ?full, so the crumb links to it only then.
const { full: fullSite } = usePreviewScope()
const { lookup: countryNameFor } = useCodelist('Country')

const WORKSHOP_COUNTRIES = ['BW', 'SZ', 'LS', 'MW', 'NG', 'ZM', 'ZW']

const countries = computed(() =>
  WORKSHOP_COUNTRIES
    .map(code => ({ code, name: countryNameFor(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale.value)))
</script>

<template>
  <div>
    <Crumbs :path="[{ label: t('breadPublishingQuality'), href: fullSite ? '/' : null }, { label: t('navCountry') }]" />
    <TitleBar :eyebrow="t('countryEyebrow')" :title="t('navCountry')" />

    <main class="main">
      <h2 class="section-title">{{ t('countryWorkshopTitle') }}</h2>
      <p class="country-note">{{ t('countryWorkshopIntro') }}</p>
      <ul class="country-links">
        <li v-for="country in countries" :key="country.code">
          <NuxtLink :to="`/countries/${country.code}`">{{ country.name }}</NuxtLink>
        </li>
      </ul>
    </main>
  </div>
</template>
