"""Turns an original help page into a static fragment. The page is data: it is parsed, never run.

What comes out is made of ALLOWED only: no script, no style, no class but ours, no link outside the help."""
import html, re
from html.parser import HTMLParser

from resources import CONTROL

MAX_DEPTH = 80
MAX_NODES = 20000
VOID = {'br', 'img', 'hr', 'meta', 'link', 'input', 'col', 'base', 'area', 'embed', 'param', 'source', 'track', 'wbr'}
DROP = {'script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math', 'template', 'noscript', 'head', 'title',
        'applet', 'frame', 'frameset', 'xml', 'textarea', 'select', 'button', 'audio', 'video', 'canvas', 'base', 'link', 'meta'}
BLOCK = {'p', 'ul', 'ol', 'li', 'table', 'tbody', 'tr', 'td', 'th', 'h2', 'h3', 'div', 'blockquote'}
INLINE = {'b', 'i', 'code', 'sup', 'sub', 'br', 'a', 'span'}
ALLOWED = BLOCK | INLINE
RENAME = {'strong': 'b', 'em': 'i', 'u': 'i', 'h1': 'h2', 'h4': 'h3', 'h5': 'h3', 'h6': 'h3', 'menu': 'ul', 'dir': 'ul', 'tt': 'code', 'kbd': 'code', 'samp': 'code'}
CLASS = {'note', 'where', 'ok', 'warn', 'crit', 'unk'}
ICONS = {'status_ok': 'ok', 'status_noncritical': 'warn', 'status_critical': 'crit', 'status_unknown': 'unk'}
PAGE = re.compile(r'(?:h_)?([A-Za-z0-9_]{1,60}?)_*\.html\Z')


def page_id(name):
    """h_sel_.html -> sel"""
    m = PAGE.match(name)
    return m[1] if m else None


class Node:
    __slots__ = ('tag', 'at', 'kids')

    def __init__(self, tag, at=None):
        self.tag, self.at, self.kids = tag, at or {}, []

    def text(self):
        out, todo = [], [self]
        while todo:
            n = todo.pop()
            if isinstance(n, str):
                out.append(n)
            elif n.tag not in DROP:
                todo += reversed(n.kids)
        return ' '.join(''.join(out).split())


class Tree(HTMLParser):
    """A small tolerant tree. The content of <script> is kept as text in its node for nav()."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('root')
        self.stack = [self.root]
        self.count = 0

    def handle_starttag(self, tag, attrs):
        self.count += 1
        if self.count > MAX_NODES:
            raise ValueError('too many elements')
        if tag == 'body':
            del self.stack[1:]  # an unclosed head does not hold the page
        n = Node(tag, {k: (v or '') for k, v in attrs})
        # Lists and tables of these pages are not always closed.
        if tag in ('li', 'tr', 'td', 'th', 'p') and self.stack[-1].tag == tag:
            self.stack.pop()
        self.stack[-1].kids.append(n)
        if tag not in VOID and len(self.stack) < MAX_DEPTH:
            self.stack.append(n)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID and self.stack[-1].tag == tag:
            self.stack.pop()

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                # A stray inline end tag does not close the blocks around it.
                if tag in INLINE and any(x.tag in BLOCK for x in self.stack[i + 1:]):
                    return
                del self.stack[i:]
                return

    def handle_data(self, data):
        self.stack[-1].kids.append(data)


def tree(text):
    """Server-side blocks are removed first; what they would have decided is only the name in the header."""
    text = re.sub(r'<%.*?(?:%>|\Z)', '', text, flags=re.S)
    parts = text.split('<![CDATA[')
    for i in range(1, len(parts)):
        a, end, b = parts[i].partition(']]>')
        parts[i] = html.escape(a) + b if end else html.escape(parts[i])
    text = ''.join(parts)
    t = Tree()
    t.feed(text)
    t.close()
    return t.root


def find(node, cls):
    todo = [node]
    while todo:
        n = todo.pop()
        if isinstance(n, str):
            continue
        if cls in n.at.get('class', '').split():
            return n
        todo += reversed(n.kids)
    return None


# ---------------------------------------------------------------- the calls of the pages
STRING = re.compile(r"""\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")\s*""", re.S)


def arguments(src):
    """The string arguments of one call; (list, broken). A quote not escaped breaks the call in a browser: the
    arguments are then cut at  ','  and the call is reported."""
    out, pos = [], 0
    while True:
        m = STRING.match(src, pos)
        if not m:
            break
        s = m[1] if m[1] is not None else m[2]
        out.append(re.sub(r'\\(.)', lambda x: ' ' if x[1] in 'nrt' else x[1], s, flags=re.S))
        pos = m.end()
        if pos >= len(src):
            return out, False
        if src[pos] != ',':
            break
        pos += 1
    s = src.strip()
    return [x.strip().strip('\'"') for x in re.split(r"'\s*,\s*'", s)], True


def calls(script):
    return [(m[1], m[2]) for m in re.finditer(r'\b(writeHelp\w{1,30})\s*\((.*?)\)\s*;?\s*(?=writeHelp|\Z)', script[:4000].strip(), re.S)]


def nav_heads(common):
    """The column names of the table that says where the page is: {3: [...], 4: [...], 5: [...]} from h_common.js."""
    out = {}
    for n, name in ((3, 'h_nav_table_1'), (4, 'h_nav_table4_1'), (5, 'h_nav_table5_1')):
        m = re.search(r'\b' + name + r'\s*=\s*"((?:[^"\\]|\\.)*)"', common[:200000], re.S)
        heads = []
        if m:
            for b in re.findall(r'<b>(.*?)</b>', re.sub(r'\\\r?\n', ' ', m[1]), re.S):
                heads.append(' '.join(html.unescape(re.sub(r'<[^>]*>', '', b)).split()))
        out[n] = heads if len(heads) == n else None
    return out


# ---------------------------------------------------------------- cleaning
class Cleaner:
    def __init__(self, heads=None, known=()):
        self.heads, self.known = heads or {}, set(known)
        self.defects, self.ids = [], set()

    def anchor(self, name):
        s = re.sub(r'[^A-Za-z0-9]+', '-', name or '').strip('-')[:40]
        return f'h-{s}' if s else None

    def clean(self, n):
        """A list of clean nodes for one node."""
        if isinstance(n, str):
            s = CONTROL.sub('', ''.join(c for c in n if not 0xD800 <= ord(c) < 0xE000))
            return [re.sub(r'\s+', ' ', s)] if s else []
        if n.tag == 'script':
            return self.script(n)
        if n.tag in DROP:
            return []
        cls = n.at.get('class', '').split()
        if any(c in cls for c in ('popup-jump-bar', 'popup_jumpbar-line', 'popup_backtotop', 'popup_line', 'popup_subheaderline', 'popup_page_title', 'data-area-jump-bar', 'data-area-page-title')):
            # The list of headings is made again by the viewer.
            return [] if 'popup_subheader' not in cls else self.kids(n)
        if n.tag == 'img':
            return []
        if 'popup_subheader' in cls:
            name = next((k.at.get('name') for k in n.kids if isinstance(k, Node) and k.tag == 'a' and k.at.get('name')), None)
            title = ' '.join(x for k in n.kids if isinstance(k, Node) and k.tag not in ('a',) and 'popup_backtotop' not in k.at.get('class', '') for x in [k.text()] if x)
            if not title:
                title = ' '.join(''.join(k for k in n.kids if isinstance(k, str)).split())
            if not title:
                return []
            h = Node('h2', self.ident(name))
            h.kids = [CONTROL.sub('', title)]
            return [h]
        for c in cls:
            if c in ICONS:
                i = Node('span', {'class': ICONS[c]})
                td = Node('td')
                td.kids = [i] + self.kids(n)
                return [td] if n.tag == 'td' else td.kids
        if 'popup_note' in cls:
            return [Node('note-mark')]
        tag = RENAME.get(n.tag, n.tag)
        if tag == 'a':
            return self.link(n)
        kids = self.kids(n)
        if tag in ('thead', 'tfoot'):
            tag = 'tbody'
        if tag == 'td' and 'item' in cls:
            tag = 'th'
        if tag not in ALLOWED or tag == 'span':
            return kids
        out = Node(tag)
        if tag == 'th' and 'item' in cls:
            out.at['scope'] = 'row'
        for a in ('colspan', 'rowspan'):
            if tag in ('td', 'th') and re.fullmatch(r'[1-9]\d?', n.at.get(a, '')):
                out.at[a] = n.at[a]
        for a, t in (('start', 'ol'), ('value', 'li')):
            if tag == t and re.fullmatch(r'\d{1,3}', n.at.get(a, '')):
                out.at[a] = n.at[a]
        out.kids = kids
        return [out]

    def kids(self, n):
        out = []
        for k in n.kids:
            out += self.clean(k)
        return out

    def ident(self, name):
        i = self.anchor(name)
        if not i or i in self.ids:
            return {}
        self.ids.add(i)
        return {'id': i}

    def link(self, n):
        href, kids = n.at.get('href', '').strip(), self.kids(n)
        out = Node('a')
        out.kids = kids
        if n.at.get('name') and 'href' not in n.at:
            at = self.ident(n.at['name'])
            if not at:
                return kids
            mark = Node('span', at)
            mark.kids = kids
            return [mark]
        if re.fullmatch(r'#[\w-]{1,60}', href) and self.anchor(href[1:]):
            out.at['href'] = '#' + self.anchor(href[1:])
            return [out]
        pid = page_id(href) if re.fullmatch(r'\w{1,70}\.html', href) else None
        if pid and pid in self.known:
            out.at['data-help'] = pid
            return [out]
        if href and not href.lower().startswith('javascript:popup'):
            self.defects.append('link dropped')
        return kids

    def script(self, n):
        src = ''.join(k for k in n.kids if isinstance(k, str)).strip()
        out = []
        for name, args in calls(src):
            if name.startswith('writeHelpNavTable'):
                a, broken = arguments(args)
                if broken:
                    self.defects.append('broken navigation script (quote not escaped)')
                a = [tree(x).text() for x in a]
                heads = self.heads.get(len(a))
                want = {'writeHelpNavTable': 3, 'writeHelpNavTable4': 4, 'writeHelpNavTable5': 5}.get(name)
                if want != len(a):
                    self.defects.append(f'{name} with {len(a)} arguments')
                if not a or not any(a) or len(a) > 5:
                    continue
                if heads:
                    t, b, r1, r2 = Node('table', {'class': 'where'}), Node('tbody'), Node('tr'), Node('tr')
                    for h, v in zip(heads, a):
                        x, y = Node('th', {'scope': 'col'}), Node('td')
                        x.kids, y.kids = [h], [v]
                        r1.kids.append(x)
                        r2.kids.append(y)
                    b.kids, t.kids = [r1, r2], [b]
                    out.append(t)
                else:
                    p = Node('p', {'class': 'where'})
                    p.kids = [' › '.join(a)]
                    out.append(p)
            elif name == 'writeHelpOtherCustom':
                a, broken = arguments(args)
                if len(a) == 2:
                    p, b = Node('p'), Node('b')
                    b.kids = [tree(a[0]).text()]
                    p.kids = [b, ' ', tree(a[1]).text()]
                    out.append(p)
        return out


def simplify(nodes, parent='div'):
    """Blocks without text go, divs that only wrap go, notes become one block with class note."""
    out = []
    for n in nodes:
        if isinstance(n, str) or n.tag in ('br', 'note-mark'):
            out.append(n)
            continue
        n.kids = simplify(n.kids, n.tag)
        if n.tag == 'span' and n.at.get('class') not in CLASS and not n.at.get('id'):
            out += n.kids
            continue
        if any(isinstance(k, Node) and k.tag == 'note-mark' for k in n.kids):
            n.kids = [k for k in n.kids if not (isinstance(k, Node) and k.tag == 'note-mark')]
            if n.tag in ('div', 'p'):
                n.tag, n.at = 'div', {'class': 'note'}
        n.kids = trim(n.kids, n.tag)
        if n.tag == 'tbody' or n.tag == 'tr' or n.tag == 'table':
            n.kids = [k for k in n.kids if isinstance(k, Node) and k.tag in {'tbody': ('tr',), 'tr': ('td', 'th'), 'table': ('tbody', 'tr')}[n.tag]]
        if n.tag in ('ul', 'ol'):
            n.kids = [k for k in n.kids if isinstance(k, Node) and k.tag == 'li']
        if not n.kids and n.tag not in ('td', 'th') and not n.at.get('id') and n.at.get('class') not in ('ok', 'warn', 'crit', 'unk'):
            continue
        if n.tag == 'div' and n.at.get('class') != 'note' and (parent in ('div', 'li', 'td', 'th', 'root') and (not inline_only(n.kids) or parent != 'root' and len(nodes) == 1)):
            out += n.kids
            continue
        if n.tag == 'div' and 'class' not in n.at and inline_only(n.kids):
            n.tag = 'p'
        out.append(n)
    return out


def inline_only(kids):
    return all(isinstance(k, str) or k.tag in INLINE for k in kids)


def trim(kids, tag):
    kids = list(kids)
    if tag in BLOCK:
        edge = lambda k: (isinstance(k, str) and not k.strip()) or (isinstance(k, Node) and k.tag == 'br')
        while kids and edge(kids[0]):
            kids.pop(0)
        while kids and edge(kids[-1]):
            kids.pop()
        if tag in ('div', 'table', 'tbody', 'tr', 'ul', 'ol') and not inline_only(kids):
            kids = [k for k in kids if not edge(k)]
    return kids


def wrap(nodes):
    """Loose text between blocks becomes paragraphs."""
    out, run = [], []
    for n in nodes + [None]:
        if n is not None and inline_only([n]):
            run.append(n)
            continue
        run = trim(run, 'p')
        if run:
            p = Node('p')
            p.kids = run
            out.append(p)
        run = []
        if n is not None:
            out.append(n)
    return out


def write(nodes, dead=()):
    out = []
    for n in nodes:
        if isinstance(n, str):
            out.append(html.escape(n, quote=False))
            continue
        assert n.tag in ALLOWED, n.tag
        if n.tag == 'a' and n.at.get('href', '#')[1:] in dead:
            out.append(write(n.kids, dead))
            continue
        at = ''.join(f' {k}="{html.escape(v)}"' for k, v in n.at.items())
        out.append(f'<{n.tag}{at}>' + ('' if n.tag == 'br' else write(n.kids, dead) + f'</{n.tag}>'))
    return ''.join(out)


def convert(text, heads=None, known=()):
    """(title, fragment, defects) of one page."""
    root = tree(text)
    c = Cleaner(heads, known)
    t = find(root, 'popup_page_title') or find(root, 'data-area-page-title')
    title = t.text() if t else ''
    if not title:
        m = re.search(r'<title[^>]*>(.*?)</title>', text[:20000], re.S | re.I)
        title = ' '.join(html.unescape(re.sub(r'<[^>]*>', '', m[1])).split()) if m else ''
        title = re.sub(r'^iDRAC6\s*:\s*', '', title)
    nodes = wrap(simplify(c.kids(root), 'root'))
    ids, used, todo = set(), set(), list(nodes)
    while todo:
        n = todo.pop()
        if not isinstance(n, str):
            ids.add(n.at.get('id'))
            used.add(n.at.get('href', '#')[1:])
            todo += n.kids
    # A link to an anchor that is not there is no link.
    dead = used - ids - {''}
    c.defects += [f'dead anchor {x}' for x in sorted(dead)]
    out = write(nodes, dead)
    out = re.sub(r'(?:<br>\s*){2,}', '<br>', out)
    out = re.sub(r'>\s+<(?=/?(?:p|ul|ol|li|table|tbody|tr|td|th|h2|h3|div|blockquote)\b)', '><', out)
    out = re.sub(r'(<(?:td|li|p|th|div)(?: [^>]*)?>)\s+', r'\1', out)
    out = re.sub(r'\s+(</(?:td|li|p|th|div)>)', r'\1', out)
    return CONTROL.sub('', title)[:200], out, c.defects
