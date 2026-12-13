/**
 * What a country page is built from: the country's spending by publisher, the
 * list of countries, and the publishers' assessments.
 *
 * Spending comes from the coverage pipeline (runtime config `countryBase`),
 * which publishes countries/<code>.json for each recipient country and
 * countries/index.json listing them. Assessments come from the adjusted figures
 * (runtime config `adjustedBase`), which publish assessments.json:
 * { calculated, data_downloaded, publishers: { <slug>: { overall, availability, … } } }.
 *
 * Each is null if it is not published or could not be read.
 *
 * @param {Ref<string>} code The country's two-letter code.
 */
export function useCountrySpending(code) {
  const { public: { countryBase, adjustedBase } } = useRuntimeConfig()
  const read = url => $fetch(url).catch(() => null)

  const { data: file, status } = useAsyncData(
    () => `country-spending:${code.value}`,
    () => read(`${countryBase}/countries/${code.value}.json`),
    { watch: [code], default: () => null, server: false },
  )

  const { data: countries } = useAsyncData(
    'country-spending-index',
    () => read(`${countryBase}/countries/index.json`),
    { default: () => null, server: false, transform: index => index?.countries ?? null },
  )

  const { data: assessments } = useAsyncData(
    'publisher-assessments',
    () => (adjustedBase ? read(`${adjustedBase}/assessments.json`) : null),
    { default: () => null, server: false },
  )

  return { file, status, countries, assessments }
}
