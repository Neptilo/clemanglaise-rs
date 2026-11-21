const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Run from the rs folder:
//   node.exe --test tests/word-search.test.cjs
//
// Covers the shared search module's contracts: the order its answers may paint
// in, the text a row shows, what a click hands back, how the tag filter travels,
// and how a stored part of speech is named. The browser suites prove the screen
// is wired; these cover the rules a browser run cannot time or read reliably.
const searchPath = path.join(__dirname, "..", "src", "common", "word-search.js");
const { installWordSearch, natureLabel } = require(searchPath);

/**
 * The few DOM members the module touches. A table answers `tBodies`, kept here
 * as one body whose children are the rows.
 */
function stubDocument() {
    const element = (tag) => {
        const node = {
            tag,
            children: [],
            listeners: {},
            textContent: "",
            className: "",
            title: "",
            attributes: {},
            queries: [],
            replaceChildren() {
                this.children = [];
            },
            append(...nodes) {
                this.children.push(...nodes);
                for (const node of nodes) node.parent = this;
            },
            addEventListener(name, handler) {
                this.listeners[name] = handler;
            },
            setAttribute(name, value) {
                this.attributes[name] = value;
            },
            // The module reads a checkbox selection through this selector.
            querySelectorAll() {
                return this.queries;
            },
            click() {
                this.listeners.click();
            },
        };
        if (tag === "table") node.tBodies = [element("tbody")];
        if (tag === "textarea") {
            // The module decodes stored entities by assigning `innerHTML` and
            // reading the element's `value`, which is what an HTML parser does.
            Object.defineProperty(node, "innerHTML", {
                set(html) {
                    this.value = String(html)
                        .replace(/&#(\d+);/g, (_, code) =>
                            String.fromCharCode(Number(code)),
                        )
                        .replace(/&amp;/g, "&")
                        .replace(/&lt;/g, "<")
                        .replace(/&gt;/g, ">")
                        .replace(/&quot;/g, '"');
                },
            });
            node.value = "";
        }
        return node;
    };
    global.document = {
        createElement: element,
        createTextNode: (text) => ({ text }),
    };
    return {
        searchBar: Object.assign(element("input"), { value: "" }),
        submitButton: element("button"),
        status: element("p"),
        results: element("table"),
        tagOptions: element("div"),
        element,
    };
}

function mount({ search, onSelect = () => {}, label = (key) => key }) {
    const parts = stubDocument();
    const controller = installWordSearch({
        searchBar: parts.searchBar,
        submitButton: parts.submitButton,
        status: parts.status,
        results: parts.results,
        tagOptions: parts.tagOptions,
        search,
        onSelect,
        label,
        emptyLabel: "No word matches this search.",
    });
    return { ...parts, controller };
}

test("a slower earlier answer does not paint over a newer one", async () => {
    const resolvers = [];
    const { results, controller } = mount({
        search: () =>
            new Promise((resolve) => {
                resolvers.push(resolve);
            }),
    });
    try {
        const first = controller.run();
        const second = controller.run();

        // The second search answers first, as a narrow query can overtake a
        // wide one; the wide answer must then be dropped rather than shown.
        resolvers[1]([{ id: 2, word: "chien", meaning: "dog", tags: [] }]);
        await second;
        resolvers[0]([
            { id: 1, word: "chat", meaning: "cat", tags: [] },
            { id: 2, word: "chien", meaning: "dog", tags: [] },
        ]);
        await first;

        assert.equal(results.tBodies[0].children.length, 1);
        // Column 1 is the word itself; column 0 holds the editor icon.
        assert.equal(
            results.tBodies[0].children[0].children[1].textContent,
            "chien",
        );
    } finally {
        delete global.document;
    }
});

test("a translated meaning shows the text that was stored, not its markup", async () => {
    const { results, controller } = mount({
        search: async () => [
            {
                id: 1,
                word: "chat",
                meaning: "l&#39;chat &amp; le chat",
                tags: [],
            },
        ],
    });
    try {
        await controller.run();
        // The translation column of the stored data carries HTML entities. A
        // reader of the result must see the apostrophe, and a `<` must not
        // become an element. Column 2 is the translation, after the word.
        const translation = results.tBodies[0].children[0].children[2];
        assert.equal(translation.textContent, "l'chat & le chat");
    } finally {
        delete global.document;
    }
});

test("clicking a result hands back the whole record so it can be edited", async () => {
    const word = { id: 1, word: "chat", meaning: "cat", tag_ids: [2], tags: [] };
    let selected = null;
    const { results, controller } = mount({
        search: async () => [word],
        onSelect: (chosen) => {
            selected = chosen;
        },
    });
    try {
        await controller.run();
        // The first cell of a row is the button that opens the word.
        results.tBodies[0].children[0].children[0].children[0].click();
        // The editor needs the record, not just its id: it fills the form from
        // the fields it is given.
        assert.deepEqual(selected, word);
    } finally {
        delete global.document;
    }
});

test("the tags dropdown sends the untagged words as a flag, never as a tag id", async () => {
    const criteria = [];
    const { tagOptions, controller } = mount({
        search: async (asked) => {
            criteria.push(asked);
            return [];
        },
    });
    try {
        controller.loadTags([{ id: 2, name: "Nouns" }]);
        // "Without any tags" is the first option and carries value 0, which no
        // tag can have: sending it as an id would filter on a tag that does not
        // exist and answer nothing.
        tagOptions.queries = [
            { value: "0", checked: true },
            { value: "2", checked: true },
        ];
        tagOptions.children[0].children[0].listeners.change();

        assert.deepEqual(criteria.pop(), {
            text: "",
            tagIds: [2],
            untagged: true,
        });
    } finally {
        delete global.document;
    }
});

test("a stored part of speech is named, and a noun keeps its gender", () => {
    const label = (key) => key;
    // The stored column holds codes, which a reader cannot use. "nm" is a
    // masculine noun, so the gender follows the base code rather than being a
    // separate column.
    assert.equal(natureLabel("nm", label), "NOUN_LABEL (MASCULINE_LABEL)");
    assert.equal(natureLabel("v", label), "VERB_LABEL");
    // An unfamiliar code must still be shown rather than silently blanked: the
    // row is the only place a reader sees what was stored.
    assert.equal(natureLabel("xyz", label), "xyz");
});
