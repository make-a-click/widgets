#!/usr/bin/env node
/**
 * Checks add-ons.
 *   node tools/check.mjs                 every add-on in this folder
 *   node tools/check.mjs my-addon        one add-on
 * tools/ci.mjs uses checkPullRequest() from here. Then the add-on comes from git and is only read, never run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, buildFrame, checkAddon, framePolicy } from './rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIND = fs.existsSync(path.join(ROOT, 'layouts')) ? 'layout' : 'widget';
const FOLDER = KINDS[KIND].folder;

const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []);
function fromDisk(slug) {
  const dir = path.join(ROOT, FOLDER, slug);
  return new Map(list(dir).filter((entry) => entry.name !== '.DS_Store').map((entry) => [entry.name, entry.isFile() ? new Uint8Array(fs.readFileSync(path.join(dir, entry.name))) : new Uint8Array()]));
}

/** The page of an add-on's frame with the same limits it has on the site. */
export function framePage(addon) {
  const part = KIND === 'widget' ? 'widget' : 'background';
  const policy = framePolicy(addon.meta.connect).split('; ').filter((rule) => !rule.startsWith('sandbox')).join('; ');
  return part === 'background' && !addon.code.background ? null : buildFrame(addon, part).replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`);
}

/* ---------- a pull request ---------- */

const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 });

/** The files of one add-on in a commit, without checking the commit out. */
function fromGit(commit, slug, errors = []) {
  const files = new Map();
  for (const entry of git('ls-tree', '-r', '-l', '-z', commit, '--', `${FOLDER}/${slug}/`).toString('utf8').split('\0').filter(Boolean)) {
    const [info, name] = entry.split('\t');
    const [mode, , sha, size] = info.split(/\s+/);
    const short = name.slice(`${FOLDER}/${slug}/`.length);
    if (mode !== '100644' && mode !== '100755') { errors.push(`${short} is a link. Add the file itself.`); continue; }
    if (Number(size) > 5 * 1024 * 1024) { errors.push(`${short} is too big`); continue; }
    files.set(short, new Uint8Array(git('cat-file', 'blob', sha)));
  }
  return files;
}
const newer = (next, before) => {
  const [a, b] = [next, before].map((version) => version.split('.').map(Number));
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
};

/** Returns { errors, slug, addon }. `author` is the GitHub username, `trusted` = may write to this repository. */
export function checkPullRequest({ base, head, author, trusted }) {
  const errors = [];
  const start = git('merge-base', base, head).toString().trim();
  const changed = git('diff', '--no-renames', '--name-only', '-z', start, head, '--').toString('utf8').split('\0').filter(Boolean);
  const slugs = new Set(), others = [];
  for (const file of changed) {
    const parts = file.split('/');
    if (parts[0] === FOLDER && parts.length >= 3) slugs.add(parts[1]); else others.push(file);
  }
  if (others.length && !trusted) errors.push(`Only files in ${FOLDER}/<your add-on>/ can be changed. Please take these out: ${others.slice(0, 5).join(', ')}`);
  if (slugs.size > 1) errors.push(`One pull request is for one add-on. This one changes ${slugs.size}: ${[...slugs].slice(0, 5).join(', ')}`);
  if (!slugs.size) return { errors: errors.length || trusted ? errors : [`There is no add-on in this pull request. Put yours into ${FOLDER}/<name>/`], slug: null, addon: null };
  if (slugs.size > 1) return { errors, slug: null, addon: null };

  const [slug] = slugs;
  const files = fromGit(head, slug, errors);
  const before = fromGit(base, slug);
  let old = null;
  try { old = JSON.parse(Buffer.from(before.get('metadata.json') || '').toString('utf8')); } catch { /* new */ }
  const same = (name) => String(name || '').toLowerCase() === author.toLowerCase();
  if (old && !trusted && !same(old.github)) errors.push(`${FOLDER}/${slug} belongs to @${old.github}. Please pick another folder name for your own add-on.`);
  if (!files.size) return { errors, slug, addon: null };

  const result = checkAddon(KIND, slug, files);
  errors.push(...result.errors);
  if (result.addon) {
    if (!trusted && !same(result.addon.meta.github)) errors.push(`metadata.json: "github" must be your own username, "${author}"`);
    if (old && !newer(result.addon.meta.version, String(old.version))) errors.push(`metadata.json: raise "version" above ${old.version}, so people can see that something changed`);
  }
  return { errors, slug, addon: errors.length ? null : result.addon };
}

/* ---------- run by a person ---------- */

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = process.argv[2];
  const slugs = wanted ? [path.basename(wanted)] : list(path.join(ROOT, FOLDER)).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  let failed = 0;
  for (const slug of slugs) {
    const { errors } = checkAddon(KIND, slug, fromDisk(slug));
    if (errors.length) failed++;
    console.log(errors.length ? `✗ ${slug}\n${errors.map((error) => `    ${error}`).join('\n')}` : `✓ ${slug}`);
  }
  process.exitCode = failed ? 1 : 0;
}
