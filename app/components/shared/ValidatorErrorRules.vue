<script setup>
/**
 * The Validator rules behind a publisher's count of files with other errors:
 * each rule with its wording and the number of files it counts in.
 */
const props = defineProps({
  // [{ id, documents }], the rule with the most files first.
  rules: { type: Array, required: true },
})

const { t } = useI18n({ useScope: 'global' })
const { rules: loadRules } = useValidatorRules()

// The Validator's wording of each rule, by rule number. Empty until read, or if it cannot be.
const messages = ref({})
onMounted(async () => {
  const list = await loadRules()
  messages.value = Object.fromEntries((list ?? []).map(rule => [rule.id, rule.message]))
})
</script>

<template>
  <div class="iati-table error-rules">
    <table>
      <caption>{{ t('availRulesTitle') }}</caption>
      <thead>
        <tr>
          <th scope="col">{{ t('availRulesRule') }}</th>
          <th scope="col" class="num">{{ t('availRulesFiles') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="rule in props.rules" :key="rule.id">
          <td><strong>{{ rule.id }}</strong> {{ messages[rule.id] }}</td>
          <td class="num">{{ rule.documents.toLocaleString() }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
