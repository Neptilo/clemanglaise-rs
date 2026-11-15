/**
 * The quiz screen's DOM wiring: what the screen does once a question has
 * arrived, as opposed to where the question comes from. Each entry script
 * supplies its own data path and calls these.
 */

// quiz-logic.js loads first as a plain script and declares its functions as
// globals, so it is reached through the global rather than re-declared. Under
// Node (unit tests) those globals do not exist, so the module is required.
const quizLogic =
    typeof module !== "undefined" && module.exports
        ? require("./quiz-logic.js")
        : {
              checkAnswer: globalThis.checkAnswer,
              setAnswerVisible: globalThis.setAnswerVisible,
          };

/**
 * Answer the current question: compare the typed answer, show the verdict,
 * switch the screen to its answer step, then hand the verdict to the caller to
 * record.
 *
 * The four steps are one unit because their order is what keeps the screen
 * consistent: the verdict lands on the state before anything can read it, the
 * score recorded is the one just shown, and the answer block only replaces the
 * field once the comparison has read it.
 * @param {Object} options
 * @param {Object} options.input - The answer field
 * @param {Object} options.state - The quiz state receiving the verdict
 * @param {string} options.expectedAnswer - Markup of the answer to compare with
 * @param {string} [options.language] - Target language code
 * @param {Object} [options.messageElem] - Element that receives the verdict
 * @param {Function} options.onScored - Records the verdict; may be async, and a
 *   rejection is logged here so a network error cannot lose the answer step
 */
async function submitQuizAnswer({
    input,
    state,
    expectedAnswer,
    language,
    messageElem,
    onScored,
}) {
    state.correct = quizLogic.checkAnswer(input.value, expectedAnswer, language);
    if (messageElem) {
        messageElem.innerHTML = state.correct
            ? `<b style="color:green;">${t("Correct!")}</b>`
            : `<b style="color:red;">${t("Wrong!")}</b>`;
    }

    // One OK button at a time: the one next to the field goes away and the
    // answer's own button takes over.
    quizLogic.setAnswerVisible(true);

    try {
        await onScored();
    } catch (error) {
        console.error('Error submitting answer:', error);
    }
}

/**
 * Clear the answered question and load the next one.
 *
 * The pool size is updated here rather than in the caller because it follows
 * the verdict just recorded: `state.correct` has to be set before this runs.
 * @param {Object} options
 * @param {Object} options.input - The answer field
 * @param {Object} options.state - The quiz state whose list size adapts
 * @param {Function} options.loadNext - Asks for and renders the next question
 */
function moveToNextQuestion({ input, state, loadNext }) {
    // clear everything
    quizLogic.setAnswerVisible(false);
    input.value = '';

    // update list size depending on whether the last answer was correct
    state.updateListSize();

    loadNext();
}

/**
 * Point the Enter key at whichever OK button the current step offers, so the
 * quiz can be played without a mouse.
 * @param {Object} options
 * @param {Object} options.input - The answer field receiving the key
 * @param {Object} options.answerElem - Element hidden while the question is asked
 * @param {Object} options.questionButton - OK button of the asking step
 * @param {Object} options.answerButton - OK button of the answer step
 */
function installQuizEnterKey({ input, answerElem, questionButton, answerButton }) {
    input.addEventListener('keypress', (event) => {
        // If the user presses the "Enter" key on the keyboard
        if (event.key !== 'Enter') return;
        // Cancel the default action, if needed
        event.preventDefault();
        if (answerElem.hasAttribute('hidden')) questionButton.click();
        else answerButton.click();
    });
}

// ============================================================================
// Exports (for module systems, otherwise global)
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        installQuizEnterKey,
        moveToNextQuestion,
        submitQuizAnswer,
    };
}
