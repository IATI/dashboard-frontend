<script setup>
const props = defineProps({
  eyebrow: { type: String, default: '' },
  title:   { type: String, default: '' },
})

// The browser title is the page's heading followed by the site name, or the
// site name alone until the heading is known.
const { t } = useI18n({ useScope: 'global' })
useHead({
  title: () => (props.title ? `${props.title} — ${t('brandDashboard')}` : t('brandDashboard')),
})

// The bar sits above <main>, so without a name its contents belong to no
// landmark at all. A <section> with an accessible name IS a landmark, so naming
// it by its own heading fixes that without moving it inside <main> — which
// would mean restructuring every page that uses it.
const headingId = useId()
</script>

<template>
  <section class="titlebar" :aria-labelledby="headingId">
    <div class="titlebar__inner">
      <p v-if="eyebrow" class="titlebar__eyebrow">{{ eyebrow }}</p>
      <h1 :id="headingId" class="titlebar__title">{{ title }}</h1>
      <div v-if="$slots.meta" class="titlebar__meta">
        <slot name="meta" />
      </div>
    </div>
  </section>
</template>
