#!/usr/bin/env python3
"""python3 -m unittest langpack/test/test_import.py — own texts only; the last class looks at what git holds."""
import gzip, importlib, json, os, re, shutil, subprocess, sys, tempfile, time, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
TOP = os.path.dirname(HERE)
sys.path.insert(0, TOP)
import helpclean as H  # noqa: E402
import resources as R  # noqa: E402
imp = importlib.import_module('import')

PAGE = """﻿<!DOCTYPE html><% var x = 1; %><html><head><title>iDRAC6: Nothing</title><script src="/js/x.js"></script><style>p{}</style></head>
<body onload="go()"><div class="popup_page_title">Garden <div class="popup_line"></div></div>
<div class="popup-jump-bar"><span class="popup-jump-items">Jump: <a href="#A">x</a></span></div>
<script>writeHelpNavTable('Yard','Trees','Pear l\\'été');</script>
<div class="popup_inner_content"><div><p>Water the <b>pears</b> &amp; <i>figs</i>.</p>
<div><div class="popup_note"></div><span class="popup_bold">Note:</span> not at noon.</div></div></div>
<div class="popup_subheader"><a name="A B"></a><div class="popup_backtotop"><a href="javascript:popUp.scrolltoTop()">Up</a></div><span>Tools</span></div>
<table><tr><td class="item"><span><b>Rake</b></span></td><td class="desc" style="width:1px">For leaves<br/><br/> see <a href="#A B">x</a> <a href="#AB">y</a> <a href="h_sel_.html">log</a></td></tr>
<tr><td class="status_ok"></td><td>fine</td></tr></table>
<script>writeHelpOther();</script></body></html>"""


class Res(unittest.TestCase):
    def test_parse(self):
        b = b'\xef\xbb\xbf# note\r\na_b=One\r\nc = Tw\xc3\xb6 \r\nd=caf\xe9\r\ne=&#243;&lt;x&gt;\\nnext\r\nbad key=1\r\nno line\r\na_b=Other\r\nz=\r\n'
        r = R.parse(b)
        self.assertEqual(r.text, {'a_b': 'One', 'c': 'Twö', 'd': 'café', 'e': 'ó<x> next', 'z': ''})
        self.assertEqual((r.dup, r.bad_lines, r.odd), (['a_b'], [4], [6, 7]))

    def test_hostile_values(self):
        r = R.parse('a=x‮y\x07﻿\nb=&#x202e;&#0;&#xD800;q\n'.encode() + b'c=' + b'A' * 5000 + b'\n__proto__=1\n')
        self.assertEqual(r.text['a'], 'xy')
        self.assertNotRegex(r.text['b'], '[‮\x00\ud800]')
        self.assertNotIn('c', r.text)

    def test_files(self):
        d = tempfile.mkdtemp()
        try:
            os.symlink('/etc/passwd', d + '/l')
            os.mkfifo(d + '/f')
            open(d + '/big', 'wb').truncate(R.MAX_FILE + 1)
            for n in ('l', 'f', 'big', 'none'):
                with self.assertRaises((OSError, ValueError)):
                    R.read(f'{d}/{n}')
        finally:
            shutil.rmtree(d)


class Labels(unittest.TestCase):
    EN = {'s': 'Step 1 of 3', 'p': 'Password:', 'k': 'Send <del> now', 'u': 'Users', 'm': 'Max'}

    def go(self, label, spec, text, lang='de'):
        return imp.convert(label, spec, text, self.EN, lang)

    def test_digits(self):
        self.assertEqual(self.go('Step # of #', 's', {'s': 'Schritt 1 von 3'}), ('Schritt # von #', None))
        self.assertEqual(self.go('Step # of #', 's', {'s': '3 Schritte, 1.'})[1], 'digits')
        self.assertEqual(self.go('Step # of #', 's', {'s': 'Schritt eins'})[1], 'digits')

    def test_placeholders(self):
        self.assertEqual(self.go('Send <del>', 'k', {'k': 'Envoyer <<supp> x'})[1], 'placeholders')
        self.assertEqual(self.go('Send <del>', 'k', {'k': 'Send <del> jetzt'})[0], 'Send <del> jetzt')

    def test_text(self):
        self.assertEqual(self.go('Password', 'p', {'p': '密码：'})[0], '密码')
        self.assertEqual(self.go('Users, max', '{u}, {m}', {'u': 'Nutzer', 'm': 'Max.'})[0], 'Nutzer, Max')
        self.assertEqual(self.go('Users', 'u', {})[1], 'missing')
        self.assertEqual(self.go('Users', 'u', {'u': "Nom d'essai"}, 'fr')[0], 'Nom d’essai')


class Help(unittest.TestCase):
    def test_page(self):
        heads = H.nav_heads('var h_nav_table_1 = "<td><b>T</b></td>\\\n<td><b>&#160;U</b></td><td><b>V</b></td>";')
        title, out, d = H.convert(PAGE, heads, {'sel'})
        self.assertEqual(title, 'Garden')
        self.assertIn('<table class="where"><tbody><tr><th scope="col">T</th><th scope="col">U</th><th scope="col">V</th></tr><tr><td>Yard</td><td>Trees</td><td>Pear l\'été</td></tr>', out)
        self.assertIn('<p>Water the <b>pears</b> &amp; <i>figs</i>.</p><div class="note">Note: not at noon.</div>', out)
        self.assertIn('<h2 id="h-A-B">Tools</h2>', out)
        self.assertIn('<a data-help="sel">log</a>', out)
        self.assertIn('<span class="ok"></span>', out)
        self.assertNotRegex(out, 'Jump|Up|style|script|onload|popup|<br><br>|var x')
        self.assertIn('dead anchor h-AB', d)

    def test_broken_call(self):
        a, broken = H.arguments("'l'arbre','b','c'")
        self.assertEqual((a, broken), (["l'arbre", 'b', 'c'], True))
        self.assertEqual(H.arguments("'a', \"b\\'s\""), (['a', "b's"], False))

    HOSTILE = ['<img src=x onerror=alert(1)>', '<svg/onload=alert(1)>', '<a href="javascript:alert(1)">x</a>', '<a href=" JaVa&#9;Script:alert(1)">x</a>',
               '<a href="https://example.com/">x</a>', '<a href="//e.com">x</a>', '<p style="background:url(//e)" onclick=x class="evil">t</p>', '<iframe srcdoc="<p>">',
               '<script>alert(1)</script>', '<script>writeHelpNavTable("<img src=x onerror=a>","<script>b</sc"+"ript>","c");</script>', '<scr<script>ipt>a</script>',
               '<%= x %><p>a<%', '<math><mtext><style><img src=x onerror=1></style></mtext></math>', '<form action=//e><input name=p></form>', '<base href=//e>', '<meta http-equiv=refresh content=0>',
               '<noscript><p title="</noscript><img src=x onerror=1>">', '<template><script>a</script></template>', '<![CDATA[<script>a</script>]]>', '<!--><script>a</script>-->', '<a name="app">x</a>',
               '<a name="__proto__"></a><a href="#__proto__">z</a>', '<td colspan="9999999">a</td>', '<a href="../../h_sel_.html">x</a>', '<div class="popup_subheader"><a name=q></a><span><b onclick=1>&lt;img&gt;</b></span></div>', '<p>&lt;script&gt;a&lt;/script&gt;']

    def check(self, out):
        for tag in re.findall(r'<([^>]*)>', out):
            self.assertRegex(tag, r'\A/?(?:p|ul|ol|li|table|tbody|tr|td|th|h2|h3|div|blockquote|b|i|code|sup|sub|br|a|span)'
                                  r'(?: (?:id="h-[\w-]+"|class="(?:note|where|ok|warn|crit|unk)"|scope="(?:row|col)"|colspan="\d{1,2}"|rowspan="\d{1,2}"|start="\d{1,3}"|value="\d{1,3}"|href="#h-[\w-]+"|data-help="\w+"))*\Z')

    def test_hostile(self):
        for s in self.HOSTILE + [''.join(self.HOSTILE), ''.join(reversed(self.HOSTILE))]:
            with self.subTest(s[:60]):
                self.check(H.convert('<body>' + s, {}, {'sel'})[1])

    def test_large(self):
        t = time.time()
        for s in ('<div>' * 60000, '<b>' * 19000 + 'x', '<![CDATA[' * 28000, '<%' * 120000, '<script>' + 'writeHelpA(' * 20000, '<a href="#x">' * 15000, '<' * 250000, '&#' * 120000, '<!--' * 60000, '<td>' * 19000, "<script>writeHelpNavTable('" + "\\'" * 100000):
            try:
                self.check(H.convert(s, {}, ())[1])
            except (ValueError, RecursionError):
                pass
        self.assertLess(time.time() - t, 30)

    def test_names(self):
        self.assertEqual([H.page_id(x) for x in ('h_sel_.html', 'h_adtest_2.html', '../h_sel_.html', 'h_.html\n', 'x.esp')], ['sel', 'adtest_2', None, None, None])


def put(path, text):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


class Whole(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.r, self.o = self.d + '/r', self.d + '/o'
        os.makedirs(f'{self.r}/{R.DIR}')
        for lang in ('en', 'fr', 'xx'):
            put(f"{self.r}/{R.DIR}/res_{lang}.txt", f'gen_help={lang} aid\nbtn_print={lang} ink\ngen_iDRAC6Ent=Ent\ngen_iDRAC6Exp=Exp\n')
            os.makedirs(f'{self.r}/{imp.HELP}/{lang}')
            put(f'{self.r}/{imp.HELP}/{lang}/h_dkm_main_.html', PAGE)
            put(f'{self.r}/{imp.HELP}/{lang}/h_sel_.html', PAGE)
        os.symlink('/etc/passwd', f'{self.r}/{imp.HELP}/en/h_evil.html')
        os.symlink('/etc', f'{self.r}/{imp.HELP}/de')

    def tearDown(self):
        shutil.rmtree(self.d)

    def test_run(self):
        so, sys.stdout = sys.stdout, open(os.devnull, 'w')
        try:
            rep = imp.main([self.r, self.o])
        finally:
            sys.stdout.close()
            sys.stdout = so
        ix = json.load(gzip.open(self.o + '/index.json.gz'))
        self.assertEqual(sorted(f for _, _, fs in os.walk(self.o) for f in fs if not f.endswith('.gz')), ['report.json'])
        self.assertEqual({k: list(v) for k, v in ix['titles'].items()}, {'en': ['sel'], 'fr': ['sel']})
        self.assertEqual((ix['langs'], ix['help']), (['en', 'fr'], ['en', 'fr']))
        fr = json.load(gzip.open(self.o + '/lang/fr.json.gz'))
        self.assertEqual((fr['t']['Help'], fr['product']), ('fr aid', {'ent': 'Ent', 'exp': 'Exp'}))
        self.assertIn('Theme', fr['missing'])
        en = json.load(gzip.open(self.o + '/help/en.json.gz'))
        self.assertEqual(list(en['pages']), ['sel'])
        self.assertIn('evil', rep['help']['en']['defects'])
        self.assertNotIn('root:', json.dumps(en))

    def test_outdir_inside(self):
        with self.assertRaises(SystemExit):
            imp.main([self.r, self.r + '/usr'])

    def test_root_is_a_link_out(self):
        shutil.rmtree(f'{self.r}/{R.DIR}')
        os.symlink('/etc', f'{self.r}/{R.DIR}')
        with self.assertRaises(SystemExit):
            imp.main([self.r, self.o])


class Committed(unittest.TestCase):
    def test_map(self):
        m = json.load(open(TOP + '/map.json'))
        self.assertFalse(set(m['map']) & set(m['unmapped']))
        for k, v in m['map'].items():
            # Only identifiers: keys, or keys in braces between our own signs.
            self.assertRegex(re.sub(r'\{[a-z]\w+\}', '', v) if '{' in v else v, r'\A(?:[A-Za-z]+[A-Za-z0-9]*(?:_\w+)+|[ ,:()#—]*)\Z', k)
        for lang, keep in m['keep'].items():
            self.assertLessEqual(set(keep), set(m['map']))
        for v in json.load(open(TOP + '/helpmap.json'))['pages'].values():
            for x in v:
                self.assertRegex(x, r'\A\w{1,40}\Z')
        h = json.load(open(TOP + '/helpmap.json'))
        self.assertFalse(set(h['drop']) & {x for v in h['pages'].values() for x in v})

    def test_no_text_of_the_firmware(self):
        """With a root file system at hand (ROOTFS): no sentence of it in our files."""
        root = os.environ.get('ROOTFS')
        if not root:
            self.skipTest('ROOTFS not set')
        files = subprocess.run(['git', 'ls-files', '-co', '--exclude-standard', TOP, os.path.join(TOP, '../webui/site/js/own'), os.path.join(TOP, '../docs/languages.md')], cwd=TOP, capture_output=True, text=True, check=True).stdout.split()
        ours = ''.join(' '.join(R.decode(open(os.path.join(TOP, f), 'rb').read())[0].split()) for f in files)
        bad = []
        for lang in R.LANGS:
            vals = set(R.load(f'{root}/{R.DIR}/res_{lang}.txt').text.values())
            least = 12 if lang in ('ja', 'zh') else 28
            bad += [v for v in vals if len(v) >= least and v in ours]
            pages = imp.help_pages(root, lang)[0]
            for p in pages.values():
                for s in re.split(r'<[^>]*>|[.。]', p['h']):
                    s = ' '.join(s.split())
                    if len(s) >= (12 if lang in ('ja', 'zh') else 40) and s in ours:
                        bad.append(s)
        # Names of fields that are also our own English labels, and the product name, are allowed.
        own = {'idrac6 enterprise'} | {x.lower() for k in ('map', 'unmapped') for x in json.load(open(TOP + '/map.json'))[k]}
        self.assertEqual([b for b in bad if not any(b.lower() in x for x in own)], [])


if __name__ == '__main__':
    unittest.main()
