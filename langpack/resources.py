"""Reads the res_XX.txt files of the firmware. They are data from outside: sizes are bounded, nothing is run."""
import html, os, re, stat

DIR = 'usr/local/etc/appweb'
LANGS = ['en', 'fr', 'de', 'es', 'ja', 'zh']
MAX_FILE = 4 << 20
MAX_VALUE = 4000


def read(path, limit=MAX_FILE):
    """A regular file, not a link, no larger than the limit."""
    fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
    with os.fdopen(fd, 'rb') as f:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            raise ValueError(f'not a regular file: {path}')
        if st.st_size > limit:
            raise ValueError(f'too large: {path}')
        b = f.read(limit + 1)
    if len(b) > limit:
        raise ValueError(f'too large: {path}')
    return b


def decode(b):
    """UTF-8 line by line; a line that is not UTF-8 is read as Windows-1252. Gives the text and the bad lines."""
    if b.startswith(b'\xef\xbb\xbf'):
        b = b[3:]
    out, bad = [], []
    for n, line in enumerate(b.replace(b'\r\n', b'\n').replace(b'\r', b'\n').split(b'\n'), 1):
        try:
            out.append(line.decode('utf-8'))
        except UnicodeDecodeError:
            out.append(line.decode('cp1252', 'replace'))
            bad.append(n)
    return '\n'.join(out), bad


CONTROL = re.compile('[\x00-\x08\x0b-\x1f\x7f-\x9f‎‏‪-‮⁦-⁩﻿￾￿]')


def clean(s):
    """Plain text of a value: entities decoded once, \\n and runs of blanks become one space, no control character."""
    s = re.sub(r'\\[nrt]', ' ', s).replace('\\"', '"').replace("\\'", "'")
    s = html.unescape(s)
    s = ''.join(c for c in s if not 0xD800 <= ord(c) < 0xE000)
    s = CONTROL.sub('', s)
    return re.sub(r'[\s ]+', ' ', s).strip()


class Resources:
    def __init__(self):
        self.text, self.dup, self.bad_lines, self.odd = {}, [], [], []


def parse(b):
    r = Resources()
    s, r.bad_lines = decode(b)
    for n, line in enumerate(s.split('\n'), 1):
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        m = re.match(r'\s*([A-Za-z_]\w{0,79})\s*=(.*)$', line)
        if not m or len(m[2]) > MAX_VALUE:
            r.odd.append(n)
            continue
        v = clean(m[2])
        if m[1] in r.text:
            if r.text[m[1]] != v:
                r.dup.append(m[1])
            continue
        r.text[m[1]] = v
    return r


def load(path):
    return parse(read(path))
