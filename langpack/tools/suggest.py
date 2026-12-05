#!/usr/bin/env python3
"""suggest.py ROOTFS LABELS.json [map.json]

Proposes resource keys for our labels: same English text first (letter case, digits and punctuation
ignored), keys used by the original page of the label first. LABELS.json comes from labels.mjs.
Prints JSON {label: [[key, confirmed], ...]}; the choice is made by hand in map.json."""
import html, json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import resources as res


def norm(s):
    s = re.sub(r'\d+', '#', html.unescape(s).lower()).replace('e-mail', 'email')
    return re.sub(r'[^a-z0-9#]+', ' ', s).strip()


def used_keys(rootfs, page):
    """Keys that an original page writes."""
    if not re.fullmatch(r'[\w.-]+', page or ''):
        return set()
    try:
        text = res.decode(res.read(os.path.join(rootfs, 'usr/local/www', page)))[0]
    except (OSError, ValueError):
        return set()
    return set(re.findall(r'(?:writeRes|getRes)\(\s*["\'](\w+)', text))


def main():
    rootfs, labels = sys.argv[1], json.load(open(sys.argv[2], encoding='utf-8'))
    done = json.load(open(sys.argv[3], encoding='utf-8')) if len(sys.argv) > 3 else {}
    done = {**done.get('map', {}), **done.get('unmapped', {})}
    en = res.load(os.path.join(rootfs, res.DIR, 'res_en.txt')).text
    index = {}
    for k, v in en.items():
        index.setdefault(norm(v), []).append(k)
    use = {p: used_keys(rootfs, d) for p, d in labels['pages'].items()}
    out = {}
    for label, pages in labels['labels'].items():
        if label in done:
            continue
        c = [(sum(k in use.get(p, ()) for p in pages), k) for k in index.get(norm(label), [])]
        out[label] = [[k, n] for n, k in sorted(c, key=lambda x: (-x[0], x[1]))]
    json.dump(out, sys.stdout, indent=1, ensure_ascii=False)
    print()


if __name__ == '__main__':
    main()
