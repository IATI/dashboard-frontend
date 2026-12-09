/**
 * The IATI Validator's error rules, each marked as counted or not counted in
 * the share of files with errors.
 *
 * Read when asked for from the adjusted figures (runtime config `adjustedBase`),
 * which publish the list as validator_rules.json:
 * { "rules": [{ id, category, message, counted }] }.
 */
let loaded = null

export function useValidatorRules() {
  const { public: { adjustedBase } } = useRuntimeConfig()

  return {
    /** The rules, or null if there is no list or it could not be read. */
    rules() {
      if (!adjustedBase) return Promise.resolve(null)
      if (!loaded) {
        loaded = $fetch(`${adjustedBase}/validator_rules.json`)
          .then(file => file.rules)
          .catch(() => {
            loaded = null
            return null
          })
      }
      return loaded
    },
  }
}
