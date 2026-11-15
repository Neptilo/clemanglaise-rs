/**
 * The English text of every placeholder the shared templates use.
 *
 * The loader replaces `{{KEY}}` by the value passed for `KEY`, so a key missing
 * from the caller's map stays unresolved and throws. Callers therefore layer
 * their own translations over this map rather than listing every key, and a new
 * placeholder needs its English text added here once.
 *
 * A key resolved through gettext must also exist as a msgid in each language's
 * `messages.po`, since the caller replaces the English with a translated value.
 */
window.clemanglaiseDefaultLabels = {
    BACK_LABEL: "Back to quiz",
    PAGE_TITLE: "Manage words",
    WORDS_LABEL: "Words in this list",
    ADD_WORD_LABEL: "Add a word",
    WORD_LABEL: "Word",
    PART_OF_SPEECH_LABEL: "Part of speech",
    TRANSLATION_LABEL: "Translation",
    PRONUNCIATION_LABEL: "Pronunciation",
    COMMENT_LABEL: "Comment",
    EXAMPLE_LABEL: "Example",
    HINT_LABEL: "Hint",
    TAGS_LABEL: "Tags",
    SELECT_TAGS_LABEL: "Select tags",
    SAVE_LABEL: "Add",
    SAVING_LABEL: "Saving…",
    SAVED_LABEL: "Word saved.",
    ADD_LABEL: "Add",
    EDIT_LABEL: "Edit",
    EDIT_WORD_LABEL: "Edit word",
    INVALID_LIST_LABEL: "Invalid vocabulary list.",
    BACK_TO_MENU_LABEL: "Back to main menu",
    EDIT_CURRENT_WORD_LABEL: "Edit current word",
    ADJECTIVE_LABEL: "Adjective",
    ADVERB_LABEL: "Adverb",
    ARTICLE_LABEL: "Article",
    CLASSIFIER_LABEL: "Classifier",
    CONJUNCTION_LABEL: "Conjunction",
    INTERJECTION_LABEL: "Interjection",
    NOUN_LABEL: "Noun",
    PARTICLE_LABEL: "Particle",
    PHRASE_LABEL: "Phrase",
    PREPOSITION_LABEL: "Preposition",
    PRONOUN_LABEL: "Pronoun",
    VERB_LABEL: "Verb",
    GENDER_LABEL: "Gender",
    MASCULINE_LABEL: "Masculine",
    FEMININE_LABEL: "Feminine",
    NEUTER_LABEL: "Neuter",
};

window.loadWordManagerTemplate = async function ({
    templateUrl,
    values = {},
    mount = document.body,
}) {
    const response = await fetch(templateUrl);
    if (!response.ok) {
        throw new Error(
            `Could not load word manager template (${response.status})`,
        );
    }

    let html = await response.text();
    for (const [key, value] of Object.entries({
        ...window.clemanglaiseDefaultLabels,
        ...values,
    })) {
        const escaped = String(value).replace(
            /[&<>"']/g,
            (char) =>
                ({
                    "&": "&amp;",
                    "<": "&lt;",
                    ">": "&gt;",
                    '"': "&quot;",
                    "'": "&#39;",
                })[char],
        );
        html = html.split(`{{${key}}}`).join(escaped);
    }

    if (/\{\{[A-Z_]+\}\}/.test(html)) {
        throw new Error("Unresolved word manager template placeholder.");
    }

    mount.innerHTML = html;
    closeDropdownsOnOutsideClick(mount);
};

// A <details> dropdown stays open when the user clicks elsewhere on the page,
// where it can then cover other controls. Close every open dropdown as soon as
// the user clicks (or focuses) outside it.
function closeDropdownsOnOutsideClick(root) {
    const closeAllOutside = (target) => {
        for (const dropdown of root.querySelectorAll("details[open]")) {
            if (!dropdown.contains(target)) dropdown.open = false;
        }
    };

    root.addEventListener("pointerdown", (event) => {
        closeAllOutside(event.target);
    });
    root.addEventListener("focusout", (event) => {
        closeAllOutside(event.relatedTarget);
    });
}
