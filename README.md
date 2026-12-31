# make-a.click widgets

Community widgets for [make-a.click](https://make-a.click) pages. See them in the [marketplace](https://make-a.click/marketplace/widgets).

Looking for whole layouts? They are in [make-a-click/templates](https://github.com/make-a-click/templates).

## Send yours

1. Fork this repository and copy `starter/` to `widgets/your-name/`. The folder name is its address, so choose well: small letters, numbers and dashes.
2. Change the files. See it on your computer with `node tools/preview.mjs your-name` (Node.js 20 or newer, nothing to install).
3. Run `node tools/check.mjs your-name`. It says what is wrong and where.
4. Open a pull request with that one folder.

## What happens then

1. **An automatic check** reads the metadata, the pictures and the code, and opens it in a browser. It writes the result into your pull request. Fix what it says and push again.
2. **The test site.** When every check passes, your widget appears on [test-the.click](https://test-the.click/marketplace/widgets) in a few minutes, marked as Testing. It is not on make-a.click yet.
3. **A person from make-a.click tries it** and reads the code.
4. **After the merge** it appears on [make-a.click](https://make-a.click/marketplace/widgets) in a few minutes.

To update it, change your folder, raise `version` and open another pull request. Only the person in `"github"` can change it.

## The folder

```
widgets/your-name/
  metadata.json
  widget.html
  style.css         optional
  script.js         optional
  logo.png          square, 128 to 1024 pixels, up to 256 KB
  banner.png        1000 to 2400 pixels wide, 2:1 to 3:1 (best 1500×600), up to 1 MB
  README.md         optional
```

## metadata.json

| Field | |
| --- | --- |
| `name` | 2 to 32 characters |
| `shortDescription` | 10 to 90 characters, shown on the card |
| `longDescription` | 30 to 2000 characters, shown on its page. `\n` starts a new line |
| `developer` | your name, as people see it |
| `github` | your GitHub username. Your name in the marketplace links to it |
| `version` | like `1.0.0` |
| `tags` | up to 5 words, optional |
| `height` | 60 to 800, the height in pixels before your widget reports its own |
| `connect` | up to 5 hosts your widget loads data or pictures from, optional |
| `settings` | see below, optional |

## Settings

People change these in the marketplace. You read them in your code. Up to 30 settings.

| `type` | Extra fields | `default` |
| --- | --- | --- |
| `text` | `maxLength` (up to 500), `placeholder` | a text |
| `color` | | `"#5b8cff"` |
| `toggle` | | `true` or `false` |
| `range` | `min`, `max`, `step`, `unit` (`px`, `%`, `rem`, `s`, `ms`, `deg`) | a number |
| `select` | `options`: a list of `{ "value": "left", "label": "Left" }` | the `value` of one option |

Every setting needs `key` (small letters, numbers, dashes), `type`, `label` and `default`. `help` is optional: a short note under the field.

```json
"settings": [
  { "key": "accent", "type": "color", "label": "Accent colour", "default": "#5b8cff" },
  { "key": "title", "type": "text", "label": "Title", "maxLength": 40, "default": "Hello" }
]
```

In your code:

- `window.mac.settings` has all of them: `window.mac.settings.title`
- in `style.css`, a `color` or `range` is a variable: `background: var(--set-accent)`
- a `toggle` or `select` is an attribute: `:root[data-set-align="left"] { … }`, and `on` or `off` for a toggle

## How a widget runs

`widget.html` is the inside of the page, without `<html>` or `<head>`. `style.css` and `script.js` are added to it.

It runs in an isolated frame. It cannot see the page around it, the visitor's account, cookies or storage. The frame gets the height of your content by itself. The background is transparent and links open in a new tab.

To load data, write the hosts into `connect`:

```json
"connect": ["api.example.com"]
```

People see that list before they add the widget. Nothing else can be loaded: put scripts, styles and fonts into your files.

## Not allowed

- Minified or hidden code. A person has to be able to read it (lines up to 1000 characters).
- `eval`, `new Function` and scripts from other places.
- Asking for passwords, tracking visitors, ads, or pretending to be another service.

## Good to know

- Try it 300 pixels wide, which is a phone.
- Show text from settings with `textContent`, not `innerHTML`.
- Send only what you made yourself or may share. Everything here is under the [MIT license](LICENSE).
