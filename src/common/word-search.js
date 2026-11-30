/**
 * The word-search field, its tag filter and its result table, mounted in the
 * word editor.
 *
 * The screen is shared, so the search itself is not: the caller passes a
 * `search` function, which reads the list locally or from the endpoint. What
 * this module owns is the behaviour both runtimes must share — when a search
 * runs, what a result shows, and where a click goes.
 *
 * A search is issued when the user asks for it, never per keystroke and never
 * on open: each one reads every matching word of the list, so typing "chat"
 * would otherwise issue four reads and paint their answers out of order, and
 * mounting the screen would run one the reader never asked for. The search
 * icon and Enter are the only triggers.
 */

/**
 * The part-of-speech codes of the stored `nature` column, and the label key each
 * one is shown under. A noun's gender follows the code (`nm`, `nf`), so it is
 * read from what comes after the base code.
 */
const NATURE_LABEL_KEYS = {
    adj: "ADJECTIVE_LABEL",
    adv: "ADVERB_LABEL",
    art: "ARTICLE_LABEL",
    clas: "CLASSIFIER_LABEL",
    conj: "CONJUNCTION_LABEL",
    inter: "INTERJECTION_LABEL",
    n: "NOUN_LABEL",
    part: "PARTICLE_LABEL",
    phras: "PHRASE_LABEL",
    prep: "PREPOSITION_LABEL",
    pron: "PRONOUN_LABEL",
    v: "VERB_LABEL",
};

const GENDER_LABEL_KEYS = {
    m: "MASCULINE_LABEL",
    f: "FEMININE_LABEL",
    n: "NEUTER_LABEL",
};

/**
 * The stored `nature` code as text a reader understands.
 *
 * @param {string} nature - The stored code, e.g. "nm"
 * @param {Function} label - Resolves a label key to text
 * @returns {string} e.g. "Noun (masculine)"; the raw code when it is unknown
 */
function natureLabel(nature, label) {
    const code = String(nature || "").trim();
    if (!code) return "";
    // A longer code must win: "phras" starts with no other key, but "part" would
    // swallow a bare "p" match if the shortest were tried first.
    const base = Object.keys(NATURE_LABEL_KEYS)
        .filter((key) => code.startsWith(key))
        .sort((a, b) => b.length - a.length)[0];
    if (!base) return code;
    const name = label(NATURE_LABEL_KEYS[base]);
    const genderKey = GENDER_LABEL_KEYS[code.slice(base.length)];
    return genderKey ? `${name} (${label(genderKey)})` : name;
}

/**
 * Mount the search controls.
 *
 * @param {object} options
 * @param {HTMLElement} options.searchBar - The input holding the searched text
 * @param {HTMLElement} options.submitButton - The button that runs a search
 * @param {HTMLElement} options.status - Where a failure or an empty answer is reported
 * @param {HTMLElement} options.results - The table whose body the words are drawn in
 * @param {HTMLElement} [options.tagOptions] - Where the tag checkboxes are drawn
 * @param {Function} options.search - Async, called with `{ text, tagIds, untagged }`
 * @param {Function} options.onSelect - Called with the word record that was clicked
 * @param {Function} options.label - Resolves a label key to text
 * @param {string} [options.emptyLabel] - Shown when nothing matches
 * @returns {object} `run` searches with the current text, `loadTags` fills the filter
 */
function installWordSearch({
    searchBar,
    submitButton,
    status,
    results,
    tagOptions,
    search,
    onSelect,
    label = (key) => key,
    emptyLabel = "No word matches this search.",
    canEdit = () => true,
}) {
    let lastRequest = 0;
    let selectedTags = [];
    let lastWords = [];
    // Whether a search has answered at all. Until one has, the table is empty
    // because nobody asked, which is not the same screen as a search that
    // matched nothing.
    let answered = false;

    // A reader without write access may still search, so the edit column is
    // dropped rather than the table. The header cell goes with it, or the
    // columns would shift under their titles.
    const applyEditColumn = () => {
        const editable = canEdit();
        const header = results.tHead?.rows?.[0]?.cells?.[0];
        if (header) header.hidden = !editable;
        return editable;
    };

    const cell = (tag, text) => {
        const node = document.createElement(tag);
        node.textContent = text;
        return node;
    };

    const report = (message) => {
        status.textContent = message;
        status.hidden = !message;
    };

    const render = (words) => {
        lastWords = words;
        const editable = applyEditColumn();
        const body = results.tBodies[0];
        body.replaceChildren();
        // An answer that matched nothing is a sentence, not a table: the header
        // of nine columns over no row reads as a result that failed to load, so
        // the table steps aside and the status line speaks instead. Before the
        // first search the list is empty because nobody asked, which is not a
        // verdict either: both stay silent then, and "no word matches" is only
        // printed once a question has actually been put.
        report(answered && !words.length ? emptyLabel : "");
        results.hidden = !words.length;
        for (const word of words) {
            const row = document.createElement("tr");

            if (editable) {
                const action = document.createElement("th");
                action.scope = "row";
                const open = document.createElement("button");
                open.type = "button";
                open.className = "word-search-open";
                open.title = label("EDIT_LABEL");
                open.setAttribute("aria-label", label("EDIT_LABEL"));
                // The word column already names the row, so this one carries
                // the editor icon alone.
                const icon = document.createElement("img");
                icon.src = "common/assets/icons/accessories-text-editor.png";
                icon.alt = "";
                open.append(icon);
                open.addEventListener("click", () => onSelect(word));
                action.append(open);
                row.append(action);
            }

            // The stored text is plain text: a `<` in a translation is a
            // character there, not markup.
            row.append(cell("td", word.word));
            row.append(cell("td", decodeHtmlEntities(word.meaning || "")));
            row.append(cell("td", word.pronunciation || ""));
            row.append(cell("td", natureLabel(word.nature, label)));
            row.append(cell("td", word.comment || ""));
            row.append(cell("td", word.example || ""));
            row.append(cell("td", word.hint || ""));
            row.append(
                cell("td", (word.tags ?? []).map((tag) => tag.name).join(", ")),
            );
            body.append(row);
        }
    };

    const run = async () => {
        const request = ++lastRequest;
        try {
            const words = await search({
                text: searchBar.value,
                // The tag panel sends "without any tags" as its own flag, never
                // as a tag id, since no tag carries id 0.
                tagIds: selectedTags.filter((id) => id > 0),
                untagged: selectedTags.includes(0),
            });
            // A slower earlier answer must not paint over a newer one.
            if (request !== lastRequest) return;
            answered = true;
            render(words);
        } catch (error) {
            if (request !== lastRequest) return;
            results.tBodies[0].replaceChildren();
            results.hidden = true;
            report(String(error.message || error));
        }
    };

    /**
     * Draw the tag checkboxes, with one option meaning "without any tags" in
     * first position.
     * @param {Array<{id: number, name: string}>} tags
     */
    const loadTags = (tags) => {
        tagOptions.replaceChildren();
        const addOption = (id, name) => {
            const option = document.createElement("label");
            option.className = "tag-filter-option";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.value = String(id);
            checkbox.addEventListener("change", () => {
                selectedTags = Array.from(
                    tagOptions.querySelectorAll("input:checked"),
                    (input) => Number(input.value),
                );
                // The selection is applied by the next search, not by the click
                // that made it: a filter is something the reader sets up before
                // asking, and searching per checkbox would spend a query on a
                // choice they are still making.
            });
            option.append(checkbox, document.createTextNode(name));
            tagOptions.append(option);
        };
        addOption(0, label("NO_TAGS_LABEL"));
        for (const tag of tags) addOption(tag.id, tag.name);
    };

    searchBar.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            run();
        }
    });
    submitButton.addEventListener("click", run);
    // Logging in or out changes who may edit; the rows already on screen are
    // redrawn rather than searched again.
    const refreshAccess = () => render(lastWords);
    return { run, loadTags, refreshAccess };
}

/**
 * Turn stored HTML entities back into the characters a human typed. The
 * translation column of the old data carries them, and they must not be read as
 * markup in a result row.
 * @param {string} value - The stored text
 * @returns {string} The same text with its entities decoded
 */
function decodeHtmlEntities(value) {
    const decoder = document.createElement("textarea");
    decoder.innerHTML = value || "";
    return decoder.value;
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
    decodeHtmlEntities,
    installWordSearch,
    natureLabel,
};
}
