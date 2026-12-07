<script setup>
const { t, locale, setLocale } = useI18n({ useScope: 'global' })

const { data: downloaded } = useDataDownloaded()
const downloadedLabel = computed(() => {
  if (!downloaded.value) return null
  const at = new Date(downloaded.value)
  return t('footerDataDownloaded', {
    date: at.toLocaleDateString(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    time: at.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }),
  })
})
</script>

<template>
  <footer class="iati-footer iati-brand-background">
    <div class="iati-brand-background__content">
      <div class="iati-footer__section iati-footer__section--last">
        <div class="iati-footer__container">
          <p v-if="downloadedLabel" class="iati-footer__data-date">{{ downloadedLabel }}</p>
          <nav :aria-label="t('navFooterLabel')">
            <ul class="iati-piped-list iati-footer__legal-nav">
              <li><a href="https://web-terms.iatistandard.org/en/latest/privacy-policy/">Privacy</a></li>
              <li><a href="https://web-terms.iatistandard.org/en/latest/cookie-policy/">Cookies</a></li>
              <li><a href="https://web-terms.iatistandard.org/en/latest/copyright/">Copyright</a></li>
              <li><a href="https://web-terms.iatistandard.org/en/latest/data-removal/">Data Removal</a></li>
            </ul>
          </nav>
          <div class="iati-footer__actions">
            <div class="iati-country-switcher">
              <label for="footer-lang-switcher" class="iati-country-switcher__label">Choose your language</label>
              <select id="footer-lang-switcher" class="iati-country-switcher__control" :value="locale" @change="e => setLocale(e.target.value)">
                <option value="en">English</option>
                <option value="fr">Français</option>
              </select>
            </div>
          </div>
          <div class="iati-footer__social">
            <a href="https://www.linkedin.com/company/international-aid-transparency-initiative/" aria-label="LinkedIn">
              <i class="iati-icon iati-icon--linkedin"></i>
            </a>
            <a href="https://x.com/IATI_aid" aria-label="X">
              <i class="iati-icon iati-icon--x"></i>
            </a>
            <a href="https://www.youtube.com/channel/UCAVH1gcgJXElsj8ENC-bDQQ" aria-label="YouTube">
              <i class="iati-icon iati-icon--youtube"></i>
            </a>
            <a href="https://www.facebook.com/IATIaid/" aria-label="Facebook">
              <i class="iati-icon iati-icon--facebook"></i>
            </a>
          </div>
        </div>
      </div>
    </div>
  </footer>
</template>
