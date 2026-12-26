const invoke = window.__TAURI__.core.invoke;
const query = new URLSearchParams(location.search);
const listId = Number(query.get("list_id"));
const remote = query.get("remote") === "true";
let status = document.getElementById("status");
let formSection = document.getElementById("word-form");
let form = document.getElementById("editor");
let currentWordId = null;
let tags = [];
// The screen's mode decides what Back undoes. It is read once: the query
// string never changes under a running page.
const mode = query.get("mode");
// Languages whose nouns carry a gender; the gender row is meaningless otherwise.
const GENDERED_LANGUAGES = ["de", "hr", "ru", "ar", "ca", "es", "fr"];

if (!Number.isInteger(listId) || listId <= 0) {
    const root = document.getElementById("word-manager-root");
    if (root) root.textContent = "Invalid vocabulary list.";
} else
    loadWordManagerTemplate({
        templateUrl: "common/word-manager.html",
        mount: document.getElementById("word-manager-root"),
    })
        .then(() => {
            status = document.getElementById("status");
            formSection = document.getElementById("word-form");
            form = document.getElementById("editor");
            bindEditor();
            // The word list belongs to search mode alone: an add or an edit is
            // about one word, and a query behind the form would be work nobody
            // asked for. The search needs the list id and its tags, so it starts
            // once the list has been read, and reports its own failures in its
            // own status line rather than the editor's.
            initialize()
                .then(() => {
                    if (mode !== "search") return;
                    document.getElementById("word-search").hidden = false;
                    return initializeSearch().catch((error) => {
                        const searchStatus = document.getElementById("search-status");
                        searchStatus.textContent = String(error);
                        searchStatus.hidden = false;
                    });
                })
                .catch(showError);
        })
        .catch(showError);

async function initialize() {
    const lists = await invoke("fetch_vocab_tests", { remote });
    const list = lists.find((item) => item.id === listId);
    if (!list) throw new Error("Vocabulary list not found.");
    document.getElementById("list-title").textContent = `Words — ${list.name}`;
    window.destinationLanguage = list.dst;
    await loadTags();
    // Search mode opens on the word list alone: the form appears only once a
    // row is chosen for editing.
    if (mode === "search") return;
    if (mode === "add") {
        openEditor();
        return;
    }
    const wordId = Number(query.get("word_id"));
    if (!Number.isInteger(wordId) || wordId <= 0) {
        throw new Error("Invalid word. Open editing from a quiz question.");
    }

    const word = await invoke("fetch_word", { listId, wordId, remote });
    if (!word || Number(word.id) !== wordId) {
        throw new Error("Word not found in this vocabulary list.");
    }
    openEditor(word);
}
// The search result the user clicked opens in the editor, which is where a word
// is changed: the list is a way in, not a second editing surface.
async function initializeSearch() {
    // The local list belongs to whoever runs the app; an online list is
    // written only by its administrator, so other readers search it read-only.
    await window.clemAuthReady;
    const authSession = window.ClemAuth.getSharedAuthSession();
    let canEdit = !remote;
    const controller = installWordSearch({
        searchBar: document.getElementById("word-search-input"),
        submitButton: document.getElementById("word-search-button"),
        status: document.getElementById("search-status"),
        results: document.getElementById("word-search-results"),
        tagOptions: document.getElementById("search-tag-options"),
        search: (criteria) =>
            invoke("search_words", {
                listId,
                text: criteria.text,
                tagIds: criteria.tagIds,
                untagged: criteria.untagged,
                remote,
            }),
        onSelect: (word) => {
            // The result is being changed: the list steps aside for the form,
            // as the search view does when it hands a word over.
            document.getElementById("word-search").hidden = true;
            openEditor(word);
        },
        label: (key) => window.clemanglaiseDefaultLabels[key] ?? key,
        canEdit: () => canEdit,
    });
    const applyAccess = (session) => {
        canEdit =
            !remote ||
            (Boolean(session?.isLoggedIn) &&
                session.username === "clemanglaise_admin");
        // In search mode the form is opened from a row; losing write access
        // closes it, since its submit would fail. Add and edit are left alone.
        if (!canEdit && mode === "search") formSection.hidden = true;
        controller.refreshAccess();
    };
    applyAccess(await authSession.getStatus());
    authSession.onChange(applyAccess);
    controller.loadTags(tags);
}

function updateGenderRow() {
    document.getElementById("gender-row").hidden =
        form.elements.nature.value !== "n" ||
        !GENDERED_LANGUAGES.includes(window.destinationLanguage);
}
function openEditor(word = null) {
    currentWordId = word?.id ?? null;
    form.reset();
    form.querySelector('[type="submit"]').textContent = word ? "Edit" : "Add";
    document.getElementById("form-title").textContent = word
        ? "Edit word"
        : "Add a word";
    document.getElementById("gender-row").hidden = true;
    if (word) {
        for (const key of [
            "word",
            "meaning",
            "pronunciation",
            "comment",
            "example",
            "hint",
            "nature",
        ]) {
            const value = word[key] ?? "";
            form.elements[key].value =
                key === "meaning" ? decodeHtmlEntities(value) : value;
        }
        const nature = word.nature ?? "";
        form.elements.nature.value = nature.startsWith("n") ? "n" : nature;
        form.elements.gender.value = nature.startsWith("n")
            ? nature.slice(1)
            : "";
        updateGenderRow();
        renderTags(word.tag_ids ?? []);
    } else {
        renderTags();
    }
    formSection.hidden = false;
}
function renderTags(selected = []) {
    const root = document.getElementById("tags");
    root.replaceChildren();
    tags.forEach((tag) => {
        const label = document.createElement("label");
        label.className = "tag-filter-option";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = tag.id;
        input.checked = selected.some((id) => Number(id) === Number(tag.id));
        label.append(input, document.createTextNode(tag.name));
        root.append(label);
    });
}
async function loadTags() {
    tags = await invoke("fetch_word_tags", { listId, remote });
    renderTags();
}
// Back undoes the last step of the screen, and only search mode has one: it
// opened a word from the list, so Back returns to the list. An add or an edit
// was reached straight from the quiz, and revealing a list nobody unfurled
// would hand the reader an empty search view instead of the quiz they came
// from.
function returnToQuiz() {
    if (mode === "search" && !formSection.hidden) {
        formSection.hidden = true;
        document.getElementById("word-search").hidden = false;
        return;
    }
    const referrer = new URL(document.referrer || window.location.href);
    if (referrer.pathname.endsWith("/quiz.html"))
        window.location.href = referrer.href;
    else
        window.location.href = `quiz.html?list_id=${listId}&dst=${encodeURIComponent(window.destinationLanguage || query.get("dst") || "")}&remote=${remote}`;
}
function bindEditor() {
    document.getElementById("back").addEventListener("click", returnToQuiz);
    form.elements.nature.addEventListener("change", updateGenderRow);
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        status.textContent = "Saving…";
        const data = Object.fromEntries(new FormData(form));
        data.list_id = listId;
        data.remote = remote;
        data.id = currentWordId;
        data.nature =
            data.nature === "n" ? `n${data.gender || ""}` : data.nature;
        data.tag_ids = [
            ...document.querySelectorAll("#tags input:checked"),
        ].map((input) => Number(input.value));
        // Arabic pronunciations are stored in DIN 31635, so a quiz answer typed
        // in ASCII can be matched. Other languages are stored as typed.
        data.pronunciation = normalizePronunciationForSave(
            data.pronunciation || "",
            window.destinationLanguage,
        );
        delete data.gender;
        try {
            await invoke("save_word", { word: data });
            status.textContent = "Word saved.";
            // Adding keeps the user on the form; clear it so the next entry
            // starts empty. Editing keeps the current word loaded instead.
            if (currentWordId === null) openEditor();
        } catch (error) {
            showError(error);
        }
    });
    document.getElementById("gender-row").hidden = true;
}
async function showError(error) {
    const message = String(error);
    if (status) {
        status.textContent = message;
    } else {
        document.getElementById("word-manager-root").textContent = message;
    }
}
