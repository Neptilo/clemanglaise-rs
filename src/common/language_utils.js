// Language code to display-name mapping, shared by every client. The names are
// written as `t()` calls so the extraction finds them; `getLanguageName` is the
// only reader.
const LANGUAGE_NAMES = {
  'en': t('English'),
  'fr': t('French'),
  'hr': t('Croatian'),
  'zh': t('Chinese'),
  'ja': t('Japanese'),
  'es': t('Spanish'),
  'de': t('German'),
  'ru': t('Russian'),
  'ca': t('Catalan'),
  'ar': t('Arabic'),
  'pt': t('Portuguese'),
  'tr': t('Turkish'),
  'pl': t('Polish'),
  'sl': t('Slovenian'),
  'it': t('Italian')
};

function getLanguageName(code) {
  return LANGUAGE_NAMES[code] ?? code;
}

function getUrlParameter(name) {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get(name);
}
