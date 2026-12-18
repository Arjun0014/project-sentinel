"""Desktop preview (development only): what the status bar and the panel draw on Claude Desktop, as HTML.

Claude cannot drive the Claude Desktop window, so this renders the same element trees outside the
app: it copies the plugin into a scratch mod folder with preview.test.ts as its only test (and the
tests' fixtures from the repository's tests/), runs it
with `claude plugin test` (the engine mounts the status bar and the panel's pages on the `desktop`
surface in several states and prints each drawn element tree), and renders those trees as HTML
with the CSS Desktop's own renderer gives them (read from the app's bundle, 2.26454): a Box is a
flex box whose widths, column gaps and horizontal spacing are `ch`, whose heights are `lh` and whose
row gaps and vertical spacing are half a line each; a Text wraps unless it truncates; a Button is
the app's button; a Select its field button; an Input a field with its text or placeholder; an Svg an
image of its given size.

    python tools/desktop-preview/preview.py [--out DIR] [--state NAME]

It writes DIR/preview.html (default: tools/desktop-preview/out, git-ignored). Open it in a
browser, or capture it with headless Chrome:

    chrome --headless=new --hide-scrollbars --window-size=1060,2300 --screenshot=shot.png <file>

The layout rules are the app's; its font, its design tokens (control height, radii, paddings) and
its colors are close guesses. Check the real app before calling a Desktop change done.
"""
import argparse
import html
import json
import os
import shutil
import subprocess
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
# The plugin folder the marketplace names; the tests and their fixtures live in the repository's tests/.
PLUGIN = os.path.normpath(os.path.join(REPO, json.load(open(os.path.join(REPO, '.claude-plugin', 'marketplace.json'), encoding='utf-8'))['plugins'][0]['source']))

# Desktop's row unit: rowGap, marginY and paddingY count half lines (`--engine-row-unit`, .5lh).
ROW = '.5lh'

# The app's own tokens, as its stylesheet works them out (Claude Desktop 19.9903.1, read with headless Chrome).
SIZES = {'caption': ('12px', '17px'), 'footnote': ('13px', '17px'), 'body': ('14px', '20px'), 'heading': ('15px', '20px'), 'title': ('22px', '28px')}
WEIGHTS = {'regular': 400, 'medium': 500, 'semibold': 580, 'bold': 600}
GAP = {'xs': '8px', 'sm': '12px', 'md': '16px', 'lg': '28px', 'xl': '40px'}
PAD = {'xs': '6px', 'sm': '8px', 'md': '12px', 'lg': '16px', 'xl': '24px'}

NIGHT = {
    'text': 'rgba(255,255,255,.93)', 'dim': 'rgba(255,255,255,.57)', 'accent': '#6aabf1', 'danger': '#f49090', 'success': '#53c556', 'warning': '#e49c06', 'pro': '#a89af0',
    'merged': '#b796ff', 'brand': '#ba5b3c', 'placeholder': 'rgba(255,255,255,.455)', 'surface0': '#0b0b0b', 'surface1': '#191919', 'surface2': '#1f1f1f', 'border': 'rgba(255,255,255,.04)', 'strong': 'rgba(255,255,255,.2)',
    'primary': '#efefef', 'onprimary': '#191919', 'secondary': 'rgba(255,255,255,.15)', 'field': 'rgba(255,255,255,.05)', 'ghost': 'rgba(255,255,255,.075)', 'accentbg': 'rgba(37,125,224,.12)',
}
DAY = {
    'text': 'rgba(0,0,0,.9)', 'dim': 'rgba(0,0,0,.6)', 'accent': '#1757ac', 'danger': '#a42528', 'success': '#006c10', 'warning': '#895902', 'pro': '#5437b8',
    'merged': '#8e6bd9', 'brand': '#ba5b3c', 'placeholder': 'rgba(0,0,0,.537)', 'surface0': '#f9f9f9', 'surface1': '#fff', 'surface2': '#fff', 'border': 'rgba(0,0,0,.08)', 'strong': 'rgba(11,11,11,.2)',
    'primary': '#191919', 'onprimary': '#fff', 'secondary': 'rgba(0,0,0,.05)', 'field': 'rgba(11,11,11,.05)', 'ghost': 'rgba(0,0,0,.05)', 'accentbg': 'rgba(37,125,224,.12)',
}
# Theme keys, as the app names its own tokens for them.
KEYS = {
    'text': 'text', 'inverseText': 'onprimary', 'inactive': 'dim', 'subtle': 'dim', 'background': 'accentbg', 'promptBorder': 'strong', 'error': 'danger', 'success': 'success', 'warning': 'warning', 'claude': 'brand',
    'permission': 'accent', 'suggestion': 'accent', 'remember': 'accent', 'ide': 'accent', 'autoAccept': 'pro', 'merged': 'merged', 'planMode': 'success', 'userMessageBackground': 'surface1', 'composerSidebarBackground': 'surface2',
}
T = dict(NIGHT)


def color(v):
    """A theme key as the app's token; a raw color as it is."""
    return T[KEYS[v]] if v in KEYS else v


def trees_of(out_dir, theme=None):
    mod = os.path.join(out_dir, 'mod')
    if os.path.isdir(mod):
        shutil.rmtree(mod)
    shutil.copytree(PLUGIN, mod)
    shutil.copytree(os.path.join(REPO, 'tests', 'fixtures'), os.path.join(mod, 'tests', 'fixtures'))
    test = open(os.path.join(HERE, 'preview.test.ts'), encoding='utf-8').read()
    if theme:
        test = test.replace("const THEME: string = ''", f"const THEME: string = '{theme}'")
    open(os.path.join(mod, 'tests', 'preview.test.ts'), 'w', encoding='utf-8').write(test)
    run = subprocess.run(['claude', 'plugin', 'test', mod], capture_output=True, text=True, encoding='utf-8', errors='replace', shell=os.name == 'nt')
    trees = []
    for line in (run.stdout + '\n' + run.stderr).splitlines():
        if line.startswith('PREVIEW\t'):
            _, name, surface, columns, tree = line.split('\t', 4)
            trees.append({'name': name, 'surface': surface, 'columns': int(columns), 'tree': json.loads(tree)})
    # A scene that failed draws nothing from there on: said, or a page is looked for in vain.
    for line in (run.stdout + run.stderr).splitlines():
        if line.startswith('(fail)') or line.startswith('  HooksError') or 'did not load' in line:
            print(line[:300])
    if not trees:
        sys.exit('No trees were drawn:\n' + run.stdout[-3000:] + run.stderr[-3000:])
    return trees


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def unit(v, u):
    """A number in a unit, or a percentage string as given (the app accepts both)."""
    if num(v):
        return f'{v}{u}'
    if isinstance(v, str) and v.endswith('%'):
        return v
    return None


def space(v, is_down, steps):
    """A spacing: a step's own size, or a count of columns (across) or half lines (down)."""
    if isinstance(v, str) and v in steps:
        return steps[v]
    if num(v):
        return f'calc({v} * {ROW})' if is_down else f'{v}ch'
    return None


def spacing(p, k):
    steps = GAP if k == 'margin' else PAD
    out = []
    if k in p and space(p[k], True, steps) is not None:
        out.append(f'{k}:{space(p[k], True, steps)} {space(p[k], False, steps)}')
    for side, axis, down in (('Top', 'Y', True), ('Bottom', 'Y', True), ('Left', 'X', False), ('Right', 'X', False)):
        v = space(p.get(k + side, p.get(k + axis)), down, steps)
        if v is not None:
            out.append(f'{k}-{side.lower()}:{v}')
    return out


def offsets(p):
    return [f'{side}:{p[side]}{u}' for side, u in (('top', 'lh'), ('bottom', 'lh'), ('left', 'ch'), ('right', 'ch')) if num(p.get(side))]


def border(p):
    if not p.get('borderStyle'):
        return []
    return [f"border:1px solid {color(p['borderColor']) if 'borderColor' in p else T['border']}", f"border-radius:{'12px' if p['borderStyle'] == 'round' else '8px'}"]


def box_style(p, holds_absolute=False):
    s = ['display:flex', 'box-sizing:border-box', f"flex-direction:{p.get('flexDirection', 'row')}"]
    if p.get('position') == 'absolute':
        s += ['position:absolute'] + offsets(p)
    elif holds_absolute:
        s.append('position:relative')
    for k, css in (('flexGrow', 'flex-grow'), ('flexShrink', 'flex-shrink')):
        if num(p.get(k)):
            s.append(f'{css}:{p[k]}')
    for k, css in (('flexWrap', 'flex-wrap'), ('alignItems', 'align-items'), ('alignSelf', 'align-self'), ('justifyContent', 'justify-content')):
        if k in p:
            s.append(f'{css}:{p[k]}')
    if space(p.get('gap'), True, GAP) is not None:
        s.append(f"gap:{space(p['gap'], True, GAP)} {space(p['gap'], False, GAP)}")
    for k, css, down in (('columnGap', 'column-gap', False), ('rowGap', 'row-gap', True)):
        v = space(p.get(k), down, GAP)
        if v is not None:
            s.append(f'{css}:{v}')
    for k, css, u in (('width', 'width', 'ch'), ('height', 'height', 'lh'), ('minWidth', 'min-width', 'ch'), ('minHeight', 'min-height', 'lh')):
        v = unit(p.get(k), u)
        if v is not None:
            s.append(f'{css}:{v}')
    s += spacing(p, 'margin')
    if p.get('borderStyle'):
        s.append(f"padding:{PAD['md']} {PAD['lg']}")
    s += spacing(p, 'padding') + border(p)
    if 'backgroundColor' in p:
        s.append(f"background-color:{color(p['backgroundColor'])}")
    if p.get('overflow') in ('hidden', 'visible'):
        s.append(f"overflow:{p['overflow']}")
    if p.get('display') == 'none':
        s.append('display:none')
    return ';'.join(s)


def text_style(p):
    s = []
    if p.get('dimColor'):
        s.append(f"color:{T['dim'] if 'color' not in p else 'color-mix(in srgb,' + color(p['color']) + ' 60%,transparent)'}")
    elif p.get('color'):
        s.append(f"color:{color(p['color'])}")
    if p.get('size') in SIZES:
        s.append('font-size:%s;line-height:%s' % SIZES[p['size']])
    weight = p.get('weight') or ('semibold' if p.get('bold') else None)
    if weight in WEIGHTS:
        s.append(f'font-weight:{WEIGHTS[weight]}')
    if p.get('tabular'):
        s.append('font-variant-numeric:tabular-nums')
    if p.get('italic'):
        s.append('font-style:italic')
    if p.get('wrap') in (None, 'wrap'):
        s.append('white-space:pre-wrap;overflow-wrap:anywhere')
        if num(p.get('maxLines')):
            s.append(f"display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:{p['maxLines']};overflow:hidden")
    else:
        s.append('display:inline-block;max-width:100%;white-space:pre;overflow:hidden;text-overflow:ellipsis;min-width:0')
    return ';'.join(s)


def button(p, kids=()):
    # A Box or an Svg inside makes it a card: its children stack as a block, with no chrome of the app's when plain.
    label = ''.join(render(c) for c in kids) if kids else html.escape(str(p.get('label', '')))
    name = html.escape(str(p.get('label', '')), quote=True)
    if any(isinstance(c, dict) and c.get('type') in ('Box', 'Svg', 'Image') for c in kids):
        return f'<button class="card{" plain" if p.get("plain") else ""}" aria-label="{name}"><span class="held">{label}</span></button>'
    if p.get('plain'):
        dim = f"color:{T['dim']}" if p.get('dimColor') else ''
        return f'<button class="plain" style="{dim}">{label}</button>'
    look = 'primary' if p.get('variant') == 'primary' else 'secondary'
    return f'<button class="{look}">{label}</button>'


def select(p):
    options = p.get('options') or []
    value = p.get('value')
    shown = next((o.get('label') or o.get('value') for o in options if o.get('value') == value), options[0].get('label') if options else '')
    caret = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>'
    return f'<span class="field"><button class="select"><span>{html.escape(str(shown))}</span>{caret}</button></span>'


def text_input(p):
    """An `Input` as the app builds it: a form of its label, the field (a browser's default width on one line; all the room
    there is from two) and, where a word for submitting is given, its button."""
    label = f'<span style="color:{T["dim"]};white-space:nowrap">{html.escape(str(p["label"]))}</span>' if p.get('label') else ''
    value, place = html.escape(str(p.get('value') or ''), quote=True), html.escape(str(p.get('placeholder') or ''), quote=True)
    rows_ = p.get('rows')
    field = f'<textarea rows="{rows_}" placeholder="{place}">{value}</textarea>' if num(rows_) and rows_ > 1 else f'<input type="text" value="{value}" placeholder="{place}">'
    submit = f'<button class="secondary">{html.escape(str(p["submitLabel"]))}</button>' if p.get('submitLabel') else ''
    return f'<form class="form" style="align-items:{"flex-start" if num(rows_) and rows_ > 1 else "center"}">{label}{field}{submit}</form>'


def module_fault(n):
    """Why the app's page refuses a surface module's tree, or None. Its check (Claude Desktop 2.26454)
    is stricter than the hooks module's: an Svg needs a width and a height, each 1 to 4096 px."""
    if isinstance(n, str) or not isinstance(n, dict):
        return None
    t, p = n.get('type'), n.get('props') or {}
    if t == 'Svg':
        for k in ('width', 'height'):
            if not (num(p.get(k)) and 0 < p[k] <= 4096):
                return f'an Svg with no {k} (or past 4096 px)'
        if not str(p.get('alt', '')).strip():
            return 'an Svg with no alt'
        return None
    if t not in ('Box', 'Text', 'div', 'span', 'b', 'Button', 'Input', 'Select'):
        return f'a {t}, which a surface module cannot draw'
    for c in n.get('children') or []:
        fault = module_fault(c)
        if fault is not None:
            return fault
    return None


HOVERS = []


def is_absolute(c):
    return isinstance(c, dict) and c.get('type') == 'Box' and (c.get('props') or {}).get('position') == 'absolute'


def svg_uri(source):
    """The drawing as the app hands it to the page: an image, with the text's color and face on its root."""
    at = source.index('>')
    end = at - 1 if source[at - 1] == '/' else at
    ink = f' font-family="ui-sans-serif, system-ui, Segoe UI, sans-serif" color="{T["text"]}"'
    return 'data:image/svg+xml;charset=utf-8,' + urllib.parse.quote(source[:end] + ink + source[end:])


def render(n, scope=None):
    if isinstance(n, str):
        return html.escape(n)
    if not isinstance(n, dict):
        return ''
    t, p, kids = n.get('type'), n.get('props') or {}, n.get('children') or []
    if t == 'Box' and p.get('key') == 'kit-region':
        # The app draws a surface module's tree only if its page's check passes; else its fault line.
        fault = next((f for f in (module_fault(c) for c in kids) if f is not None), None)
        if fault is not None:
            return f'<div style="{box_style(p)}"><span style="color:#9B9A97;font-size:13px">project-sentinel: Client hooks/kit.client.tsx: returned a tree the page cannot draw ({html.escape(fault)})</span></div>'
    if t == 'Box':
        # The app marks a row box that sets no alignment; its texts, buttons and images centre on the row.
        is_row = str(p.get('flexDirection', 'row')).startswith('row') and 'alignItems' not in p
        mark = ''
        if isinstance(p.get('key'), str) and p['key']:
            scope = f'k{len(HOVERS)}'
            HOVERS.append('')
            mark += f' data-hover="{scope}" data-key="{html.escape(p["key"], quote=True)}"'
        h = n.get('hover') or {}
        if h and scope is not None:
            me = f'h{len(HOVERS)}'
            rules = [f"background-color:{color(h['backgroundColor'])} !important"] if 'backgroundColor' in h else []
            rules += ['display:flex !important'] if h.get('display') == 'flex' else []
            rules += [f"border-color:{color(h['borderColor'])} !important"] if 'borderColor' in h else []
            HOVERS.append(f'[data-hover="{scope}"]:hover .{me},[data-hover="{scope}"].lit .{me},[data-hover="{scope}"].{me}:hover{{{";".join(rules)}}}')
            mark += f' class="{me}"'
            if h.get('display') == 'flex':
                mark += ' data-tip'
        return f'<div{" data-row" if is_row else ""}{mark} style="{box_style(p, any(is_absolute(c) for c in kids))}">' + ''.join(render(c, scope) for c in kids) + '</div>'
    if t == 'Text':
        return f'<span style="{text_style(p)}">' + ''.join(render(c, scope) for c in kids) + '</span>'
    if t == 'Button':
        return button(p, kids)
    if t == 'Select':
        return select(p)
    if t == 'Input':
        return text_input(p)
    if t == 'Svg':
        size = ''.join(f';{k}:{p[k]}px' for k in ('width', 'height') if num(p.get(k)))
        return f'<img src="{svg_uri(p.get("source", ""))}" alt="{html.escape(str(p.get("alt", "")), quote=True)}" style="display:block;max-width:100%;border:0{size}">'
    return ''.join(render(c, scope) for c in kids)


def css():
    """The app's rules for what it draws itself: its controls, its rows, its card buttons."""
    field = f"font:inherit;color:inherit;appearance:none;box-sizing:border-box;min-width:0;max-width:100%;margin:0;border:0;border-radius:8px;background:{T['field']};outline:0"
    return (
        f"body{{background:{T['surface0']};color:{T['text']};font:14px/20px ui-sans-serif,system-ui,'Segoe UI',sans-serif;margin:0;padding:24px}}"
        f"h2{{font-size:12px;line-height:16px;font-weight:500;color:{T['dim']};margin:22px 0 6px}}section:first-child h2{{margin-top:0}}"
        f".band{{background:{T['surface2']};border-radius:12px;padding:12px 16px;box-sizing:content-box}}"
        f".pane{{background:{T['surface1']};padding:16px;box-sizing:content-box;isolation:isolate}}"
        f"button{{font:inherit;appearance:none;display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;gap:.375rem;box-sizing:border-box;width:fit-content;max-width:100%;min-width:0;margin:0;border:0;padding:0;background:none;color:{T['text']};white-space:nowrap;cursor:pointer}}"
        f"button.secondary{{height:28px;padding:4px 12px;border-radius:8px;background:{T['secondary']}}}"
        f"button.primary{{height:28px;padding:4px 12px;border-radius:8px;background:{T['primary']};color:{T['onprimary']};font-weight:500}}"
        'button.plain{min-height:1lh;padding:0 6px;border-radius:6px}'
        f"button.plain:not(.card):hover{{background:{T['ghost']}}}"
        'button.card{display:flex;flex-shrink:1;align-self:auto;align-items:stretch;width:auto;min-width:auto;height:auto;padding:12px;text-align:start;border-radius:12px;white-space:normal;overflow:visible}'
        'button.card.plain{padding:0}'
        f"button.card:hover::before{{content:'';flex:none;width:100%;margin-inline:-.375rem -100%;position:relative;inset-inline-start:.375rem;border-radius:inherit;pointer-events:none;background:{T['ghost']}}}"
        '.held{display:flex;flex:auto;flex-direction:column;min-width:0;overflow:hidden;white-space:pre-wrap;overflow-wrap:break-word}.held>*{max-width:100%}.held>div:only-child{flex-grow:1}'
        '.field{display:inline-flex;align-items:center;min-width:0;max-width:100%;position:relative}'
        '[data-row]>span,[data-row]>b,[data-row]>a,[data-row]>button,[data-row]>form,[data-row]>img,[data-row]>.field{align-self:center}'
        '[data-tip]{isolation:isolate;contain:paint}'
        '.form{display:inline-flex;gap:8px;min-width:0;max-width:100%;margin:0}'
        f"input{{{field};height:28px;padding:0 12px}}textarea{{{field};flex:1 1 auto;padding:8px 12px;resize:none}}input::placeholder,textarea::placeholder{{color:{T['placeholder']};opacity:1}}"
        f"button.select{{justify-content:space-between;height:28px;padding:0 8px 0 12px;border-radius:8px;background:{T['field']};color:{T['text']}}}"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(HERE, 'out'))
    ap.add_argument('--light', action='store_true', help='the app in its light theme')
    ap.add_argument('--hover', action='append', help='draw the Box with this key as if the pointer were on it')
    ap.add_argument('--columns', type=int, default=None, help='only the drawings of this width')
    ap.add_argument('--reuse', action='store_true', help='draw the trees of the last run again instead of running the plugin')
    ap.add_argument('--theme', default=None, help="Claude Desktop's finish to draw in: glass, obsidian, frosted, graphite or darkFrost (Settings → Display → Theme)")
    ap.add_argument('--state', default=None, help='only the states that start with this (ready, working-no-plan, working, done-failing, away, kit (and Kit through a turn: kit-idle, kit-thinking, kit-finished, kit-touched), or a pane page: pane-overview, pane-guardrails, pane-activity; Operations: ops-review, sleeping, pane-operations)')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    parts = []
    kept = os.path.join(args.out, 'trees.json')
    if args.reuse and os.path.isfile(kept):
        trees = json.load(open(kept, encoding='utf-8'))
    else:
        trees = trees_of(args.out, args.theme)
        json.dump(trees, open(kept, 'w', encoding='utf-8'))
    if args.light:
        T.update(DAY)
    for t in trees:
        if t['surface'] != 'desktop' or (args.state and not t['name'].startswith(args.state)) or (args.columns and t['columns'] != args.columns):
            continue
        kind = 'pane' if t['name'].startswith('pane-') else 'band'
        parts.append(f'<section><h2>{html.escape(t["name"])} · {t["columns"]} columns</h2><div class="{kind}" style="width:{t["columns"]}ch">{render(t["tree"])}</div></section>')
    # A hover shown without a pointer: every keyed Box whose key is named.
    lit = f"<script>for(const k of {json.dumps(args.hover or [])})document.querySelectorAll('[data-key=\\x22'+k+'\\x22]').forEach(e=>e.classList.add('lit'))</script>"
    style = css() + ''.join(HOVERS)
    page = f'<!doctype html><html><head><meta charset="utf-8"><title>Control Room on Desktop (preview)</title><style>{style}</style></head><body>{"".join(parts)}{lit}</body></html>'
    path = os.path.join(args.out, 'preview.html')
    open(path, 'w', encoding='utf-8').write(page)
    print(f'{len(parts)} drawings -> {path}')


if __name__ == '__main__':
    main()
