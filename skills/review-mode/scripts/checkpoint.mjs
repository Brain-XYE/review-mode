import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function unitId(value) {
  if (typeof value !== 'string' || !/^ch-[0-9]{2,5}$/.test(value)) {
    throw new Error('Use a chapter ID like ch-05');
  }
  return value;
}

async function nodeAt(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function directory(path, create = false) {
  let entry = await nodeAt(path);
  if (!entry && create) {
    try {
      await mkdir(path);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    entry = await nodeAt(path);
  }
  if (entry && (!entry.isDirectory() || entry.isSymbolicLink())) {
    throw new Error(`Expected a regular directory: ${path}`);
  }
}

async function optionalText(path) {
  const entry = await nodeAt(path);
  if (!entry) return null;
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`Expected a regular file: ${path}`);
  return readFile(path, 'utf8');
}

function json(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function digest(text) {
  return text === null ? null : createHash('sha256').update(text).digest('hex');
}

function validText(value) {
  return typeof value === 'string' && !!value.trim() && value.length <= 2000;
}

function checkedResume(value) {
  if (!value || !validText(value.section) || !validText(value.nextAction)) throw new Error('Invalid resume');
  return { activeUnit: unitId(value.activeUnit), section: value.section, nextAction: value.nextAction };
}

async function readIndex(path) {
  const text = await optionalText(path);
  if (text === null) return null;
  const state = json(text);
  if (state?.schemaVersion !== 1) throw new Error('Unsupported state.json schema version');
  checkedResume(state);
  if (!Number.isSafeInteger(state.revision) || state.revision < 0 ||
      typeof state.updatedAt !== 'string' || !Number.isFinite(Date.parse(state.updatedAt))) {
    throw new Error('Invalid state.json revision or timestamp');
  }
  return state;
}

async function replace(path, text) {
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' });
  try {
    await rename(temporary, path);
  } catch (error) {
    try { await unlink(temporary); } catch { /* Preserve the original error. */ }
    throw error;
  }
}

function checkRequest(request) {
  if (!request || !['teaching', 'assessment'].includes(request.kind)) {
    throw new Error('Checkpoint kind must be teaching or assessment');
  }
  unitId(request.unit);
  const expected = request.expectedUnitDigest;
  if (expected !== null && (typeof expected !== 'string' || !/^[0-9a-f]{64}$/.test(expected))) {
    throw new Error('An expectedUnitDigest returned by inspect is required');
  }
  if (typeof request.unitMarkdown !== 'string' || !request.unitMarkdown.trim() ||
      Buffer.byteLength(request.unitMarkdown) > 100_000) throw new Error('Invalid chapter Markdown');
  if (request.kind === 'assessment') {
    if (request.resume !== undefined || request.expectedRevision !== undefined) {
      throw new Error('Assessment cannot change the teaching index');
    }
    return;
  }
  checkedResume(request.resume);
  if (!Number.isSafeInteger(request.expectedRevision) || request.expectedRevision < 0) {
    throw new Error('An expectedRevision returned by inspect is required');
  }
}

async function saveCheckpoint(review, request) {
  const unitPath = join(review, 'units', request.unit + '.md');
  const indexPath = join(review, 'state.json');
  const original = await optionalText(unitPath);
  if (digest(original) !== request.expectedUnitDigest) {
    throw new Error('Chapter changed. Inspect it again and merge confirmed progress.');
  }
  const index = await readIndex(indexPath);
  const teaching = request.kind === 'teaching';
  if (teaching && (index?.revision ?? 0) !== request.expectedRevision) {
    throw new Error('Teaching index changed. Inspect current progress before retrying.');
  }
  const chapterText = request.unitMarkdown.trimEnd() + '\n';
  await replace(unitPath, chapterText);
  let next = index;
  if (teaching) {
    try {
      next = {
        schemaVersion: 1, revision: request.expectedRevision + 1,
        ...checkedResume(request.resume), updatedAt: new Date().toISOString()
      };
      await replace(indexPath, JSON.stringify(next, null, 2) + '\n');
    } catch (error) {
      try {
        if (original === null) await unlink(unitPath);
        else await replace(unitPath, original);
      } catch {
        throw new Error(`Index write failed and chapter rollback failed. Check ${unitPath} before continuing. ${error.message}`);
      }
      throw new Error(`Index write failed. Chapter change rolled back. ${error.message}`);
    }
  }
  return { unitDigest: digest(chapterText), teachingIndexUpdated: teaching, state: next };
}

async function main() {
  const [action, rootInput, argument, extra] = process.argv.slice(2);
  if (!['inspect', 'write'].includes(action) || !rootInput || !argument || extra) {
    throw new Error('Usage: node checkpoint.mjs inspect <course-root> <chapter-id> | write <course-root> <request.json>');
  }
  const root = await realpath(rootInput);
  await directory(root);
  const review = join(root, '.review');
  const units = join(review, 'units');
  if (action === 'inspect') {
    const unit = unitId(argument);
    await directory(review);
    await directory(units);
    const state = await readIndex(join(review, 'state.json'));
    const unitMarkdown = await optionalText(join(units, unit + '.md'));
    console.log(JSON.stringify({ state, revision: state?.revision ?? 0, unitDigest: digest(unitMarkdown), unitMarkdown }));
    return;
  }

  const request = json(await readFile(argument, 'utf8'));
  checkRequest(request);
  await directory(review, true);
  await directory(units, true);
  const lock = join(review, '.checkpoint-lock');
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('A checkpoint lock exists. If interrupted, verify no writer is active before removing the empty lock.');
  }
  try {
    console.log(JSON.stringify(await saveCheckpoint(review, request)));
  } finally {
    await rmdir(lock);
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
