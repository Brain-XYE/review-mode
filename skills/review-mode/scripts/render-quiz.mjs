import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function checkKeys(object, keys, label) {
  if (!object || typeof object !== 'object' || Array.isArray(object) ||
      Object.keys(object).some((key) => !keys.includes(key))) {
    throw new Error(`Invalid or unsupported fields in ${label}`);
  }
}

function checkText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing ${label}`);
}

export function validateQuiz(quiz) {
  checkKeys(quiz, ['id', 'title', 'mode', 'note', 'questions'], 'quiz');
  if (typeof quiz.id !== 'string' || !idPattern.test(quiz.id)) throw new Error('Invalid quiz ID');
  checkText(quiz.title, 'quiz title');
  if (quiz.note !== undefined) checkText(quiz.note, 'quiz note');
  if (!['practice', 'diagnostic', 'exam'].includes(quiz.mode)) throw new Error('Invalid quiz mode');
  if (!Array.isArray(quiz.questions) || !quiz.questions.length) throw new Error('No questions');
  if (quiz.mode === 'diagnostic' && quiz.questions.length !== 2) throw new Error('Diagnostic requires two questions');
  const seen = new Set();
  for (const question of quiz.questions) {
    const keys = ['id', 'prompt', 'options'];
    if (quiz.mode !== 'exam') keys.push('answer', 'explanation');
    checkKeys(question, keys, 'question');
    if (typeof question.id !== 'string' || !idPattern.test(question.id) || seen.has(question.id)) {
      throw new Error('Question IDs must be valid and unique');
    }
    seen.add(question.id);
    checkText(question.prompt, `prompt for ${question.id}`);
    if (question.options !== undefined) {
      if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 8) {
        throw new Error(`Provide 2 to 8 choices for ${question.id}`);
      }
      question.options.forEach((item) => checkText(item, 'choice text'));
      if (new Set(question.options.map((item) => item.trim())).size !== question.options.length) {
        throw new Error(`Duplicate choices for ${question.id}`);
      }
      if (quiz.mode !== 'exam' && (!Number.isInteger(question.answer) || question.answer < 0 ||
          question.answer >= question.options.length)) throw new Error(`Invalid answer for ${question.id}`);
    } else if (question.answer !== undefined) {
      throw new Error(`Free response ${question.id} uses explanation only`);
    }
    if (quiz.mode !== 'exam') checkText(question.explanation, `explanation for ${question.id}`);
  }
}

async function main() {
  const [inputPath, outputPath, extra] = process.argv.slice(2);
  if (!inputPath || !outputPath || extra || extname(outputPath).toLowerCase() !== '.html') {
    throw new Error('Usage: node render-quiz.mjs <quiz.json> <output.html>');
  }
  const quiz = JSON.parse((await readFile(inputPath, 'utf8')).replace(/^\uFEFF/, ''));
  validateQuiz(quiz);
  const asset = await readFile(new URL('../assets/quiz.fragment.html', import.meta.url), 'utf8');
  const template = asset.replaceAll('__REVIEW_QUIZ_ID__', () => quiz.id);
  // JSON is placed inside a script element. Escape the opening character of HTML tags.
  const data = JSON.stringify(quiz).replaceAll('<', '\\u003c');
  const html = template.replace('__REVIEW_QUIZ_DATA__', () => data);
  if (Buffer.byteLength(html, 'utf8') >= 1_000_000) throw new Error('Quiz exceeds 1 MB');
  await writeFile(outputPath, html, 'utf8');
  process.stdout.write(`Wrote ${quiz.mode} quiz with ${quiz.questions.length} questions to ${outputPath}\n`);
}

// The entry point is also importable for validation.
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
