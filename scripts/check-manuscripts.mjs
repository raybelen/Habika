import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ZipReader, ZipWriter, Uint8ArrayReader, Uint8ArrayWriter, TextReader } from '@zip.js/zip.js'
import { Ream } from 'reamkit'

const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const guide = 'Times New Roman 12 pt. Double-spaced. A4 paper. Justified. Margins: 1 inch. Left margin: 1.5 inches.'
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aZkAAAAASUVORK5CYII=', 'base64')

async function sample(text) {
  const zip = new ZipWriter(new Uint8ArrayWriter())
  const add = (path,data) => zip.add(path,new TextReader(data))
  const relationships = (kind,path) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${kind}" Target="${path}"/></Relationships>`
  await add('[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`)
  await add('_rels/.rels',relationships('officeDocument','word/document.xml'))
  await add('word/_rels/document.xml.rels',relationships('image','media/test.png'))
  await zip.add('word/media/test.png',new Uint8ArrayReader(png))
  await add('word/document.xml',`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Introduction</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${text}</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`)
  return Buffer.from(await zip.close())
}

export async function checkManuscripts(page,snapshot) {
  const original = await sample('Capstone body text')
  const rules = await sample(guide)
  let stored = null
  await page.route('**/storage/v1/**',async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = {'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,DELETE,OPTIONS'}
    if (request.method() === 'OPTIONS') return route.fulfill({headers,status:200})
    if (path.includes('/list/')) return route.fulfill({headers,json:stored ? [stored] : []})
    if (request.method() === 'DELETE') {
      const removed = stored
      stored = null
      return route.fulfill({headers,json:[removed]})
    }
    if (request.method() === 'POST') {
      assert.ok(request.postDataBuffer().includes(original))
      stored = {name:path.split('/').pop(),created_at:new Date().toISOString()}
      return route.fulfill({headers,json:{Key:path,Id:'1'}})
    }
    return route.fulfill({headers,body:original,contentType:mime})
  })
  const button = name => page.getByRole('button',{name,exact:true})
  const upload = page.getByLabel('Upload manuscript',{exact:false})
  const guidelines = page.getByLabel('School guidelines')
  const get = async name => {
    const [download] = await Promise.all([page.waitForEvent('download'),button(name).click()])
    return readFile(await download.path())
  }
  await page.locator('summary').filter({hasText:'Manuscripts'}).click()
  await upload.setInputFiles({name:'bad.docx',mimeType:mime,buffer:Buffer.from('invalid')})
  await page.getByText(/Couldn’t upload/).waitFor()
  await upload.setInputFiles({name:'Draft.docx',mimeType:mime,buffer:original})
  await page.getByText(/Original saved/).waitFor()
  await page.reload({waitUntil:'networkidle'})
  await page.locator('summary').filter({hasText:'Manuscripts'}).click()
  await button('Preview text').click()
  await page.getByRole('region',{name:'Manuscript text preview'}).filter({hasText:'Capstone body text'}).waitFor()
  await button('Close preview').click()
  assert.deepEqual(await get('Download original'),original)
  const manual = button('Enter rules manually')
  const popup = page.getByRole('dialog',{name:'Manual formatting'})
  await manual.click()
  await popup.getByRole('combobox',{name:'Font'}).selectOption('Arial')
  await page.keyboard.press('Escape')
  await popup.waitFor({state:'hidden'})
  assert.ok(await manual.evaluate(el => document.activeElement === el))
  await page.setViewportSize({width:320,height:640})
  await manual.click()
  assert.equal(await popup.getByRole('combobox',{name:'Font'}).inputValue(),'Arial')
  assert.ok(await popup.evaluate(el => el.scrollWidth <= el.clientWidth && el.matches(':modal')))
  await popup.getByRole('checkbox').check()
  assert.ok((await get('Download DOCX')).length > 0)
  await button('Close formatting').click()
  await popup.waitFor({state:'hidden'})
  await page.setViewportSize({width:1280,height:800})
  await guidelines.setInputFiles({name:'Guide.docx',mimeType:mime,buffer:rules})
  const detected = page.getByRole('dialog',{name:'Review detected rules'})
  await detected.getByText(/Conflicting values/).waitFor()
  assert.equal(await page.getByRole('combobox',{name:'Font'}).inputValue(),'Times New Roman')
  assert.equal(await page.getByRole('spinbutton',{name:/left/i}).inputValue(),'')
  await page.getByRole('spinbutton',{name:/left/i}).fill('1.5')
  await page.keyboard.press('Escape')
  await detected.waitFor({state:'hidden'})
  await guidelines.setInputFiles({name:'Unreadable.docx',mimeType:mime,buffer:Buffer.from('invalid')})
  await page.getByRole('alert').filter({hasText:'current rules are unchanged'}).waitFor()
  await button('Review detected rules').click()
  await detected.getByText(/Guide.docx/).waitFor()
  assert.equal(await detected.getByRole('spinbutton',{name:/left/i}).inputValue(),'1.5')
  assert.ok(await button('Download DOCX').isDisabled())
  await page.getByLabel(/reviewed these rules/).check()
  for (const width of [320,768,1280]) {
    await page.setViewportSize({width,height:800})
    assert.ok(await detected.evaluate(el => el.matches(':modal') && el.scrollWidth <= el.clientWidth))
    await snapshot(page,'manuscript-'+width)
  }
  const copy = await get('Download DOCX')
  const zip = new ZipReader(new Uint8ArrayReader(copy))
  const entries = await zip.getEntries()
  const part = async name => Buffer.from(await entries.find(e=>e.filename===name).getData(new Uint8ArrayWriter()))
  const xml = (await part('word/document.xml')).toString()
  assert.deepEqual(await part('word/media/test.png'),png)
  await zip.close()
  for (const token of ['Capstone body text','w:b','w:line="480"','w:left="2160"','w:top="1440"','w:val="both"','11906','Times New Roman','w:val="24"']) assert.ok(xml.includes(token),token)
  assert.ok(!xml.split('</w:p>')[0].includes('w:rFonts'))
  const pdf = await get('Export PDF')
  assert.ok(pdf.toString('ascii',0,5)==='%PDF-')
  assert.match(Buffer.from(await Ream.parse(pdf).convert('md')).toString(),/Capstone body text/)
  await button('Close formatting').click()
  const fonts = {regular:await readFile('public/pdf-fonts/Tinos-400Regular.ttf')}
  const pdfGuide = await Ream.parse(rules).convert('pdf',{fonts})
  await guidelines.setInputFiles({name:'Guide.pdf',mimeType:'application/pdf',buffer:Buffer.from(pdfGuide)})
  await detected.getByText(/Guide.pdf/).waitFor()
  assert.equal(await page.getByRole('combobox',{name:'Font'}).inputValue(),'Times New Roman')
  assert.ok(await button('Export PDF').isDisabled())
  await button('Close formatting').click()
  await button('Remove').click()
  await button('Confirm removal').click()
  await page.getByText('Draft removed.').waitFor()
  assert.equal(stored,null)
  await page.locator('summary').filter({hasText:'Manuscripts'}).click()
}
