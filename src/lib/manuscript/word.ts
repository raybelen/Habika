import { BlobReader, BlobWriter, ZipReader, ZipWriter } from '@zip.js/zip.js'
import { sides, type Rules } from './rules'

export const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const main = 'word/document.xml'
const MiB = 1024 * 1024
const tags = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS(ns,tag))
const child = (node: Element, tag: string) => Array.from(node.children).find(e => e.localName === tag && e.namespaceURI === ns)

async function read(file: Blob, keep: boolean) {
  const reader = new ZipReader(new BlobReader(file), {useWebWorkers:false})
  const parts = new Map<string, Blob>()
  const names = new Set<string>()
  let total = 0
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      const name = entry.filename
      if (names.size >= 1200 || entry.encrypted || names.has(name) || /(^\/|\\|\.\.\/|vbaProject|_xmlsignatures)/i.test(name)) throw Error()
      names.add(name)
      if (entry.directory) continue
      total += entry.uncompressedSize
      if (total > 50 * MiB || (name === main && entry.uncompressedSize > 8 * MiB)) throw Error()
      if (!keep && name !== main && name !== '[Content_Types].xml') continue
      const blob = await entry.getData(new BlobWriter(), {checkSignature:true, onprogress(n) {
        if (n > entry.uncompressedSize) throw Error()
      }})
      if (blob.size !== entry.uncompressedSize) throw Error()
      parts.set(name,blob)
    }
  } finally { await reader.close() }
  const types = await parts.get('[Content_Types].xml')?.text()
  const xml = await parts.get(main)?.text()
  if (!types?.includes('wordprocessingml.document.main+xml') || !xml || /<!DOCTYPE/i.test(xml)) throw Error()
  const doc = new DOMParser().parseFromString(xml,'application/xml')
  if (doc.documentElement.namespaceURI !== ns || !tags(doc,'body').length) throw Error()
  return {doc,parts}
}

export async function extractWord(file: Blob) {
  const {doc} = await read(file,false)
  return tags(doc,'p').map(p => tags(p,'t').map(t => t.textContent).join('')).join('\n')
}

// Insert missing Word properties ahead of their schema successors.
function ensure(parent: Element, name: string, before: string) {
  const existing = child(parent,name)
  if (existing) return existing
  const node = parent.ownerDocument.createElementNS(ns,'w:'+name)
  const next = Array.from(parent.children).find(e => before === '*' || before.split(' ').includes(e.localName))
  return parent.insertBefore(node,next ?? null)
}
function set(node: Element, key: string, val: string | number) {
  node.setAttributeNS(ns,'w:'+key,String(val))
}

export async function formatWord(file: Blob, rules: Rules) {
  const {doc,parts} = await read(file,true)
  const body = tags(doc,'body')[0]
  for (const p of Array.from(body.children).filter(e => e.localName === 'p')) {
    const old = child(p,'pPr')
    const style = old && child(old,'pStyle')?.getAttributeNS(ns,'val')
    if ((style && !/^(Normal|BodyText\d*|FirstParagraph|TextBody)$/i.test(style)) ||
      (old && (child(old,'numPr') || child(old,'outlineLvl'))) || !tags(p,'t').length) continue
    if (rules.spacing || rules.alignment) {
      const props = ensure(p,'pPr','*')
      if (rules.spacing) {
        const spacing = ensure(props,'spacing','ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange')
        set(spacing,'line',Math.round(Number(rules.spacing)*240))
        set(spacing,'lineRule','auto')
      }
      if (rules.alignment) set(ensure(props,'jc','textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'),'val',
        rules.alignment === 'Justified' ? 'both' : rules.alignment.toLowerCase())
    }
    if (!rules.font && !rules.size) continue
    for (const run of tags(p,'r')) {
      if (!child(run,'t')) continue
      const props = ensure(run,'rPr','*')
      if (rules.font) {
        const fonts = ensure(props,'rFonts','*')
        const style = child(props,'rStyle')
        if (style) style.after(fonts)
        for (const key of ['ascii','hAnsi','eastAsia','cs']) {
          fonts.removeAttributeNS(ns,key === 'cs' ? 'cstheme' : key+'Theme')
          set(fonts,key,rules.font)
        }
      }
      if (rules.size) {
        const next = 'highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange'
        set(ensure(props,'sz','szCs '+next),'val',Number(rules.size)*2)
        set(ensure(props,'szCs',next),'val',Number(rules.size)*2)
      }
    }
  }
  if (rules.paper || sides.some(s => rules[s])) {
    ensure(body,'sectPr','')
    for (const section of tags(doc,'sectPr')) {
      const next = 'paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange'
      if (rules.paper) {
        const pg = ensure(section,'pgSz','pgMar '+next)
        const dims = rules.paper === 'A4' ? [11906,16838] : [12240,rules.paper === 'Legal' ? 20160 : 15840]
        if (pg.getAttributeNS(ns,'orient') === 'landscape') dims.reverse()
        set(pg,'w',dims[0])
        set(pg,'h',dims[1])
        pg.removeAttributeNS(ns,'code')
      }
      if (sides.some(s => rules[s])) {
        const margins = ensure(section,'pgMar',next)
        for (const side of sides) {
          if (rules[side]) set(margins,side,Math.round(Number(rules[side])*1440))
          else if (!margins.hasAttributeNS(ns,side)) set(margins,side,1440)
        }
        for (const key of ['header','footer','gutter']) if (!margins.hasAttributeNS(ns,key)) set(margins,key,key === 'gutter'?0:720)
      }
    }
  }
  parts.set(main,new Blob([new XMLSerializer().serializeToString(doc)]))
  const writer = new ZipWriter(new BlobWriter(mime),{useWebWorkers:false})
  for (const [name,part] of parts) await writer.add(name,new BlobReader(part))
  return writer.close()
}
