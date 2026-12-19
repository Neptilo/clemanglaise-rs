/**
 * Pure text helpers shared by every client.
 *
 * These are transformations and nothing else: no DOM, no network, no state.
 * Keeping them here means the quiz and the word editor apply the same
 * normalisation to the same field.
 *
 * The lookup tables are module-private: a caller passes text to a conversion
 * function and never reaches into a table.
 */

/**
 * Replace all &#number; by the corresponding character, leaving the rest of
 * the text untouched.
 * @param {string} string - The string we want to handle
 */
function ampersandUnescape(string) {
    return string.replace(/&#(\d+);/g, (entity, code) =>
        String.fromCharCode(Number(code))
    );
}

const diacriticLetters =
    "ÀÁÂÃÄÅĄÆÇĆÈÉÊËĘÌÍÎÏŁÑŃÒÓÔÕÖØŒŠŚÙÚÛÜÝŸŽŹŻ" +
    "àáâãäåąæçćèéêëęìíîïłñńòóôõöøœšśùúûüýÿžźż";

const noDiacriticLetters = [
    "A", "A", "A", "A", "A", "A", "A", "AE", "C", "C", "E", "E",
    "E", "E", "E", "I", "I", "I", "I", "L", "N", "N", "O", "O",
    "O", "O", "O", "O", "OE", "S", "S", "U", "U", "U", "U", "Y",
    "Y", "Z", "Z", "Z",
    "a", "a", "a", "a", "a", "a", "a", "ae", "c", "c", "e", "e",
    "e", "e", "e", "i", "i", "i", "i", "l", "n", "n", "o", "o",
    "o", "o", "o", "o", "oe", "s", "s", "u", "u", "u", "u", "y",
    "y", "z", "z", "z"]

function removeDiacritics(string) {
    let ret = "";
    for (let i = 0; i < string.length; i++) {
        let c = string[i];
        let dIndex = diacriticLetters.indexOf(c);
        ret += dIndex < 0 ? c : noDiacriticLetters[dIndex];
    }
    return ret;
}

function standardizeString(string) {
    return removeDiacritics(ampersandUnescape(string)).toLowerCase();
}

// ============================================================================
// Arabic: ASCII transcription to DIN 31635
// ============================================================================

/**
 * Marker-to-letter map for the ASCII transcription of Arabic. Users without an
 * Arabic keyboard type these markers instead of Arabic script.
 */
const ASCII_DIN_MAP = {
    2: "ʾ",
    aa: "ā",
    th: "ṯ",
    j: "ǧ",
    7: "ḥ",
    H: "ḥ",
    kh: "ḫ",
    dh: "ḏ",
    sh: "š",
    S: "ṣ",
    D: "ḍ",
    T: "ṭ",
    Z: "ẓ",
    3: "ʿ",
    gh: "ġ",
    ii: "ī",
    uu: "ū",
};

// One phoneme at a time: optional leading punctuation, then "aa", "ii", "uu",
// or a letter/digit optionally followed by "h". Letters and digits are matched
// as Unicode so that a string already in DIN 31635 passes through unchanged
// (ASCII `\w` would drop "ī" and friends).
const ASCII_DIN_PHONEME = /([^\p{L}\p{N}_]*)(aa|ii|uu|[\p{L}\p{N}_]h?)/gu;

/**
 * Convert an ASCII transcription of Arabic into DIN 31635, so that an answer
 * typed on a Latin keyboard can be compared with the stored pronunciation.
 * @param {string} string - The ASCII transcription
 * @param {boolean} keepPunctuation - Keep punctuation and unmatched characters.
 *   Set to false for a player answer, which is compared phoneme by phoneme.
 * @returns {string} The DIN 31635 transcription
 */
function asciiToDin(string, keepPunctuation = true) {
    const regex = new RegExp(ASCII_DIN_PHONEME.source, "gu");
    let result = "";
    let pos = 0;
    let match;

    while ((match = regex.exec(string)) !== null) {
        const punctuation = match[1];
        const phoneme = match[2];
        if (keepPunctuation) result += punctuation;

        // A word that starts with a vowel gets a hamza.
        const startsWord = match.index === 0 || punctuation !== "";
        if (startsWord && "aiuā".includes(phoneme[0])) result += "ʾ";

        result += Object.prototype.hasOwnProperty.call(ASCII_DIN_MAP, phoneme)
            ? ASCII_DIN_MAP[phoneme]
            : phoneme;

        pos = regex.lastIndex; // Move to the end of the match
    }

    // Append any remaining characters after the last match
    if (keepPunctuation && pos < string.length) result += string.slice(pos);

    return result;
}

// Only letters, digits, a hamza (ʾ) and an ayn (ʿ) count as part of an Arabic
// answer.
const ARABIC_ANSWER_PUNCTUATION = /[^\p{L}\dʾʿ]/gu;

/**
 * Normalise an Arabic answer without touching its diacritics: "kabiir" becomes
 * "kabīr", which must only match the stored DIN transcription, not "kabir".
 */
function standardizeArabicAnswer(string) {
    return ampersandUnescape(string).toLowerCase();
}

/**
 * Strip everything that is not part of an Arabic answer: every character that
 * is not a letter, a digit, a hamza or an ayn. Kept here so the character class
 * stays private to this module.
 * @param {string} string - A standardised Arabic answer
 * @returns {string} The answer without punctuation
 */
function stripArabicAnswerPunctuation(string) {
    return string.replace(ARABIC_ANSWER_PUNCTUATION, "");
}

/**
 * Normalise a Japanese answer. The player types Hepburn rōmaji, which stores
 * and matches either with a macron ("kōkūbin") or with the vowel doubled
 * ("kookuubin"), so a macron is folded to its doubled vowel and both agree.
 * Every character that is not a Latin letter is dropped, which lets "futatsu"
 * and "fu-ta-tsu" agree.
 *
 * Only macrons appear in rōmaji, so only macrons are folded: an acute or grave
 * accent is not a long vowel and must not be read as one.
 * @param {string} string - A rōmaji answer
 * @returns {string} The answer without long-vowel marks or separators
 */
function standardizeJapaneseAnswer(string) {
    return ampersandUnescape(string)
        .toLowerCase()
        .replace(/ā/g, "aa")
        .replace(/ī/g, "ii")
        .replace(/ū/g, "uu")
        .replace(/ē/g, "ee")
        .replace(/ō/g, "oo")
        .replace(/\u2019|'/g, "")
        .replace(/[^a-z]/g, "");
}

// ============================================================================
// Chinese: pinyin with tone marks
// ============================================================================

// Tone marks per base vowel, indexed by tone number (0 keeps the plain vowel).
// "ü" is written "v", since a Latin keyboard has no ü key.
const PINYIN_ACCENTS = {
    a: ["a", "ā", "á", "ǎ", "à"],
    e: ["e", "ē", "é", "ě", "è"],
    i: ["i", "ī", "í", "ǐ", "ì"],
    o: ["o", "ō", "ó", "ǒ", "ò"],
    u: ["u", "ū", "ú", "ǔ", "ù"],
    v: ["ü", "ǖ", "ǘ", "ǚ", "ǜ"],
};

// Every vowel form a pinyin syllable may carry, tone marks included.
const PINYIN_VOWELS = "aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜv";

/**
 * One pinyin syllable: an optional initial, the nucleus vowel and an optional
 * coda, followed by an optional tone number and trailing punctuation.
 */
const PINYIN_SYLLABLE = new RegExp(
    `([bcdfgj-np-tw-z]?h?[iu]?)([${PINYIN_VOWELS}r])([iounr]?g?)(\\d?)(\\W*)`,
    "gi"
);

/**
 * Convert the tone numbers of a pinyin answer into tone marks, so "wen2hua4"
 * becomes "wénhuà". The number is optional, so a transcription written with
 * marks already passes through unchanged.
 * @param {string} string - A pinyin answer, with or without tone numbers
 * @param {string} separator - What to put between syllables; "" drops it
 * @returns {string} The answer with tone marks
 */
function numbersToAccents(string, separator = "") {
    let result = "";
    let separation = "";
    let match;
    PINYIN_SYLLABLE.lastIndex = 0;

    while ((match = PINYIN_SYLLABLE.exec(string)) !== null) {
        result += separation;
        const [, initial, nucleus, coda, number, trailing] = match;
        const tone = Number(number) || 0;
        const marked = PINYIN_ACCENTS[nucleus[0].toLowerCase()]?.[tone] ?? nucleus;
        // A tone mark belongs to the vowel, so its case follows the vowel's.
        result +=
            initial +
            (nucleus[0] === nucleus[0].toLowerCase()
                ? marked
                : marked.toUpperCase()) +
            coda;
        separation = separator === "" ? trailing : separator;
    }

    return result;
}

// Syllable shapes. The order is deliberate: "er" must match before a bare "e",
// a full syllable (including its coda) before a lone "r", and an apostrophe is
// a boundary to drop rather than a syllable.
const PINYIN_SEPARATION = new RegExp(
    `[${"eēéěè"}]r` + // "er" as a standalone syllable, before "e" alone
        `|[bcdfgj-np-tw-z]?h?[iu]?[${PINYIN_VOWELS}][iu]?(?:ng?(?![${PINYIN_VOWELS}]))?` + // a full syllable, including a coda
        `|r` + // a syllabic r left on its own
        `|'`, // an apostrophe separates, and is dropped
    "gi"
);

/**
 * Split a pinyin answer into its syllables, spaced the way a dictionary writes
 * them: "wénhuà" becomes "wén huà". A player may type the syllables joined,
 * spaced or apostrophised; the comparison then sees the same form either way.
 * @param {string} string - A pinyin answer
 * @param {string} separator - What to put between syllables
 * @returns {string} The syllables joined by the separator
 */
function separatePinyin(string, separator = " ") {
    const syllables = [];
    let match;
    PINYIN_SEPARATION.lastIndex = 0;

    while ((match = PINYIN_SEPARATION.exec(string)) !== null) {
        const syllable = match[0];
        // An apostrophe only marks a syllable boundary.
        if (syllable === "'") continue;
        syllables.push(syllable);
    }

    return syllables.join(separator);
}

// ============================================================================
// Russian: Latin transcription to Cyrillic
// ============================================================================

// One Cyrillic letter and the spellings a player may type for it: BGN/PCGN
// first, since that is the base, then the ISO 9 letters a reader of a
// dictionary may reach for. A pattern is an alternation, which takes the first
// branch that matches, so the digraphs come before their first letters. Both
// directions of the comparison are built from this, so a letter can never be
// transcribed back into something it was not typed as.
const RUSSIAN_LETTER_SPELLINGS = [
    ["щ", ["shch", "sch", "ŝ"]],
    ["ё", ["yo", "ë"]], ["ю", ["yu", "û"]], ["я", ["ya", "â"]],
    ["ж", ["zh", "ž"]], ["х", ["kh", "h"]], ["ц", ["ts", "c"]],
    ["ч", ["ch", "č"]], ["ш", ["sh", "š"]],
    ["а", ["a"]], ["б", ["b"]], ["в", ["v"]], ["г", ["g"]], ["д", ["d"]],
    ["е", ["e"]], ["э", ["e", "è"]], ["з", ["z"]], ["и", ["i"]], ["к", ["k"]], ["л", ["l"]],
    ["м", ["m"]], ["н", ["n"]], ["о", ["o"]], ["п", ["p"]], ["р", ["r"]],
    ["с", ["s"]], ["т", ["t"]], ["у", ["u"]], ["ф", ["f"]],
];

// The signs are silent, so they carry nothing in a comparison and are dropped
// from both sides.
const RUSSIAN_LETTER = /[\u0430-\u044f\u0451]/g;
const NON_RUSSIAN = /[^а-яё]/g;

// Vowels, so that the letter beside a "y" can be read.
const RUSSIAN_VOWELS = "аеёиоуыэюя";
const LATIN_VOWELS = "aeiou";

// A Cyrillic letter to the spelling that transcribes it back, derived from the
// table above. "ы" and "й" are absent on purpose: both are typed "y", so they
// are read from context in `latinToCyrillic`.
const RUSSIAN_LATIN = new Map([
    ...RUSSIAN_LETTER_SPELLINGS.map(([letter, spellings]) => [letter, spellings[0]]),
    ["й", "y"],
    ["ы", "y"],
]);

// Longest spelling first, and the order is load-bearing: an alternation takes
// the first branch that matches, so a table listed letter by letter would read
// "ch" as "c" then "h" and turn "vecher" into "vetskher".
const LATIN_CYRILLIC_PAIRS = RUSSIAN_LETTER_SPELLINGS.flatMap(
    ([letter, spellings]) => spellings.map((spelling) => [spelling, letter])
).sort(([a], [b]) => b.length - a.length);

// "j" and "y" need a look at their surroundings, so they are matched here and
// read below rather than mapped through the table.
const LATIN_CYRILLIC = new RegExp(
    LATIN_CYRILLIC_PAIRS.map(([latin]) => latin).join("|") + "|j|y",
    "g"
);

/**
 * Reduce Russian text to its canonical transcription, so that two spellings of
 * the same word agree: "На здоровье!" and "na zdorovye" both become
 * "nazdorove". Every character outside the Russian alphabet is dropped, so
 * spaces, punctuation, capital letters and an apostrophe stand for a sign the
 * player may leave out.
 *
 * A final "й" is dropped too: it carries hardly any contrast of its own, and a
 * player who writes "moy" for "мой" should not be marked wrong for it. Every
 * other "й" stays, so "мои" and "мой" remain different words.
 * @param {string} string - Russian text, or a transcription of it
 * @returns {string} The canonical transcription
 */
function standardizeRussianAnswer(string) {
    const lowered = ampersandUnescape(string).toLowerCase();
    const letters = lowered.match(RUSSIAN_LETTER);
    if (!letters) return "";

    return letters
        .filter((letter, index) => !(letter === "й" && index === letters.length - 1))
        .map((letter) => RUSSIAN_LATIN.get(letter) ?? "")
        .join("");
}

// Where a "y" sits decides whether it is a "ы" or a "й", since Russian never
// puts "ы" after a vowel and never puts "й" after a consonant.
const LATIN_Y_IS_YTSI = new RegExp(`[bvgdzhzklmnprstfkhc]y(?![${LATIN_VOWELS}])`);

/**
 * Transcribe a Latin transcription of Russian back into Cyrillic, so that a
 * typed answer can be reduced like the stored word. Text already in Cyrillic
 * passes through untouched, so a player with a Russian keyboard may type the
 * word itself.
 *
 * The two places the transcription family leaves open are read from context
 * rather than guessed silently:
 * - "y" after a consonant is "ы" ("my" is "мы"), after a vowel it is "й"
 *   ("moy" is "мой"), and before a vowel it is the mark of iotisation and
 *   belongs to no letter at all ("zdorovye" is "здоровье").
 * - An apostrophe stands for either sign, which are both silent once the
 *   comparison reduces the word.
 * @param {string} string - A Latin transcription, or Russian text
 * @returns {string} The Cyrillic form
 */
function latinToCyrillic(string) {
    const map = new Map(LATIN_CYRILLIC_PAIRS);
    const lowered = ampersandUnescape(string).toLowerCase();
    let result = "";
    let pos = 0;
    let match;
    LATIN_CYRILLIC.lastIndex = 0;

    while ((match = LATIN_CYRILLIC.exec(lowered)) !== null) {
        result += lowered.slice(pos, match.index).replace(NON_RUSSIAN, "");
        pos = LATIN_CYRILLIC.lastIndex;

        const latin = match[0];
        if (map.has(latin)) {
            result += map.get(latin) ?? "";
            continue;
        }
        if (latin === "j") {
            result += "й";
            continue;
        }

        // A "y": its neighbours in the typed text, not in the Cyrillic built so
        // far, decide which letter it is.
        const before = lowered[match.index - 1] ?? "";
        const after = lowered[pos] ?? "";
        // A "y" before a vowel marks iotisation and belongs to no letter of its
        // own ("zdorovye" is "здоровье"); at the end of a word there is no
        // such vowel, and an empty string must not read as one.
        if (after !== "" && (LATIN_VOWELS.includes(after) || after === "'")) continue;
        result += LATIN_Y_IS_YTSI.test(before + "y" + after) ? "ы" : "й";
    }

    return result + lowered.slice(pos).replace(NON_RUSSIAN, "");
}

/**
 * Normalise a pronunciation before it is stored. Arabic is stored in
 * DIN 31635, so that a pronunciation typed in ASCII can still be matched by a
 * quiz answer typed in ASCII. Other languages are stored exactly as typed.
 * @param {string} pronunciation - The pronunciation as entered in the editor
 * @param {string} language - Target language code, e.g. "ar"
 * @returns {string} The pronunciation to store
 */
function normalizePronunciationForSave(pronunciation, language) {
    if (language !== "ar" || !pronunciation) return pronunciation;
    return asciiToDin(pronunciation, true);
}

// ============================================================================
// Exports (for module systems, otherwise global)
// ============================================================================

// Check if we're in a module environment
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        ampersandUnescape,
        asciiToDin,
        latinToCyrillic,
        normalizePronunciationForSave,
        numbersToAccents,
        removeDiacritics,
        separatePinyin,
        standardizeArabicAnswer,
        standardizeJapaneseAnswer,
        standardizeRussianAnswer,
        standardizeString,
        stripArabicAnswerPunctuation,
    };
}
