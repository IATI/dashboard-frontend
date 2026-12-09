<script setup>
/**
 * How one indicator is assessed: what it measures, its caveats, and for each of
 * its tests which activities it is assessed on and what makes one pass.
 *
 * The test definitions from dashboard-tests can be shown beneath each test.
 * `definitionsOpen` shows them from the start; otherwise a button does.
 */
const props = defineProps({
  id: { type: String, required: true },
  definitionsOpen: { type: Boolean, default: false },
})

const { t } = useI18n({ useScope: 'global' })
const { indicatorHelp, indicatorNote, testDetails } = useIndicatorHelp()
const { definitions, definitionUrl } = useTestDefinitions()

// Where the rule for an indicator calculated outside dashboard-tests was settled.
const RULE_URLS = {
  '1.5_country_strategy_or_mou': 'https://github.com/IATI/IATI-Stats/issues/207',
  '1.8_country_budgets': 'https://github.com/IATI/IATI-Stats/issues/207',
  '4.7_organisation_identifiers': 'https://github.com/IATI/dashboard-tests/issues/6',
  '4.9_traceability': 'https://github.com/IATI/dashboard-tests/issues/5',
}

const tests = computed(() => testDetails(props.id))
const ruleUrl = computed(() => RULE_URLS[props.id] ?? null)

const showDefinitions = ref(false)
// { "<test name>": [steps] } once read; null if they could not be.
const steps = ref({})
const unavailable = ref(false)

async function loadDefinitions() {
  showDefinitions.value = true
  const found = await definitions(props.id)
  unavailable.value = found === null
  steps.value = found ?? {}
}

/** A step as text and code in turn: element paths are written between backticks. */
const parts = step => step.split('`').map((text, i) => ({ text, code: i % 2 === 1 }))

onMounted(() => { if (props.definitionsOpen && !ruleUrl.value) loadDefinitions() })
</script>

<template>
  <div class="indicator-detail">
    <p v-if="indicatorHelp(id)" class="indicator-detail__measures">{{ indicatorHelp(id) }}</p>
    <p v-if="indicatorNote(id)" class="indicator-detail__note">{{ indicatorNote(id) }}</p>

    <section v-for="test in tests" :key="test.name" class="indicator-detail__test">
      <h4 class="indicator-detail__test-name">{{ test.label }}</h4>
      <dl class="indicator-detail__facts">
        <dt>{{ t('detailAssessedOn') }}</dt>
        <dd>{{ test.applies }}</dd>
        <dt>{{ t('detailResult') }}</dt>
        <dd>{{ test.passes }}</dd>
      </dl>
      <ol v-if="showDefinitions && steps[test.name]?.length" class="indicator-detail__steps">
        <li v-for="(step, i) in steps[test.name]" :key="i">
          <template v-for="(part, j) in parts(step)" :key="j">
            <code v-if="part.code">{{ part.text }}</code>
            <template v-else>{{ part.text }}</template>
          </template>
        </li>
      </ol>
    </section>

    <p v-if="showDefinitions && unavailable" class="indicator-detail__note">{{ t('detailDefinitionsUnavailable') }}</p>

    <p class="indicator-detail__links">
      <a v-if="ruleUrl" :href="ruleUrl" target="_blank" rel="noopener">{{ t('detailRuleLink') }}</a>
      <template v-else>
        <button v-if="!showDefinitions" type="button" class="link-button" @click="loadDefinitions">
          {{ t('detailShowDefinitions', tests.length) }}
        </button>
        <a :href="definitionUrl(id)" target="_blank" rel="noopener">{{ t('detailDefinitionLink') }}</a>
      </template>
      <slot name="links" />
    </p>
  </div>
</template>
