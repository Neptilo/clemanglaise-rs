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
    SEARCH_WORDS_LABEL: "Search a word, a translation or a pronunciation",
    SEARCH_LABEL: "Search",
    FILTER_BY_TAGS_LABEL: "Filter by tags",
    NO_TAGS_LABEL: "Without any tags",
    NO_MATCH_LABEL: "No word matches this search.",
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
// or tabs away from it, where it can then cover other controls. Close it then.
//
// The close is deferred to the next task. `focusout` fires while a label is
// still activating its checkbox, and closing the panel at that instant takes the
// renderer down; running it afterwards leaves the activation to finish first.
function closeDropdownsOnOutsideClick(root) {
    const closeAllOutside = (target) => {
        setTimeout(() => {
            for (const dropdown of root.querySelectorAll("details[open]")) {
                if (!dropdown.contains(target)) dropdown.open = false;
            }
        }, 0);
    };

    root.addEventListener("pointerdown", (event) => {
        closeAllOutside(event.target);
    });
    root.addEventListener("focusout", (event) => {
        // Clicking a label's text does not always move focus to its checkbox, so
        // `relatedTarget` is null there: with no destination there is nothing to
        // close against, and the click itself may still be choosing a tag.
        if (!event.relatedTarget) return;
        closeAllOutside(event.relatedTarget);
    });
}
