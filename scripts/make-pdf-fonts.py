"""Rebuilds src/lib/pdfFonts.ts (the fonts that go inside PDFs).

Run from the project folder after `npm install`:
    pip install fonttools brotli
    python3 scripts/make-pdf-fonts.py

Takes Instrument Sans (Medium and Bold, Latin) and grafts the rupee sign in from Noto Sans,
because Instrument Sans has no rupee glyph. Both fonts are SIL Open Font License 1.1.
"""
import sys, base64, io, tempfile
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R=ROOT+'/node_modules/@fontsource/'
OUT=tempfile.mkdtemp(prefix='neocard-fonts-')+'/'
def load(path):
    f=TTFont(path); f.flavor=None; return f
def make(inst_w, noto_w, name):
    f=load(R+f'instrument-sans/files/instrument-sans-latin-{inst_w}-normal.woff')
    # keep basic latin, latin-1, common punctuation, rupee
    uni=list(range(0x20,0x7F))+list(range(0xA0,0x100))+[0x2013,0x2014,0x2018,0x2019,0x201C,0x201D,0x2022,0x2026,0x2212,0x20AC,0x2122]
    opt=subset.Options(); opt.layout_features=['kern','liga']; opt.name_IDs=[1,2,4,6]; opt.notdef_outline=True; opt.glyph_names=False; opt.hinting=False
    s=subset.Subsetter(opt); s.populate(unicodes=uni); s.subset(f)
    n=load(R+f'noto-sans/files/noto-sans-latin-ext-{noto_w}-normal.woff')
    cm=n.getBestCmap(); g=cm[0x20B9]
    upm_f=f['head'].unitsPerEm; upm_n=n['head'].unitsPerEm; k=upm_f/upm_n
    gs=n.getGlyphSet(); pen=TTGlyphPen(None); tp=TransformPen(pen,(k,0,0,k,0,0)); gs[g].draw(tp)
    glyph=pen.glyph()
    order=f.getGlyphOrder(); newname='rupee'
    f['glyf'].glyphs[newname]=glyph; f['glyf'].glyphOrder=order+[newname]
    f.setGlyphOrder(order+[newname])
    adv=round(n['hmtx'][g][0]*k); glyph.recalcBounds(f['glyf']); lsb=getattr(glyph,'xMin',0)
    f['hmtx'].metrics[newname]=(adv,lsb)
    for t in f['cmap'].tables:
        if t.isUnicode(): t.cmap[0x20B9]=newname
    if 'post' in f and getattr(f['post'],'formatType',2)==2.0: f['post'].extraNames=[]; f['post'].mapping={}
    f['maxp'].numGlyphs=len(order)+1
    buf=io.BytesIO(); f.save(buf); data=buf.getvalue()
    open(OUT+name+'.ttf','wb').write(data); print(name,len(data), 'upm',upm_f, 'rupee adv',adv)
    return data
reg=make(500,500,'InstrumentSans-Medium')
bold=make(700,600,'InstrumentSans-Bold')
# sanity: reload and check
for nme in ['InstrumentSans-Medium','InstrumentSans-Bold']:
    t=TTFont(OUT+nme+'.ttf'); print(nme, 0x20B9 in t.getBestCmap(), len(t.getGlyphOrder()))
open(ROOT+'/src/lib/pdfFonts.ts','w').write(
 "// Generated from @fontsource/instrument-sans (Latin) with the rupee sign grafted in from Noto Sans, so PDFs can print the ₹ sign.\n// Both fonts are SIL Open Font License 1.1. Loaded only when a PDF is made. Re-create with: python3 scripts/make-pdf-fonts.py\n"
 f"export const REGULAR = '{base64.b64encode(reg).decode()}';\nexport const BOLD = '{base64.b64encode(bold).decode()}';\n")
