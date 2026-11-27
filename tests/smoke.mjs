import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { after, test } from 'node:test';

const run = promisify(execFile);
const skill = fileURLToPath(new URL('../skills/review-mode/', import.meta.url));
const tempRoot = await realpath(tmpdir());
const scratch = await realpath(await mkdtemp(join(tempRoot, 'review-mode-smoke-')));
const quiz = fileURLToPath(new URL('../skills/review-mode/assets/quiz.example.json', import.meta.url));

after(async () => {
  if (dirname(scratch) === tempRoot && basename(scratch).startsWith('review-mode-smoke-')) {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
});

async function node(script, ...args) {
  const { stdout } = await run(process.execPath, [join(skill, 'scripts', script), ...args]);
  return stdout;
}

test('resumes a teaching checkpoint and isolates late assessment updates', async () => {
  const request = join(scratch, 'checkpoint-request.json');
  const checkpoint = (...args) => node('checkpoint.mjs', ...args);
  const inspect = async (unit) => JSON.parse(await checkpoint('inspect', scratch, unit));
  const save = async (payload) => {
    await writeFile(request, JSON.stringify(payload), 'utf8');
    return JSON.parse(await checkpoint('write', scratch, request));
  };
  assert.deepEqual(await inspect('ch-05'), { state: null, revision: 0, unitDigest: null, unitMarkdown: null });
  const first = await save({
    kind: 'teaching', unit: 'ch-05', expectedUnitDigest: null, expectedRevision: 0,
    unitMarkdown: '# 第5章\n大测待做',
    resume: { activeUnit: 'ch-05', section: '5.1', nextAction: '完成第五章' }
  });
  assert.equal(first.state.revision, 1);
  const next = await save({
    kind: 'teaching', unit: 'ch-06', expectedUnitDigest: null, expectedRevision: 1,
    unitMarkdown: '# 第6章\n已开课',
    resume: { activeUnit: 'ch-06', section: '6.2', nextAction: '讲第六章第二节' }
  });
  const graded = await save({
    kind: 'assessment', unit: 'ch-05', expectedUnitDigest: first.unitDigest,
    unitMarkdown: '# 第5章\n大测已批改'
  });
  assert.equal(graded.teachingIndexUpdated, false);
  assert.deepEqual((await inspect('ch-06')).state, next.state);
  await assert.rejects(save({
    kind: 'assessment', unit: 'ch-05', expectedUnitDigest: first.unitDigest,
    unitMarkdown: '旧内容'
  }), /Chapter changed/);
  assert.match((await inspect('ch-05')).unitMarkdown, /已批改/);
  await assert.rejects(checkpoint('inspect', scratch, '../other'), /chapter ID/);
  await assert.rejects(save({
    kind: 'assessment', unit: 'ch-05', expectedUnitDigest: graded.unitDigest, unitMarkdown: '旧内容',
    resume: { activeUnit: 'ch-05', section: '5.1', nextAction: '倒退' }
  }), /cannot change/);
});

test('exam rendering rejects answer keys and escapes embedded closing tags', async () => {
  const input = join(scratch, 'exam.json');
  const output = join(scratch, 'exam.html');
  const html = (file) => readFile(file, 'utf8');
  const spec = { id: 'demo-exam-v1', mode: 'exam', title: '试卷',
    questions: [{ id: '1', prompt: '</script><em>只当作文字</em>', options: ['2', '3'] }] };
  await writeFile(input, JSON.stringify(spec), 'utf8');
  await node('render-quiz.mjs', input, output);
  const rendered = await html(output);
  assert.match(rendered, /\\u003c\/script>/);
  assert.doesNotMatch(rendered, /<em>只当作文字<\/em>/);
  const embedded = rendered.match(/data-quiz-data>([^]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(embedded), spec);
  spec.questions[0].answer = 0;
  await writeFile(input, JSON.stringify(spec), 'utf8');
  await assert.rejects(node('render-quiz.mjs', input, output), /unsupported fields/);
});

test('native browser practice and exam interactions', {skip: !process.env.REVIEW_MODE_TEST_BROWSER}, async () => {
  const practicePath = join(scratch, 'browser-practice.html');
  const examInput = join(scratch, 'browser-exam.json');
  const examPath = join(scratch, 'browser-exam.html');
  await node('render-quiz.mjs', quiz, practicePath);
  await writeFile(examInput, JSON.stringify({
    id: 'browser-exam-v1', title: '大测', mode: 'exam',
    questions: [{ id: '1', prompt: '单选', options: ['甲', '乙'] }, { id: '2', prompt: '写理由' }]
  }), 'utf8');
  await node('render-quiz.mjs', examInput, examPath);

  const browserDoc = join(scratch, 'browser.html');
  const checks = String.raw`
    function check(condition, name) { if (!condition) throw new Error(name); }
    try {
      const practice = document.querySelector('#review-quiz-fictional-ch01-practice-v1');
      const exam = document.querySelector('#review-quiz-browser-exam-v1');
      const fold = practice.querySelector('details');
      check(!fold.open, 'answer open by default');
      fold.querySelector('summary').click();
      check(fold.open, 'answer not opened');
      fold.querySelector('summary').click();
      check(!fold.open, 'answer not closed');
      practice.querySelector('button').click();
      check(practice.querySelector('[aria-live]').textContent.includes('请先完成'), 'missing response not found');
      practice.querySelectorAll('input')[1].click();
      practice.querySelector('button').click();
      check(practice.querySelector('[aria-live]').textContent.includes('正确'), 'grading not shown');
      check(practice.querySelector('button').disabled, 'repeat submission allowed');
      check(!exam.querySelector('details'), 'exam has answer controls');
      exam.querySelector('textarea').value = '我的理由';
      exam.querySelector('button').click();
      const proposed = exam.querySelector('textarea[readonly]').value;
      check(proposed.includes('正式交卷') && proposed.includes('未答') && proposed.includes('我的理由'), 'exam reply incomplete');
      check(!exam.querySelector('[aria-live]').textContent.includes('正确'), 'exam graded before submission');
      document.body.dataset.result = 'review-mode-browser-pass';
    } catch (error) {
      document.body.dataset.result = 'failed: ' + error.message;
    }`;
  await writeFile(browserDoc, '<!doctype html><meta charset="utf-8"><body>' +
    await readFile(practicePath, 'utf8') + await readFile(examPath, 'utf8') +
    '<script>' + checks + '</script></body>', 'utf8');
  const { stdout } = await run(process.env.REVIEW_MODE_TEST_BROWSER, [
    '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
    '--user-data-dir=' + join(scratch, 'chrome-profile'), '--dump-dom', pathToFileURL(browserDoc).href
  ], { windowsHide: true, timeout: 25000, maxBuffer: 2_000_000 });
  assert.match(stdout, /<body data-result="review-mode-browser-pass">/, stdout.match(/<body[^>]*>/)?.[0]);
});
