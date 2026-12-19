#!/usr/bin/env python3
"""Chuyển PowerPoint (.pptx/.ppt) thành ảnh từng bước trình chiếu để chiếu trên trang web.
Mỗi lần bấm chuột (hiện đối tượng, hiện từng dòng chữ, ẩn đối tượng) tạo một ảnh.
Cách dùng: python3 tools/pptx_to_slides.py bai.pptx public/bai-giang/ten-bai
Cần: libreoffice (soffice), pdftoppm, python3-lxml."""
import sys, os, re, json, shutil, subprocess, zipfile, tempfile, copy
from lxml import etree

NS = {'p': 'http://schemas.openxmlformats.org/presentationml/2006/main', 'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
P, A = '{%s}' % NS['p'], '{%s}' % NS['a']

def shape_ids(tree):
    out = {}
    for el in tree.iter(P + 'sp', P + 'pic', P + 'grpSp', P + 'graphicFrame', P + 'cxnSp'):
        c = el.find('.//' + P + 'cNvPr')
        if c is not None: out.setdefault(c.get('id'), el)
    return out

def effects(tree):
    """Danh sách các lần bấm; mỗi lần bấm là danh sách (loại, mã đối tượng, đoạn chữ hoặc None)."""
    clicks = []
    for seq in tree.iter(P + 'seq'):
        main = seq.find(P + 'cTn')
        if main is None or main.get('nodeType') != 'mainSeq': continue
        for click in main.findall(P + 'childTnLst/' + P + 'par'):
            eff = []
            for c in click.iter(P + 'cTn'):
                cls = c.get('presetClass')
                if cls not in ('entr', 'exit'): continue
                tg = c.find('.//' + P + 'spTgt')
                if tg is None: continue
                pr = tg.find('.//' + P + 'pRg')
                eff.append((cls, tg.get('spid'), (int(pr.get('st')), int(pr.get('end'))) if pr is not None else None))
            if eff: clicks.append(eff)
    return clicks

def states(clicks):
    first = {}
    for eff in clicks:
        for cls, sp, rg in eff:
            keys = [(sp, None)] if rg is None else [(sp, i) for i in range(rg[0], rg[1] + 1)]
            for k in keys: first.setdefault(k, cls)
    hidden = {k for k, v in first.items() if v == 'entr'}
    out = [frozenset(hidden)]
    for eff in clicks:
        for cls, sp, rg in eff:
            keys = [(sp, None)] if rg is None else [(sp, i) for i in range(rg[0], rg[1] + 1)]
            for k in keys: (hidden.discard if cls == 'entr' else hidden.add)(k)
        s = frozenset(hidden)
        if s != out[-1]: out.append(s)
    return out

def transparent(run_parent):
    fill = etree.fromstring('<a:solidFill xmlns:a="%s"><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:solidFill>' % NS['a'])
    for rpr in list(run_parent.iter(A + 'rPr', A + 'endParaRPr')):
        for f in rpr.findall(A + 'solidFill') + rpr.findall(A + 'gradFill') + rpr.findall(A + 'noFill'): rpr.remove(f)
        rpr.insert(0, copy.deepcopy(fill))
    ppr = run_parent.find(A + 'pPr')
    if ppr is None:
        ppr = etree.Element(A + 'pPr'); run_parent.insert(0, ppr)
    for b in ppr.findall(A + 'buClr'): ppr.remove(b)
    clr = etree.fromstring('<a:buClr xmlns:a="%s"><a:srgbClr val="FFFFFF"><a:alpha val="0"/></a:srgbClr></a:buClr>' % NS['a'])
    # thứ tự phần tử trong pPr: lnSpc, spcBef, spcAft, buClrTx/buClr ...
    pos = sum(1 for c in ppr if c.tag in (A + 'lnSpc', A + 'spcBef', A + 'spcAft'))
    ppr.insert(pos, clr)

def apply(tree, hidden, shapes):
    paras = {}
    for sp, idx in hidden:
        el = shapes.get(sp)
        if el is None: continue
        if idx is None:
            if el.getparent() is not None: el.getparent().remove(el)
        else: paras.setdefault(sp, set()).add(idx)
    for sp, idxs in paras.items():
        el = shapes.get(sp)
        if el is None or el.getparent() is None: continue
        for i, p in enumerate(el.iter(A + 'p')):
            if i in idxs: transparent(p)

def main(src, out):
    work = tempfile.mkdtemp()
    if not src.lower().endswith('.pptx'):
        subprocess.run(['soffice', '--headless', '--convert-to', 'pptx', '--outdir', work, src], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        src = os.path.join(work, os.path.splitext(os.path.basename(src))[0] + '.pptx')
    ex = os.path.join(work, 'x'); zipfile.ZipFile(src).extractall(ex)
    pres = etree.parse(os.path.join(ex, 'ppt/presentation.xml'))
    rels = {r.get('Id'): r.get('Target') for r in etree.parse(os.path.join(ex, 'ppt/_rels/presentation.xml.rels')).getroot()}
    slides = [os.path.normpath(os.path.join('ppt', rels[s.get('{%s}id' % NS['r'])])) for s in pres.iter(P + 'sldId')]
    plan = []
    for f in slides:
        tree = etree.parse(os.path.join(ex, f)); plan.append(states(effects(tree)))
    vmax = max(len(s) for s in plan)
    os.makedirs(out, exist_ok=True)
    for old in os.listdir(out):
        if re.match(r'^\d+\.jpg$', old) or old == 'slides.json': os.remove(os.path.join(out, old))
    pages = {}
    for v in range(vmax):
        vx = os.path.join(work, 'v%d' % v); shutil.copytree(ex, vx)
        for f, st in zip(slides, plan):
            if len(st) <= 1 and not st[0]: continue
            path = os.path.join(vx, f); tree = etree.parse(path)
            apply(tree, st[min(v, len(st) - 1)], shape_ids(tree)); tree.write(path, xml_declaration=True, encoding='UTF-8', standalone=True)
        pp = os.path.join(work, 'v%d.pptx' % v)
        with zipfile.ZipFile(pp, 'w', zipfile.ZIP_DEFLATED) as z:
            for root, _, fs in os.walk(vx):
                for fn in fs:
                    full = os.path.join(root, fn); z.write(full, os.path.relpath(full, vx))
        subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', work, pp], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(['pdftoppm', '-jpeg', '-jpegopt', 'quality=78', '-scale-to-x', '1280', '-scale-to-y', '-1', os.path.join(work, 'v%d.pdf' % v), os.path.join(work, 'v%d' % v)], check=True)
        for fn in os.listdir(work):
            m = re.match(r'^v%d-(\d+)\.jpg$' % v, fn)
            if m: pages[(v, int(m.group(1)))] = os.path.join(work, fn)
        print('bước', v + 1, '/', vmax, flush=True)
    frames, owner = [], []
    for si, st in enumerate(plan, 1):
        for v in range(len(st)): frames.append(pages[(v, si)]); owner.append(si)
    for k, fp in enumerate(frames, 1): shutil.copy(fp, os.path.join(out, '%02d.jpg' % k))
    json.dump({'n': len(frames), 's': owner, 'ns': len(slides)}, open(os.path.join(out, 'slides.json'), 'w'))
    shutil.rmtree(work)
    print('Xong:', len(slides), 'slide,', len(frames), 'ảnh')

if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
