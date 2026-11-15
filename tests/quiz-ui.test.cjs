const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

// Run from the rs folder:
//   node.exe --test tests/quiz-ui.test.cjs
//
// Covers the quiz screen's DOM wiring. The browser suites prove the screen asks
// and displays; these cover the contracts a browser run cannot reach without a
// failing score submission.
const quizUiPath = path.join(__dirname, "..", "src", "common", "quiz-ui.js");
const quizLogicPath = path.join(__dirname, "..", "src", "common", "quiz-logic.js");
const { submitQuizAnswer, moveToNextQuestion } = require(quizUiPath);
const { createQuizState } = require(quizLogicPath);

// setAnswerVisible reaches into the document for its four elements.
function stubDocument() {
    const element = (id) => ({ id, hidden: false, disabled: false, focus() {} });
    const elements = {
        answer: element("answer"),
        "validate-question-button": element("validate-question-button"),
        "validate-answer-button": element("validate-answer-button"),
        input: element("input"),
    };
    global.document = { getElementById: (id) => elements[id] ?? null };
    return elements;
}

test("the score recorded is the verdict of the answer just given", async () => {
    stubDocument();
    try {
        const state = createQuizState();
        // The previous answer was wrong: recording it now would credit the
        // player for an answer they have not given.
        state.correct = false;

        let recorded = null;
        await submitQuizAnswer({
            input: { value: "cat" },
            state,
            expectedAnswer: "cat",
            language: "fr",
            onScored: () => {
                recorded = state.correct;
            },
        });

        assert.equal(recorded, true);
    } finally {
        delete global.document;
    }
});

test("a failing score submission still leaves the answer on screen", async () => {
    const elements = stubDocument();
    const realConsoleError = console.error;
    console.error = () => {};
    try {
        const state = createQuizState();
        await submitQuizAnswer({
            input: { value: "cat" },
            state,
            expectedAnswer: "cat",
            language: "fr",
            // A refused or offline request: the player must still see the
            // answer they were waiting for, and be able to move on.
            onScored: () => Promise.reject(new Error("network down")),
        });

        assert.equal(elements.answer.hidden, false);
    } finally {
        console.error = realConsoleError;
        delete global.document;
    }
});

test("the next question is asked for with the pool the last verdict implies", () => {
    stubDocument();
    try {
        const state = createQuizState();
        state.correct = true;
        const poolBeforeAnswer = state.listSizeLimit;

        let poolWhenAsked = null;
        moveToNextQuestion({
            input: { value: "cat" },
            state,
            loadNext: () => {
                poolWhenAsked = state.listSizeLimit;
            },
        });

        // A right answer widens the pool, and the request for the next question
        // carries that wider one: adapting after asking would ask with the old
        // size and lose the adaptation.
        assert.ok(
            poolWhenAsked > poolBeforeAnswer,
            `asked with ${poolWhenAsked}, the pool was ${poolBeforeAnswer} before the answer`,
        );
    } finally {
        delete global.document;
    }
});
