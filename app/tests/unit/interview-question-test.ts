import { module, test } from 'qunit'
import { questionOf } from 'kiln/components/interviews/question-text'

// The question card of an interview (board A2) reads the choices from the text of Foreman.
module('Unit | the question of an interview', function () {
  test('a question with numbered choices gives the prompt, the reason and the choices', function (assert) {
    const text = [
      'I read the idea.',
      'What does the grid show first?',
      'Why I ask: a first measure takes one frame.',
      '1. A skeleton row\n2) **Nothing**: measure first\n3. Other: I will say it in my own words',
    ].join('\n\n')

    assert.deepEqual(questionOf(text), {
      prompt: 'What does the grid show first?',
      why: 'a first measure takes one frame.',
      choices: ['A skeleton row', 'Nothing: measure first', 'Other: I will say it in my own words'],
    })
  })

  test('a text with no choice, or with one choice, is not a question card', function (assert) {
    assert.strictEqual(questionOf('What does a row do?'), null)
    assert.strictEqual(questionOf('The steps:\n\n1. Read the code'), null)
  })

  test('a numbered list with text after it is not a question card', function (assert) {
    assert.strictEqual(
      questionOf('I did this:\n1. Read\n2. Wrote\n\nThe page is in the repo.'),
      null,
    )
  })

  test('the card keeps the letters of each script', function (assert) {
    assert.deepEqual(questionOf('どれですか？\n1. 王伟\n2. Иван Петров')?.choices, [
      '王伟',
      'Иван Петров',
    ])
  })
})
