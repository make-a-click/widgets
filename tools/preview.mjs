#!/usr/bin/env node
/**
 * Shows your add-on on your own computer:  node tools/preview.mjs my-addon
 * Change the files or the settings and reload the page. Needs Node.js 20 or newer, nothing to install.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS, buildFrame, checkAddon, frameHash, framePolicy, normalizeSettings } from './rules.mjs';

const TOOLS = path.dirname(fileURLToPath(import.meta.url));
const KIND = fs.existsSync(path.join(TOOLS, '../layouts')) ? 'layout' : 'widget';
const slug = path.basename(process.argv[2] || '');
const dir = path.join(TOOLS, '..', KINDS[KIND].folder, slug);
if (!slug || !fs.existsSync(dir)) { console.error(`Which one? node tools/preview.mjs <folder name in ${KINDS[KIND].folder}/>`); process.exit(1); }

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const read = () => checkAddon(KIND, slug, new Map(fs.readdirSync(dir).filter((name) => name !== '.DS_Store').map((name) => [name, new Uint8Array(fs.readFileSync(path.join(dir, name)))])));

function layoutPage(addon, settings) {
  const sample = JSON.parse(fs.readFileSync(path.join(TOOLS, 'sample.json'), 'utf8'));
  const draw = (nodes) => nodes.map((node) => {
    if (!node.tag) return escape(node.text);
    if (node.if) { const [key, wanted] = node.if.split('='); if (wanted === undefined ? !settings[key] : settings[key] !== wanted) return ''; }
    if (node.slot) return node.class ? `<div class="${node.class}">${sample.slots[node.slot] || ''}</div>` : sample.slots[node.slot] || '';
    if (node.setting && !settings[node.setting]) return '';
    const open = `<${node.tag}${node.class ? ` class="${node.class}"` : ''}>`;
    return ['br', 'hr'].includes(node.tag) ? open : `${open}${node.setting ? escape(settings[node.setting]) : draw(node.children)}</${node.tag}>`;
  }).join('');
  let style = '', attributes = '';
  for (const { key, type, unit = '' } of addon.meta.settings) {
    if (type === 'color' || type === 'range') style += `--set-${key}:${settings[key]}${unit};`;
    else if (type !== 'text') attributes += ` data-set-${key}="${type === 'toggle' ? (settings[key] ? 'on' : 'off') : settings[key]}"`;
  }
  const background = addon.code.background ? `<div class="mk-background"><iframe src="/frame${frameHash(settings)}" sandbox="allow-scripts"></iframe></div>` : '';
  return `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"><style>${sample.css}\n@scope (.mk-layout) {\n${addon.code.css}\n}</style><div class="mk-layout" style="${style}"${attributes}>${background}${draw(addon.code.tree)}</div>`;
}

const field = (setting, value) => {
  const name = `name="${setting.key}"`;
  if (setting.type === 'toggle') return `<input type="checkbox" ${name}${value ? ' checked' : ''}>`;
  if (setting.type === 'select') return `<select ${name}>${setting.options.map((option) => `<option value="${option.value}"${option.value === value ? ' selected' : ''}>${escape(option.label)}</option>`).join('')}</select>`;
  if (setting.type === 'range') return `<input type="range" ${name} min="${setting.min}" max="${setting.max}" step="${setting.step || 1}" value="${value}">`;
  return `<input type="${setting.type}" ${name} value="${escape(value)}">`;
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (html, headers = {}) => res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers }).end(html);
  const { errors, addon } = read();
  if (!addon) return send(`<meta charset="utf-8"><style>body{font:16px/1.6 system-ui;margin:40px}</style><h1>Not ready yet</h1><ul>${errors.map((error) => `<li>${escape(error)}</li>`).join('')}</ul>`);
  const given = {};
  for (const { key, type } of addon.meta.settings) if (url.searchParams.has('set')) given[key] = type === 'toggle' ? url.searchParams.has(key) : url.searchParams.get(key);
  const settings = normalizeSettings(addon.meta.settings, given);
  if (url.pathname === '/frame') return send(buildFrame(addon, KIND === 'widget' ? 'widget' : 'background'), { 'Content-Security-Policy': framePolicy(addon.meta.connect) });
  if (url.pathname === '/page') return send(layoutPage(addon, settings));
  const src = KIND === 'widget' ? `/frame${frameHash(settings)}` : `/page?${url.searchParams}`;
  send(`<!DOCTYPE html><meta charset="utf-8"><title>${escape(addon.meta.name)}</title>
<style>body{display:flex;margin:0;height:100vh;background:#16161a;color:#eee;font:15px/1.5 system-ui}form{width:280px;padding:20px;overflow:auto;background:#222228;box-sizing:border-box}label{display:block;margin:0 0 14px}input:not([type=checkbox]),select{display:block;width:100%;box-sizing:border-box}main{flex:1;${KIND === 'widget' ? 'display:grid;place-items:center' : ''}}iframe{border:0;${KIND === 'widget' ? `width:480px;max-width:100%;height:${addon.meta.height}px` : 'width:100%;height:100%'}}</style>
<form><h3>${escape(addon.meta.name)}</h3><input type="hidden" name="set" value="1">${addon.meta.settings.map((setting) => `<label>${escape(setting.label)}${field(setting, settings[setting.key])}</label>`).join('')}</form>
<main><iframe src="${escape(src)}"${KIND === 'widget' ? ' sandbox="allow-scripts allow-popups"' : ''}></iframe></main>
<script>document.querySelector('form').addEventListener('change',e=>e.currentTarget.submit());addEventListener('message',e=>{if(e.data&&e.data.type==='mac-addon-height')document.querySelector('iframe').style.height=e.data.height+'px'})</script>`);
});
server.listen(Number(process.env.PORT) || 4321, '127.0.0.1', () => console.log(`Open http://localhost:${server.address().port}`));
