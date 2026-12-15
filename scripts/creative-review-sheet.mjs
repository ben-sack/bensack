import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { worldBrowser } from './world-browser-session.mjs'

// Contact sheets of actual implementation screenshots, not concept artwork.
const root = resolve(process.env.WORLD_ARTIFACT_DIR || '.screenshots/world-preview', 'creative-refinement')
const files = readdirSync(root)
const stills = files.filter(n => n.startsWith('still-') && n.endsWith('.png'))
const sequence = files.filter(n => /^afternoon-(\d+|final)\.png$/.test(n)).filter((n, i) => i % 2 === 0 || n.includes('final'))
const terrain = files.filter(n => /^low-rock-\d+\.png$/.test(n))
const image = name => 'data:image/png;base64,' + readFileSync(join(root, name)).toString('base64')
const b = await worldBrowser({ width: 1440, height: 1900 })
try {
  for (const [name, list, crop] of [['stills', stills, false], ['sequence', sequence, true], ['terrain', terrain, true]]) {
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 100 + Math.ceil(list.length / 3) * (crop ? 228 : 318), deviceScaleFactor: 1, mobile: false })
    const html = `<!doctype html><meta charset="utf-8"><style>body{font:12px system-ui;background:#fafafa;color:#555;margin:24px}section{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}figure{margin:0;min-width:0}figure div{overflow:hidden;position:relative;height:${crop ? '180' : '270'}px;background:#f3f3f3}img{${crop ? 'position:absolute;width:1440px;left:calc(50% - 720px);top:-490px' : 'width:100%;height:100%;object-fit:contain'}}figcaption{padding:8px}</style><h1>${name} — implementation captures</h1><section>${list.map(n => `<figure><div><img src="${image(n)}"></div><figcaption>${n}</figcaption></figure>`).join('')}</section>`
    const { frameTree } = await b.command('Page.getFrameTree')
    await b.command('Page.setDocumentContent', { frameId: frameTree.frame.id, html })
    await b.waitFor(`[...document.images].every(i=>i.complete&&i.naturalWidth>0)`)
    await b.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    await b.screenshot(join(root, `${name}-contact-sheet.png`))
    // Relative original images keep a lightweight full-resolution review page.
    writeFileSync(join(root, `${name}-review.html`), html.replace(/data:image\/png;base64,[^"]+/g, () => list.shift()))
  }
} finally { await b.close() }
