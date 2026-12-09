<script setup>
/**
 * The detail behind one dimension's summary, as sections that open on request.
 *
 * The text is the `dimensionDetail` section of the indicator text files. A
 * section marked `rules` also lists the Validator's error rules, in two groups:
 * those counted as errors and those not.
 */
const props = defineProps({
  id: { type: String, required: true },
})

const { t } = useI18n({ useScope: 'global' })
const { dimensionDetail } = useIndicatorHelp()
const { rules: loadRules } = useValidatorRules()

const sections = computed(() => dimensionDetail(props.id))
// The titles of the sections that are open.
const open = ref(new Set())

// null until asked for; false if the list could not be read.
const rules = ref(null)

async function toggle(section) {
  const next = new Set(open.value)
  if (next.has(section.title)) next.delete(section.title)
  else next.add(section.title)
  open.value = next
  if (section.rules && rules.value === null) rules.value = (await loadRules()) ?? false
}

/** The rules that are counted, or those that are not, under each Validator category. */
function byCategory(counted) {
  const groups = new Map()
  for (const rule of rules.value || []) {
    if (rule.counted !== counted) continue
    if (!groups.has(rule.category)) groups.set(rule.category, [])
    groups.get(rule.category).push(rule)
  }
  return [...groups].map(([category, list]) => ({ category, list }))
}

const ruleGroups = computed(() => [
  { title: 'detailRulesCounted', categories: byCategory(true) },
  { title: 'detailRulesNotCounted', categories: byCategory(false) },
].map(group => ({ ...group, count: group.categories.reduce((n, c) => n + c.list.length, 0) })))
</script>

<template>
  <div v-if="sections.length" class="dimension-more">
    <section v-for="section in sections" :key="section.title" class="dimension-more__section">
      <button
        type="button" class="dimension-more__toggle"
        :aria-expanded="open.has(section.title)" @click="toggle(section)"
      >
        <span class="dimension-more__marker" aria-hidden="true">{{ open.has(section.title) ? '−' : '+' }}</span>
        {{ section.title }}
      </button>

      <div v-if="open.has(section.title)" class="dimension-more__body">
        <p v-for="text in section.paragraphs" :key="text">{{ text }}</p>

        <div v-if="section.table" class="iati-table">
          <table class="about-table">
            <thead>
              <tr><th v-for="column in section.table.columns" :key="column" scope="col">{{ column }}</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in section.table.rows" :key="row[0]">
                <td v-for="cell in row" :key="cell">{{ cell }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <ul v-if="section.points">
          <li v-for="text in section.points" :key="text">{{ text }}</li>
        </ul>

        <p v-for="text in section.notes" :key="text">{{ text }}</p>

        <template v-if="section.rules">
          <p v-if="rules === false">{{ t('detailRulesUnavailable') }}</p>
          <template v-else-if="rules">
            <div v-for="group in ruleGroups" :key="group.title" class="dimension-more__rules">
              <h4>{{ t(group.title, { n: group.count }) }}</h4>
              <template v-for="{ category, list } in group.categories" :key="category">
                <h5>{{ category }}</h5>
                <dl>
                  <template v-for="rule in list" :key="rule.id">
                    <dt>{{ rule.id }}</dt>
                    <dd>{{ rule.message }}</dd>
                  </template>
                </dl>
              </template>
            </div>
            <p class="dimension-more__source">{{ t('detailRulesSource') }}</p>
          </template>
        </template>

        <p v-if="section.links" class="indicator-detail__links">
          <a
            v-for="link in section.links" :key="link.url"
            :href="link.url" target="_blank" rel="noopener"
          >{{ link.text }}</a>
        </p>
      </div>
    </section>
  </div>
</template>
