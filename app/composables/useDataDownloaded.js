/**
 * When the download of publishers' data began for the statistics the Dashboard
 * is serving now, as an ISO date-time, or null if it cannot be read.
 *
 * The Dashboard publishes this in two files: commits_run.txt lists the data
 * snapshots its statistics were built from, the current one last, and
 * gitdate.json gives when each snapshot's download started, as
 * "2026-12-06 16:03:43 +0000".
 *
 * Fetched once per session: the statistics are rebuilt about once a day.
 */
export function useDataDownloaded() {
  const { public: { dashboardBase: BASE } } = useRuntimeConfig()

  return useAsyncData(
    'data-downloaded',
    async () => {
      const [snapshots, dates] = await Promise.all([
        $fetch(`${BASE}/stats/commits_run.txt`, { responseType: 'text' }),
        $fetch(`${BASE}/stats/gitdate.json`, { responseType: 'json' }),
      ])
      const current = snapshots.trim().split('\n').pop()?.trim()
      return dates?.[current] ?? null
    },
    {
      default: () => null,
      server: false,
      getCachedData: (key, nuxtApp) => nuxtApp.payload.data[key] ?? nuxtApp.static.data[key],
      transform: stamp => {
        const parts = stamp?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/)
        return parts ? `${parts[1]}T${parts[2]}${parts[3]}:${parts[4]}` : null
      },
    },
  )
}
