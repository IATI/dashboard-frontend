<script setup>
/**
 * The Validator rules behind a publisher's count of files with other errors:
 * each rule with its wording and the number of files it counts in. Closed
 * until asked for.
 */
const props = defineProps({
  // [{ id, documents }], the rule with the most files first.
  rules: { type: Array, required: true },
})

const { t } = useI18n({ useScope: 'global' })
const { rules: loadRules } = useValidatorRules()

const open = ref(false)
// The Validator's wording of each rule, by rule number. Null until asked for;
// empty if it could not be read.
const messages = ref(null)

async function toggle() {
  open.value = !open.value
  if (messages.value === null) {
    const list = await loadRules()
    messages.value = Object.fromEntries((list ?? []).map(rule => [rule.id, rule.message]))
  }
}
</script>

<template>
  <div class="dimension-more">
    <section class="dimension-more__section">
      <button type="button" class="dimension-more__toggle" :aria-expanded="open" @click="toggle">
        <span class="dimension-more__marker" aria-hidden="true">{{ open ? '−' : '+' }}</span>
        {{ t('availRulesTitle', { n: props.rules.length }, props.rules.length) }}
      </button>

      <div v-if="open" class="dimension-more__body">
        <table class="error-rules">
          <thead>
            <tr>
              <th scope="col" colspan="2">{{ t('availRulesRule') }}</th>
              <th scope="col" class="error-rules__files">{{ t('availRulesFiles') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rule in props.rules" :key="rule.id">
              <td class="error-rules__id">{{ rule.id }}</td>
              <td>{{ messages?.[rule.id] }}</td>
              <td class="error-rules__files">{{ rule.documents.toLocaleString() }}</td>
            </tr>
          </tbody>
        </table>
        <p class="dimension-more__source">{{ t('detailRulesSource') }}</p>
      </div>
    </section>
  </div>
</template>
