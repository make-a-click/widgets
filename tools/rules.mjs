/**
 * Rules for community layouts and widgets. The same file is in three places and must stay the same:
 *   make-a-click/make-a.click  src/lib/marketplace/rules.mjs   (the site checks everything again before it uses it)
 *   make-a-click/templates     tools/rules.mjs
 *   make-a-click/widgets       tools/rules.mjs
 * Nothing here runs code from an add-on: files are only read as text or bytes.
 */

export const KINDS = {
  layout: { repo: 'templates', folder: 'layouts', files: ['metadata.json', 'layout.html', 'style.css', 'background.html', 'logo.png', 'banner.png', 'README.md'], required: ['metadata.json', 'layout.html', 'style.css', 'logo.png', 'banner.png'] },
  widget: { repo: 'widgets', folder: 'widgets', files: ['metadata.json', 'widget.html', 'style.css', 'script.js', 'logo.png', 'banner.png', 'README.md'], required: ['metadata.json', 'widget.html', 'logo.png', 'banner.png'] },
};

/** What a layout can place with <slot name="…"></slot>. The site fills them with the real profile. */
export const SLOTS = ['avatar', 'banner', 'name', 'badges', 'handle', 'bio', 'info', 'social', 'connections', 'widgets', 'widgets-profile', 'widgets-main', 'comments'];

const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const SETTING_KEY = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const HOST = /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const UNITS = ['', 'px', '%', 'rem', 's', 'ms', 'deg'];
const MAX_CODE = 100_000;
const RESERVED_SLUGS = ['demo', 'new', 'admin', 'api', 'layouts', 'widgets'];

export const isSlug = (value) => typeof value === 'string' && value.length >= 2 && value.length <= 32 && SLUG.test(value) && !RESERVED_SLUGS.includes(value);

/* ---------- settings ---------- */

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function checkSetting(setting, where, errors) {
  const bad = (text) => errors.push(`${where}: ${text}`);
  if (!isObject(setting)) return bad('must be an object');
  const extra = { text: ['maxLength', 'placeholder'], color: [], toggle: [], range: ['min', 'max', 'step', 'unit'], select: ['options'] }[setting.type];
  if (!extra) return bad('"type" must be text, color, toggle, range or select');
  for (const key of Object.keys(setting)) if (!['key', 'type', 'label', 'help', 'default', ...extra].includes(key)) bad(`unknown field "${key}"`);
  if (typeof setting.key !== 'string' || setting.key.length > 24 || !SETTING_KEY.test(setting.key)) bad('"key" must be lowercase letters, numbers and dashes, up to 24 characters');
  text(setting.label, 1, 40, `${where} "label"`, errors);
  if (setting.help !== undefined) text(setting.help, 1, 140, `${where} "help"`, errors);
  if (setting.type === 'text') {
    if (setting.maxLength !== undefined && !(Number.isInteger(setting.maxLength) && setting.maxLength >= 1 && setting.maxLength <= 500)) bad('"maxLength" must be 1 to 500');
    if (setting.placeholder !== undefined) text(setting.placeholder, 0, 80, `${where} "placeholder"`, errors);
    if (typeof setting.default !== 'string' || setting.default.length > (setting.maxLength || 120)) bad('"default" must be a text that fits "maxLength"');
  } else if (setting.type === 'color') {
    if (!COLOR.test(setting.default)) bad('"default" must be a colour such as #5b8cff');
  } else if (setting.type === 'toggle') {
    if (typeof setting.default !== 'boolean') bad('"default" must be true or false');
  } else if (setting.type === 'range') {
    const { min, max, step = 1 } = setting;
    if (![min, max, step, setting.default].every(Number.isFinite) || min >= max || step <= 0 || setting.default < min || setting.default > max) bad('"min", "max", "step" and "default" must be numbers, with the default between min and max');
    if (setting.unit !== undefined && !UNITS.includes(setting.unit)) bad(`"unit" must be one of: ${UNITS.filter(Boolean).join(', ')}`);
  } else {
    const options = setting.options;
    if (!Array.isArray(options) || options.length < 2 || options.length > 40) return bad('"options" must have 2 to 40 choices');
    const values = new Set();
    for (const option of options) {
      if (!isObject(option) || Object.keys(option).some((key) => !['value', 'label'].includes(key)) || typeof option.value !== 'string' || !/^[A-Za-z0-9_/+-]{1,40}$/.test(option.value)) { bad('every option needs a "value" (letters, numbers, - _ / +) and a "label"'); continue; }
      text(option.label, 1, 40, `${where} option "label"`, errors);
      if (values.has(option.value)) bad(`the option "${option.value}" is there twice`);
      values.add(option.value);
    }
    if (!values.has(setting.default)) bad('"default" must be the value of one of the options');
  }
}

/** The saved settings of a person, brought to what the add-on offers now. Anything wrong becomes the default. */
export function normalizeSettings(definitions, input) {
  const given = isObject(input) ? input : {};
  const result = {};
  for (const setting of definitions || []) {
    const value = Object.hasOwn(given, setting.key) ? given[setting.key] : undefined;
    let next = setting.default;
    if (setting.type === 'text' && typeof value === 'string') next = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, setting.maxLength || 120);
    if (setting.type === 'color' && typeof value === 'string' && COLOR.test(value)) next = value.toLowerCase();
    if (setting.type === 'toggle' && typeof value === 'boolean') next = value;
    if (setting.type === 'range' && value !== null && value !== '' && Number.isFinite(Number(value))) next = Math.min(setting.max, Math.max(setting.min, Number(value)));
    if (setting.type === 'select' && setting.options.some((option) => option.value === value)) next = value;
    result[setting.key] = next;
  }
  return result;
}

/* ---------- metadata ---------- */

function text(value, min, max, name, errors) {
  if (typeof value !== 'string') return void errors.push(`${name} is missing or is not a text`);
  if (value !== value.trim()) errors.push(`${name} starts or ends with a space`);
  if (value.length < min || value.length > max) errors.push(`${name} must have ${min} to ${max} characters (it has ${value.length})`);
  // Control characters, and the invisible ones that make a text read differently than it looks.
  if (/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(value)) errors.push(`${name} has invisible characters`);
}

function checkMetadata(kind, meta, errors) {
  if (!isObject(meta)) return void errors.push('metadata.json must be an object { … }');
  const known = ['name', 'shortDescription', 'longDescription', 'developer', 'github', 'version', 'tags', 'settings', ...(kind === 'widget' ? ['height', 'connect'] : [])];
  for (const key of Object.keys(meta)) if (!known.includes(key)) errors.push(`metadata.json: unknown field "${key}"`);
  const at = (key) => `metadata.json: "${key}"`;
  text(meta.name, 2, 32, at('name'), errors);
  text(meta.shortDescription, 10, 90, at('shortDescription'), errors);
  text(meta.longDescription, 30, 2000, at('longDescription'), errors);
  text(meta.developer, 1, 40, at('developer'), errors);
  for (const key of ['name', 'shortDescription', 'developer']) if (typeof meta[key] === 'string' && meta[key].includes('\n')) errors.push(`${at(key)} must be one line`);
  if (typeof meta.github !== 'string' || !GITHUB_LOGIN.test(meta.github)) errors.push(`${at('github')} must be a GitHub username, without @ and without a link`);
  if (typeof meta.version !== 'string' || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(meta.version)) errors.push(`${at('version')} must look like 1.0.0`);
  if (meta.tags !== undefined && !(Array.isArray(meta.tags) && meta.tags.length <= 5 && new Set(meta.tags).size === meta.tags.length && meta.tags.every((tag) => typeof tag === 'string' && /^[a-z0-9-]{2,20}$/.test(tag)))) errors.push(`${at('tags')} must be up to 5 different words in lowercase`);
  if (kind === 'widget') {
    if (!Number.isInteger(meta.height) || meta.height < 60 || meta.height > 800) errors.push(`${at('height')} must be a whole number from 60 to 800 (pixels before the widget reports its own height)`);
    if (meta.connect !== undefined && !(Array.isArray(meta.connect) && meta.connect.length <= 5 && meta.connect.every((host) => typeof host === 'string' && HOST.test(host) && !/(^|\.)(make-a\.click|test-the\.click|the-click\.host|mk-a\.click|jepe\.group|localhost)$/.test(host)))) errors.push(`${at('connect')} must be up to 5 hosts such as "api.example.com", without https:// and paths`);
  }
  if (meta.settings !== undefined) {
    if (!Array.isArray(meta.settings) || meta.settings.length > 30) return void errors.push(`${at('settings')} must be a list with up to 30 settings`);
    const keys = new Set();
    meta.settings.forEach((setting, index) => {
      checkSetting(setting, `metadata.json: settings[${index}]`, errors);
      if (isObject(setting) && keys.has(setting.key)) errors.push(`metadata.json: the setting "${setting.key}" is there twice`);
      keys.add(setting?.key);
    });
  }
}

/* ---------- pictures ---------- */

function checkPng(name, bytes, rule, errors) {
  if (bytes.length > rule.bytes) errors.push(`${name} is too big: ${Math.ceil(bytes.length / 1024)} KB, at most ${rule.bytes / 1024} KB`);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 45 || signature.some((byte, index) => bytes[index] !== byte) || String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR') return void errors.push(`${name} is not a PNG picture`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!rule.fits(width, height)) errors.push(`${name} is ${width}×${height}. ${rule.size}`);
}

const PICTURES = {
  'logo.png': { bytes: 256 * 1024, fits: (w, h) => w === h && w >= 128 && w <= 1024, size: 'It must be a square of 128 to 1024 pixels.' },
  'banner.png': { bytes: 1024 * 1024, fits: (w, h) => w >= 1000 && w <= 2400 && w / h >= 1.9 && w / h <= 3.1, size: 'It must be 1000 to 2400 pixels wide, with sides 2:1 to 3:1 (best 1500×600).' },
};

/* ---------- code ---------- */

function readable(name, code, errors) {
  if (code.length > MAX_CODE) errors.push(`${name} is too long (at most ${MAX_CODE / 1000} KB)`);
  code.split('\n').forEach((line, index) => {
    // Pictures and fonts written into the code are the only long lines a person does not have to read.
    if (line.replace(/data:(image|font)\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g, '').length > 1000) errors.push(`${name}:${index + 1} is longer than 1000 characters. Minified code cannot be reviewed.`);
  });
  if (/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(code)) errors.push(`${name} has invisible characters that hide what the code does`);
}

function find(name, code, patterns, errors) {
  for (const [pattern, why] of patterns) {
    const match = pattern.exec(code);
    if (match) errors.push(`${name}:${code.slice(0, match.index).split('\n').length} ${why}`);
  }
}

/** Every url() in a style must be a picture written into it. */
function checkUrls(name, css, errors) {
  for (const match of css.matchAll(/url\s*\(\s*(["']?)([^)]{0,60})/gi)) {
    if (!/^data:(image\/(png|jpeg|webp|gif|svg\+xml|avif)|font\/woff2)[;,]/i.test(match[2].trim()) && !match[2].startsWith('#')) errors.push(`${name}:${css.slice(0, match.index).split('\n').length} url() may only hold a picture written into the code (data:image/…)`);
  }
}

function checkLayoutCss(css, errors) {
  const name = 'style.css';
  readable(name, css, errors);
  find(name, css, [
    [/\\/, 'has a backslash. Write the character itself instead (content: "→").'],
    [/</, 'has "<", which is not allowed in a style'],
    [/@(import|charset|namespace|font-face|property|scope|layer|view-transition|page|document)\b/i, 'uses an @-rule that is not allowed in layouts'],
    [/\b(image-set|src|expression|element|paint)\s*\(/i, 'uses a function that is not allowed in layouts'],
    [/\b(behavior|-moz-binding)\s*:/i, 'uses a property that is not allowed'],
  ], errors);
  checkUrls(name, css, errors);
  for (const match of css.matchAll(/@(?:-webkit-)?keyframes\s+([^\s{]+)/gi)) if (!match[1].startsWith('l-')) errors.push(`${name}: the animation "${match[1].slice(0, 40)}" must have a name that starts with "l-"`);
  // The site puts the style between { and }, so it must not close more than it opens.
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end < 0) return void errors.push(`${name} has a comment that never ends`);
      i = end + 1;
    } else if (c === '"' || c === "'") {
      let end = i + 1;
      while (end < css.length && css[end] !== c && css[end] !== '\n') end++;
      if (css[end] !== c) return void errors.push(`${name}:${css.slice(0, i).split('\n').length} has a quote that never ends`);
      i = end;
    } else if (/^url\(\s*[^"'\s]/i.test(css.slice(i, i + 12))) {
      const end = css.indexOf(')', i);
      if (end < 0) return void errors.push(`${name} has a url( that never ends`);
      i = end;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth < 0) return void errors.push(`${name}:${css.slice(0, i).split('\n').length} closes a } that was never opened`);
  }
  if (depth) errors.push(`${name} has { that is never closed`);
}

const SANDBOX_CODE = [
  [/<script[^>]*\ssrc\s*=/i, 'loads a script from elsewhere. Put the code into the file.'],
  [/<(link|iframe|frame|object|embed|base|applet|portal)\b/i, 'uses a tag that is not allowed (link, iframe, object, embed, base)'],
  [/<meta[^>]*http-equiv/i, 'uses <meta http-equiv>, which is not allowed'],
  [/type\s*=\s*["']?password/i, 'asks for a password. Add-ons must never do that.'],
  [/\b(eval|Function|importScripts)\s*\(/, 'runs code from a text (eval, Function), which cannot be reviewed'],
  [/\b(import|setTimeout|setInterval)\s*\(\s*["'`]/, 'runs or loads code from a text, which cannot be reviewed'],
  [/@import\b/i, 'loads a style from elsewhere (@import)'],
  [/\bdocument\s*\.\s*cookie|\b(localStorage|sessionStorage|indexedDB)\b/, 'uses cookies or browser storage. The sandbox has none.'],
  [/\b(RTCPeerConnection|SharedWorker|ServiceWorker|serviceWorker|WebAssembly)\b/, 'uses a browser feature that is not allowed'],
  [/\\x[0-9a-f]{2}\\x[0-9a-f]{2}|\\u00[0-7][0-9a-f]\\u00[0-7][0-9a-f]/i, 'hides text with \\x or \\u codes. Write it normally.'],
];

function checkSandboxCode(name, code, errors) {
  readable(name, code, errors);
  find(name, code, SANDBOX_CODE, errors);
  if (!name.endsWith('.js')) checkUrls(name, code, errors);
  if (name === 'style.css') find(name, code, [[/<\//, 'has "</", which is not allowed in a style']], errors);
  if (name === 'script.js') find(name, code, [[/<\/script|<!--/i, 'has "</script" or "<!--", which would end the script early']], errors);
}

/* ---------- layout.html ---------- */

const TAGS = new Set(['div', 'section', 'header', 'main', 'aside', 'footer', 'article', 'nav', 'span', 'p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'small', 'b', 'i', 'figure', 'figcaption', 'slot']);
const VOID_TAGS = new Set(['br', 'hr']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', middot: '·', copy: '©', hellip: '…', mdash: '—', ndash: '–', larr: '←', rarr: '→', bull: '•' };

/**
 * layout.html as a tree of { tag, class, text, if, slot, children }. The site draws the tree itself, so nothing in the
 * file ever becomes HTML of the page: no scripts, no links, no attributes other than the ones here.
 */
export function parseLayout(html, settings, errors) {
  const name = 'layout.html';
  const types = new Map((settings || []).filter(isObject).map((setting) => [setting.key, setting]));
  const line = (index) => `${name}:${html.slice(0, index).split('\n').length}`;
  const root = { children: [] };
  const stack = [root];
  const slots = new Set();
  let count = 0, index = 0;
  const source = html.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));
  const token = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:="[^"<>]*")?)*)\s*(\/?)>|([^<]+)/y;
  while (index < source.length) {
    token.lastIndex = index;
    const match = token.exec(source);
    if (!match) { errors.push(`${line(index)} cannot be read here: ${JSON.stringify(source.slice(index, index + 40))}. Use plain tags and attributes in "quotes".`); return null; }
    const [whole, closing, rawTag, rawAttributes, , plain] = match;
    const parent = stack[stack.length - 1];
    if (plain !== undefined) {
      const value = plain.replace(/\s+/g, ' ').replace(/&([a-z]+);/g, (entity, key) => ENTITIES[key] ?? entity);
      if (value.trim()) parent.children.push({ text: value });
    } else {
      const tag = rawTag.toLowerCase();
      if (!TAGS.has(tag) && !VOID_TAGS.has(tag)) errors.push(`${line(index)} <${tag}> is not allowed. Allowed: ${[...TAGS, ...VOID_TAGS].join(', ')}`);
      else if (closing) {
        if (parent.tag !== tag) { errors.push(`${line(index)} </${tag}> closes ${parent.tag ? `<${parent.tag}>` : 'nothing'}`); return null; }
        stack.pop();
      } else {
        const node = { tag, children: [] };
        for (const [, key, value = ''] of (rawAttributes || '').matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)) {
          if (key === 'class') {
            const names = value.split(/\s+/).filter(Boolean);
            for (const item of names) if (!/^l-[a-z0-9_-]{1,40}$/.test(item)) errors.push(`${line(index)} the class "${item.slice(0, 40)}" must start with "l-" (small letters, numbers, dashes)`);
            node.class = names.join(' ');
          } else if (key === 'aria-hidden' && value === 'true') node.hidden = true;
          else if (key === 'aria-label' && value && value.length <= 80) node.label = value;
          else if (tag === 'slot' && key === 'name') node.slot = value;
          else if (key === 'data-text') {
            if (types.get(value)?.type !== 'text') errors.push(`${line(index)} data-text="${value}" must name a setting of the type "text"`);
            node.setting = value;
          } else if (key === 'data-if') {
            const [settingKey, wanted] = value.split('=');
            const setting = types.get(settingKey);
            if (!setting) errors.push(`${line(index)} data-if="${value}": there is no setting "${settingKey}"`);
            else if (setting.type === 'select' ? !setting.options?.some?.((option) => option?.value === wanted) : wanted !== undefined || !['toggle', 'text'].includes(setting.type)) errors.push(`${line(index)} data-if="${value}": use the key of a toggle or text, or "key=value" of a select`);
            node.if = value;
          } else errors.push(`${line(index)} the attribute ${key}="${value.slice(0, 40)}" is not allowed on <${tag}>`);
        }
        if (tag === 'slot') {
          if (!SLOTS.includes(node.slot)) errors.push(`${line(index)} <slot name="${node.slot || ''}">: the name must be one of ${SLOTS.join(', ')}`);
          else if (slots.has(node.slot)) errors.push(`${line(index)} the slot "${node.slot}" is there twice`);
          if (node.if) errors.push(`${line(index)} data-if cannot be on a slot. Put the slot into a <div data-if="…">.`);
          slots.add(node.slot);
        }
        if (++count > 400) { errors.push(`${name} has more than 400 elements`); return null; }
        parent.children.push(node);
        if (!VOID_TAGS.has(tag)) stack.push(node);
        if (stack.length > 24) { errors.push(`${line(index)} elements are nested too deep`); return null; }
      }
    }
    index += whole.length;
  }
  if (stack.length > 1) errors.push(`${name} <${stack[stack.length - 1].tag}> is never closed`);
  const inSlot = (nodes) => nodes.some((node) => (node.slot && node.children.length) || (node.children && inSlot(node.children)));
  if (inSlot(root.children)) errors.push(`${name} a <slot> must be empty`);
  if (!slots.has('name')) errors.push(`${name} needs <slot name="name"></slot>`);
  if (slots.has('widgets') && (slots.has('widgets-main') || slots.has('widgets-profile'))) errors.push(`${name} use either the slot "widgets", or both "widgets-main" and "widgets-profile"`);
  if (!slots.has('widgets') && !(slots.has('widgets-main') && slots.has('widgets-profile'))) errors.push(`${name} needs the slot "widgets", or both "widgets-main" and "widgets-profile". Otherwise people would lose their widgets.`);
  if (!slots.has('social')) errors.push(`${name} needs <slot name="social"></slot> (followers, Follow and Message). People can hide it in their own settings.`);
  return root.children;
}

/* ---------- one add-on ---------- */

/**
 * Checks one folder. `files` is a Map from the file name to its bytes.
 * Returns { errors, addon }; the add-on is null when there is an error.
 */
export function checkAddon(kind, slug, files) {
  const rule = KINDS[kind];
  const errors = [];
  if (!isSlug(slug)) errors.push(`The folder name "${String(slug).slice(0, 60)}" must be 2 to 32 small letters, numbers and single dashes, and start with a letter`);
  for (const name of files.keys()) if (!rule.files.includes(name)) errors.push(`${name.slice(0, 80)} is not expected here. Allowed files: ${rule.files.join(', ')}`);
  for (const name of rule.required) if (!files.has(name)) errors.push(`${name} is missing`);
  const decoded = new Map();
  for (const [name, bytes] of files) {
    if (name.endsWith('.png') || !rule.files.includes(name)) continue;
    if (bytes.length > MAX_CODE * 2) { errors.push(`${name} is too big`); continue; }
    try { decoded.set(name, new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n')); } catch { errors.push(`${name} is not a UTF-8 text`); }
  }
  let meta = null;
  if (decoded.has('metadata.json')) {
    try { meta = JSON.parse(decoded.get('metadata.json')); } catch (error) { errors.push(`metadata.json is not valid JSON: ${String(error.message).slice(0, 160)}`); }
    if (!errors.some((error) => error.startsWith('metadata.json is not valid'))) checkMetadata(kind, meta, errors);
  }
  for (const [name, picture] of Object.entries(PICTURES)) if (files.has(name)) checkPng(name, files.get(name), picture, errors);
  const settings = Array.isArray(meta?.settings) ? meta.settings : [];
  const code = {};
  if (kind === 'layout') {
    if (decoded.has('style.css')) checkLayoutCss(code.css = decoded.get('style.css'), errors);
    if (decoded.has('background.html')) checkSandboxCode('background.html', code.background = decoded.get('background.html'), errors);
    if (decoded.has('layout.html')) {
      readable('layout.html', decoded.get('layout.html'), errors);
      code.tree = parseLayout(decoded.get('layout.html'), settings, errors);
    }
  } else {
    if (decoded.has('widget.html')) checkSandboxCode('widget.html', code.html = decoded.get('widget.html'), errors);
    if (decoded.has('style.css')) checkSandboxCode('style.css', code.css = decoded.get('style.css'), errors);
    if (decoded.has('script.js')) checkSandboxCode('script.js', code.js = decoded.get('script.js'), errors);
  }
  if (errors.length) return { errors: errors.slice(0, 40), addon: null };
  return { errors, addon: { kind, slug, meta: { ...meta, tags: meta.tags || [], settings, connect: meta.connect || [] }, code } };
}

/* ---------- the sandbox ---------- */

/** What a widget or a layout background may do. Served with it as a header, on top of the sandboxed frame. */
export function framePolicy(connect = []) {
  const hosts = connect.map((host) => `https://${host}`).join(' ');
  return [
    'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox', "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'",
    `img-src data: blob: ${hosts}`.trim(), `media-src data: blob: ${hosts}`.trim(), 'font-src data:', `connect-src ${hosts || "'none'"}`, "form-action 'none'", "base-uri 'none'",
  ].join('; ');
}

/** Runs before the add-on's own code: window.mac.settings, and the height for the page around it. */
function frameScript(definitions, defaults, reportHeight) {
  const json = (value) => JSON.stringify(value).replace(/</g, '\\u003c');
  return `(function(){
var defs=${json(definitions.map(({ key, type, unit }) => ({ key, type, unit: unit || '' })))},settings=${json(defaults)};
try{var given=JSON.parse(decodeURIComponent(location.hash.slice(1)));defs.forEach(function(d){if(typeof given[d.key]===typeof settings[d.key])settings[d.key]=given[d.key]})}catch(e){}
window.mac=Object.freeze({settings:Object.freeze(settings)});
var root=document.documentElement;
defs.forEach(function(d){var v=settings[d.key];if(d.type==='color'||d.type==='range')root.style.setProperty('--set-'+d.key,v+d.unit);else if(d.type!=='text')root.setAttribute('data-set-'+d.key,d.type==='toggle'?(v?'on':'off'):v)});
${reportHeight ? `var last=0;function report(){var h=Math.ceil(document.body.getBoundingClientRect().height);if(h&&h!==last){last=h;parent.postMessage({type:'mac-addon-height',height:h},'*')}}
addEventListener('DOMContentLoaded',function(){new ResizeObserver(report).observe(document.body);report()});addEventListener('load',report);` : ''}
})();`;
}

/** The page that runs inside the frame. `part` is 'widget' or 'background' (of a layout). */
export function buildFrame(addon, part = 'widget') {
  const { meta, code } = addon;
  const widget = part === 'widget';
  const body = widget ? code.html : code.background || '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">
<style>*{box-sizing:border-box}html,body{margin:0;background:transparent;color:#fff;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}${widget ? 'body{overflow:hidden}' : 'html,body{height:100%;overflow:hidden}'}</style>
<script>${frameScript(meta.settings, normalizeSettings(meta.settings, {}), widget)}</script>
${widget && code.css ? `<style>${code.css}</style>` : ''}</head><body>
${body}
${widget && code.js ? `<script>${code.js}</script>` : ''}</body></html>`;
}

/** The address part that carries a person's settings into the frame. */
export const frameHash = (settings) => `#${encodeURIComponent(JSON.stringify(settings))}`;
