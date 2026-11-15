// The one place a shared script turns a string into text the player reads.
//
// A string written here cannot be extracted from PHP, so it reaches no catalog
// on its own. The host page therefore supplies the lookup: when it installs
// `window.clemanglaiseTranslate`, every `t()` call returns the translated
// text; when it does not, the call returns the English literal unchanged. A
// literal passed to `t()` is still fed to xgettext (see
// scripts/extract-translations.py), so the msgid gets extracted and can be
// translated.

/**
 * Translate a user-facing string.
 * @param {string} text - The English text, which is also the msgid
 * @returns {string} The translated text, or `text` when no lookup is installed
 */
function t(text) {
    const lookup = typeof window !== "undefined" && window.clemanglaiseTranslate;
    return typeof lookup === "function" ? lookup(text) : text;
}
