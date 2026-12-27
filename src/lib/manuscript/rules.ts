export const options = {
  font: ['Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Verdana', 'Garamond'],
  size: ['9','10','10.5','11','11.5','12','13','14','16'],
  spacing: ['1','1.15','1.5','2'],
  alignment: ['Justified','Left','Center','Right'],
  paper: ['A4','Letter','Legal'],
}
export const sides = ['top','bottom','left','right'] as const
export const blank = { font:'', size:'', spacing:'', alignment:'', paper:'', top:'', bottom:'', left:'', right:'' }
export type Rules = typeof blank
export type Key = keyof Rules

// Keep an excerpt behind every suggestion. Conflicting values need a manual decision.
export function detect(text: string) {
  const matches = new Map<Key, Map<string,string>>()
  const rules = {...blank}
  for (const raw of text.slice(0, 300000).split(/[\n;]+|(?<=[.!?])\s+/)) {
    const line = raw.replace(/[*_#|]/g,' ').replace(/\s+/g,' ').trim().slice(0,500)
    if (!line || /\b(?:example|do not|avoid|not allowed)\b/i.test(line)) continue
    const add = (key: Key, value: string) => {
      if (!matches.has(key)) matches.set(key,new Map())
      matches.get(key)!.set(value,line)
    }
    if (!/\b(heading|title|caption|footnote|bibliography|reference|quotation)s?\b/i.test(line)) {
      for (const font of options.font) if (line.toLowerCase().includes(font.toLowerCase())) add('font',font)
      const sizes = line.matchAll(/\b(\d{1,2}(?:\.5)?)\s*[- ]?(?:pts?|points?)\b|(?:font\s*size|size)\s*[:=-]?\s*(\d{1,2}(?:\.5)?)\b/gi)
      for (const size of sizes) if (options.size.includes(size[1] || size[2])) add('size',size[1] || size[2])
      if (/\bdouble[- ]?(?:spac|line)|spacing\s*[:=-]?\s*double/i.test(line)) add('spacing','2')
      if (/\bsingle[- ]?(?:spac|line)|spacing\s*[:=-]?\s*single/i.test(line)) add('spacing','1')
      const spacing = line.match(/\b(1\.15|1\.5|1|2)(?:\.0)?[- ]*(?:line|spac)|spacing\s*[:=-]?\s*(1\.15|1\.5|1|2)(?:\.0)?\b/i)
      if (spacing) add('spacing',spacing[1] || spacing[2])
      if (/\bjustif(?:y|ied|ication)\b/i.test(line)) add('alignment','Justified')
      for (const word of ['Left','Right','Center']) {
        if (new RegExp(word+'[- ]align|align(?:ment|ed)? *[:=-]? *'+word,'i').test(line)) add('alignment',word)
      }
    }
    if (/\ba-?4\b/i.test(line)) add('paper','A4')
    if (/\b(?:letter|legal)\b/i.test(line) && /paper|size|page/i.test(line)) add('paper',/legal/i.test(line)?'Legal':'Letter')
    if (!/margin|top|bottom|left|right/i.test(line)) continue
    for (const part of line.split(/,\s*(?=(?:top|bottom|left|right)\s*[:=-]?\s*\d)/i)) {
      const measures = [...part.matchAll(/(\d*\.\d+|\d+)\s*[- ]?(inches|inch|in\b|["”″]|cm|mm)/gi)]
      if (measures.length !== 1) continue
      const [,n,u] = measures[0]
      const inches = Math.round(Number(n) / ({cm:2.54,mm:25.4}[u.toLowerCase()] ?? 1) * 100) / 100
      if (inches < 0.25 || inches > 3) continue
      const named = sides.filter(side => new RegExp('\\b'+side+'\\b','i').test(part))
      if (!named.length && !/margin/i.test(part)) continue
      for (const side of named.length ? named : sides) add(side,String(inches))
    }
  }
  for (const [key,values] of matches) if (values.size === 1) rules[key] = [...values.keys()][0]
  return {rules, matches}
}
