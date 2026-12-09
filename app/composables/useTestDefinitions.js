/**
 * The definition of each test, as written in IATI/dashboard-tests.
 *
 * Read from GitHub when asked for, at the version of dashboard-tests the
 * Dashboard API runs (runtime config `dashboardTestsRef`), so what is shown is
 * what is assessed. One .feature file per indicator; each scenario in it is one
 * test, named as the API names it.
 */
const DIRECTORIES = { 1: '1_organisation', 2: '2_basic', 3: '3_financials', 4: '4_advanced' }

// Indicator id -> promise of its definitions, shared by every caller.
const loaded = new Map()

/**
 * { "<test name>": ["Given …", "And …", "Then …"] } from one .feature file.
 *
 * A scenario whose steps say to skip it is calculated outside dashboard-tests
 * and has no definition there, so it is left out.
 */
export function parseFeature(text) {
  const definitions = {}
  let name = null
  for (const line of text.split('\n').map(l => l.trim())) {
    const scenario = line.match(/^Scenario(?: Outline)?:\s*(.+)$/)
    if (scenario) {
      name = scenario[1]
      definitions[name] = []
    } else if (name && /^(Given|And|But|Then)\s/.test(line)) {
      definitions[name].push(line)
    } else if (name && line.startsWith('Examples')) {
      name = null
    }
  }
  return Object.fromEntries(
    Object.entries(definitions).filter(([, steps]) => !steps.includes('Then skip it')))
}

export function useTestDefinitions() {
  const { public: { dashboardTestsRef: ref } } = useRuntimeConfig()
  const path = id => `${ref}/test_definitions/${DIRECTORIES[id[0]]}/${id}.feature`

  return {
    /** Where an indicator's definition can be read on GitHub. */
    definitionUrl: id => `https://github.com/IATI/dashboard-tests/blob/${path(id)}`,
    /** An indicator's test definitions, or null if they could not be read. */
    definitions(id) {
      if (!loaded.has(id)) {
        loaded.set(id, $fetch(`https://raw.githubusercontent.com/IATI/dashboard-tests/${path(id)}`, { responseType: 'text' })
          .then(parseFeature)
          .catch(() => {
            loaded.delete(id)
            return null
          }))
      }
      return loaded.get(id)
    },
  }
}
