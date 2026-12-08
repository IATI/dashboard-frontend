<script setup>
definePageMeta({ active: 'org' })
const { t, locale } = useI18n({ useScope: 'global' })

const { publishers, status, refresh, fetchedAt } = usePublisherList()

// With the rest of the site out of reach, "Publishing Quality" has nowhere to
// go — a crumb that redirects straight back is worse than plain text.
const { full: fullSite } = usePreviewScope()

// The list is fetched once per session, so say how old it is rather than
// leaving the reader to assume it is live.
const fetchedAtLabel = computed(() => {
  if (!fetchedAt.value) return null
  return new Date(fetchedAt.value).toLocaleTimeString(locale.value, {
    hour: 'numeric', minute: '2-digit',
  })
})
const { lookup: organisationTypeName, map: orgTypeMap } = useCodelist('OrganisationType')

// The list narrows to the organisations the signed-in account administers, and
// shows every organisation only for accounts on the all-organisations list.
// There is no signed-out case to handle: the layout gate does not render this
// page at all without a session.
//
// `useMyPublishers` is still the source of which organisations those are;
// `useAccess` decides what that entitles the viewer to see.
// Only the names are needed here; whether the lookup succeeded, and what to do
// if it did not, is useAccess's business and the gate's.
const { publishers: myOrgs } = useMyPublishers()
const { status: accessStatus, seesAll, slugs: mySlugs } = useAccess()
const openAccess = useOpenAccess()

// Narrowed, as opposed to seeing everything. 'none' counts: an account that
// administers nothing is scoped to nothing, not shown the full list.
const scoped = computed(() => accessStatus.value === 'scoped' || accessStatus.value === 'none')

// An account can administer an organisation the dashboard has no record of —
// it is registered in RYD but has never published IATI data, so there are no
// statistics to show. Without this the page would just say "0 publishers".
const notPublished = computed(() => {
  if (!scoped.value) return []
  const known = new Set(publishers.value.map(p => p.slug))
  return (myOrgs.value ?? []).filter(o => !known.has(o.slug))
})
const notPublishedNames = computed(() =>
  notPublished.value.map(o => o.name || o.slug).join(', '),
)

const PER_PAGE = 50

/**
 * The filters live in the URL so that leaving for an organisation and coming
 * back restores the view, and so a filtered list can be linked to.
 *
 * replace, not push: the state has to survive a round trip through history, but
 * typing in the search box should not fill the back button with one entry per
 * keystroke. The current entry is rewritten instead, and leaving the page
 * pushes as normal, so Back returns here with the query intact.
 */
const route = useRoute()
const router = useRouter()

// Sortable columns, and the default. A sort key from the URL is checked against
// this: a stale or hand-edited link should fall back rather than leave the table
// sorted by a column that does not exist.
const SORTABLE = ['name', 'slug', 'orgType', 'hqCountry', 'datasetCount']
const DEFAULT_SORT = { key: 'name', order: 'asc' }

function sortFromQuery(q) {
  const key = String(q.sort ?? '')
  if (!SORTABLE.includes(key)) return { ...DEFAULT_SORT }
  return { key, order: q.dir === 'desc' ? 'desc' : 'asc' }
}

const search = ref(String(route.query.q ?? ''))
const filterType = ref(String(route.query.type ?? ''))
const currentPage = ref(Number(route.query.page) || 1)
const sortBy = ref([sortFromQuery(route.query)])

// Set while writing the refs from the URL, so the watchers below do not treat a
// restore as a user edit and immediately write back or reset the page.
let restoring = false

function queryFromState() {
  const q = {}
  const term = search.value.trim()
  if (term) q.q = term
  if (filterType.value) q.type = filterType.value
  if (currentPage.value > 1) q.page = String(currentPage.value)

  // Only when it differs from the default, so an untouched table stays at a
  // clean /organisations.
  const sort = sortBy.value?.[0]
  if (sort?.key && !(sort.key === DEFAULT_SORT.key && sort.order === DEFAULT_SORT.order)) {
    q.sort = sort.key
    if (sort.order === 'desc') q.dir = 'desc'
  }
  return q
}

function sameQuery(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...keys].every(k => String(a[k] ?? '') === String(b[k] ?? ''))
}

let writeTimer = null
watch([search, filterType, currentPage, sortBy], () => {
  if (restoring) return
  clearTimeout(writeTimer)
  // Debounced because this also fires per keystroke in the search box.
  writeTimer = setTimeout(() => {
    const q = queryFromState()
    if (!sameQuery(q, route.query)) router.replace({ query: q })
  }, 300)
})

// Back and forward change the query without remounting the page.
watch(() => route.query, q => {
  if (sameQuery(queryFromState(), q)) return
  restoring = true
  search.value = String(q.q ?? '')
  filterType.value = String(q.type ?? '')
  currentPage.value = Number(q.page) || 1
  sortBy.value = [sortFromQuery(q)]
  nextTick(() => { restoring = false })
})

onBeforeUnmount(() => clearTimeout(writeTimer))

const FIELDS = computed(() => [
  { key: 'name',         label: t('pubColName'), sortable: true },
  { key: 'slug',         label: t('pubColSlug'), sortable: true, thStyle: { width: '170px' } },
  { key: 'orgType',      label: t('pubColType'), sortable: true, thStyle: { width: '210px' } },
  { key: 'hqCountry',    label: t('pubColHq'),   sortable: true, thStyle: { width: '110px' } },
  { key: 'datasetCount', label: t('pubColFiles'), sortable: true, class: 'num', thStyle: { width: '90px' } },
])

// Org types present in the data, labelled from the codelist and sorted by label
// Ordered by code, not by label. The OrganisationType codes are grouped by
// kind — 10s government, 20s NGO, 40 multilateral, 60 foundation, 70s private
// sector, 80 academic — so the numeric order carries meaning that sorting the
// names alphabetically throws away. It also keeps the order stable across
// languages, where the names sort differently.
const orgTypes = computed(() => {
  const codes = [...new Set(publishers.value.map(p => p.organisationType).filter(Boolean))]
  return codes
    .map(code => ({ code, label: organisationTypeName(code) }))
    .sort((a, b) => {
      const an = Number(a.code)
      const bn = Number(b.code)
      // Any non-numeric code sorts after the numeric ones, by its own text.
      if (Number.isNaN(an) || Number.isNaN(bn)) return String(a.code).localeCompare(String(b.code))
      return an - bn
    })
})

const rows = computed(() => {
  const all = publishers.value.map(p => ({ ...p, orgType: organisationTypeName(p.organisationType) }))
  // Fails closed: only an account on the all-organisations list gets the
  // unfiltered list. Everything else is filtered to the viewer's own slugs,
  // which is empty if we could not establish them.
  return seesAll.value ? all : all.filter(p => mySlugs.value.has(p.slug))
})

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  return rows.value.filter(p => {
    if (filterType.value && p.organisationType !== filterType.value) return false
    if (!term) return true
    return (
      p.name?.toLowerCase().includes(term) ||
      p.slug?.toLowerCase().includes(term) ||
      p.iatiIdentifier?.toLowerCase().includes(term)
    )
  })
})

// Any filter change should return to the first page, or you land on an empty one
watch([search, filterType], () => {
  // Not while restoring: the page number arrives from the URL with them.
  if (!restoring) currentPage.value = 1
})
</script>

<template>
  <div>
    <Crumbs :path="[
      { label: t('breadPublishingQuality'), href: fullSite && seesAll ? '/' : null },
      { label: t('navOrganisations') },
    ]" />
    <TitleBar :title="t('navOrganisations')" />

    <main class="main">
      <ClientOnly>
        <BAlert v-if="scoped" :model-value="true" :variant="rows.length ? 'info' : 'warning'" class="mb-sm">
          <template v-if="!mySlugs.size">{{ t('pubScopedNone', { email: SUPPORT_EMAIL }) }}</template>
          <template v-else-if="!rows.length">{{ t('pubScopedNotPublished', { orgs: notPublishedNames }) }}</template>
          <template v-else>
            {{ t('pubScopedToYou', mySlugs.size) }}
            <span v-if="notPublished.length" class="scope-error">
              {{ t('pubScopedSomeMissing', { orgs: notPublishedNames }) }}
            </span>
          </template>
        </BAlert>
        <!-- Says why every organisation is listed, so it does not read as a
             leak to someone who expected to see only their own. -->
        <BAlert v-else-if="seesAll && !openAccess" :model-value="true" variant="info" class="mb-sm">
          {{ t('pubScopeAll') }}
        </BAlert>
      </ClientOnly>

      <Card flush>
        <div class="filter-bar">
          <div>
            <label>{{ t('pubSearchLabel') }}</label>
            <input v-model="search" type="text" :placeholder="t('pubSearchPlaceholder')" />
          </div>
          <div>
            <label>{{ t('pubColType') }}</label>
            <select v-model="filterType">
              <option value="">{{ t('pubAllTypes') }}</option>
              <option v-for="tp in orgTypes" :key="tp.code" :value="tp.code">{{ tp.label }}</option>
            </select>
          </div>
          <div class="filter-count">
            <span>{{ t('pubCount', { n: filtered.length.toLocaleString() }) }}</span>
            <span v-if="fetchedAtLabel" class="filter-count__meta">
              {{ t('pubLoadedAt', { time: fetchedAtLabel }) }}
              <button
                type="button" class="link-button"
                :disabled="status === 'pending'"
                @click="refresh()"
              >{{ status === 'pending' ? t('pubRefreshing') : t('pubRefresh') }}</button>
            </span>
          </div>
        </div>

        <div class="iati-table">
          <BTable
            :items="filtered"
            :fields="FIELDS"
            v-model:sort-by="sortBy"
            :per-page="PER_PAGE"
            :current-page="currentPage"
            :busy="status === 'pending'"
          >
            <template #table-busy>
              <div class="loading">{{ t('loading') }}</div>
            </template>
            <template #cell(name)="{ item }">
              <NuxtLink class="pub-link" :to="`/organisations/${item.slug}`">{{ item.name }}</NuxtLink>
            </template>
            <template #cell(slug)="{ value }">
              <span class="pub-slug">{{ value }}</span>
            </template>
            <template #cell(orgType)="{ value }">{{ value || '—' }}</template>
            <template #cell(hqCountry)="{ value }">{{ value || '—' }}</template>
            <template #cell(datasetCount)="{ value }">
              {{ value === null ? '—' : value.toLocaleString() }}
            </template>
            <template #empty>
              <div class="loading">{{ t('pubNoMatches') }}</div>
            </template>
          </BTable>
        </div>

        <div class="iati-card-footer iati-card-footer--center">
          <BPagination
            v-model="currentPage"
            :total-rows="filtered.length"
            :per-page="PER_PAGE"
            align="center"
            limit="7"
          />
        </div>
      </Card>
    </main>
  </div>
</template>

<style scoped>
/* teal-80, not 70: at this size 4.42:1 falls just under WCAG AA */
.pub-link { color: var(--teal-80); text-decoration: none; font-weight: 700 }
.pub-link:hover { text-decoration: underline }
.pub-slug {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: .78rem; color: var(--grey-70);
}
</style>
