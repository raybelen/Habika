import { Ream } from 'reamkit'

export async function extractPdf(file: Blob) {
  const doc = Ream.parse(new Uint8Array(await file.arrayBuffer()))
  if (doc.format !== 'pdf') throw Error()
  return new TextDecoder().decode(await doc.convert('md'))
}

export async function exportPdf(file: Blob, font: string) {
  const family = ['Arial','Calibri','Verdana'].includes(font) ? 'Arimo' : 'Tinos'
  const [regular,italic,bold,boldItalic] = await Promise.all(
    ['400Regular','400Regular_Italic','700Bold','700Bold_Italic'].map(async face => {
      const res = await fetch('/pdf-fonts/'+family+'-'+face+'.ttf')
      if (!res.ok) throw Error()
      return new Uint8Array(await res.arrayBuffer())
    })
  )
  const doc = Ream.parse(new Uint8Array(await file.arrayBuffer()))
  const bytes = await doc.convert('pdf',{fonts:{regular,italic,bold,boldItalic}})
  return new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
}
