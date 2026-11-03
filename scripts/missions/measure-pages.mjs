// Measures how many booklet pages every library mission needs (see docs/architecture/mission-generator.md, "Shortened texts").
// Needs the dev server (`npm run dev`, http://localhost:5173) and a TEMPORARY playwright install (not a dependency of the repo):
//   npm i --no-save playwright && node scripts/missions/measure-pages.mjs out.json [id,id,...]
// Per mission: rows = .mission-page-row count, cont = text continuation pages (the thing to keep at 0), mapPage = 1 when the
// map sits on its own page, sum = total px of the measured text blocks (two columns hold ~1880 px on A4: keep it <= ~1800).
import { chromium } from 'playwright';
import fs from 'fs';
const dir = process.argv[2] || 'pages.json';
const only = process.argv[3] ? process.argv[3].split(',') : null;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } });
page.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => window.__campaignStore);
const allIds = await page.evaluate(async () => {
  const lib = await import('/src/data/missionLibrary/loadLibrary.ts');
  return (await lib.loadMissionLibrary()).map((m) => m.id);
});
const ids = only ?? allIds;
console.log('total', allIds.length);
const res = [];
const CH = 25;
for (let i = 0; i < ids.length; i += CH) {
  const chunk = ids.slice(i, i + CH);
  await page.evaluate(async (chunk) => {
    const f = await import('/src/data/factories.ts');
    const lib = await import('/src/data/missionLibrary/loadLibrary.ts');
    const sel = await import('/src/generator/librarySelector.ts');
    const all = await lib.loadMissionLibrary();
    const camp = f.createCampaign({ title: 'm' });
    for (const id of chunk) { const lm = all.find((x) => x.id === id); camp.missions.push(sel.libraryMissionToMission(lm)); }
    window.__campaignStore.getState().loadCampaign(camp);
    window.__ids = chunk; window.__mids = camp.missions.map((m) => m.id);
  }, chunk);
  await page.waitForTimeout(2500 + chunk.length * 120);
  const r = await page.evaluate(() => {
    const out = [];
    window.__mids.forEach((mid, k) => {
      const rows = [...document.querySelectorAll('.mission-page-row')].filter((r) => r.dataset.missionId === mid);
      const cont = rows.filter((r) => r.dataset.textPage).length;
      const mapPage = rows.filter((r) => r.dataset.mapPage !== undefined && !r.dataset.textPage && !r.dataset.mapId).length;
      const first = rows[0];
      const nat = first?.querySelector('[data-flow-natural]');
      const pg = first?.querySelector('.page');
      const main = first?.querySelector('.page main') || first?.querySelector('main');
      const blocks=[...(first?.querySelectorAll('[data-flow-stack] .flow-block')||[])].map(b=>b.getBoundingClientRect().height);const mainEl=first?.querySelector('main');const cs=mainEl?getComputedStyle(mainEl):null;
      out.push({ blocks: blocks.map(Math.round), sum: Math.round(blocks.reduce((a,b)=>a+b,0)), pad: cs?[cs.paddingTop,cs.paddingBottom]:null, id: window.__ids[k], rows: rows.length, cont, mapPage, nat: nat ? Math.round(nat.getBoundingClientRect().height) : null, page: pg ? Math.round(pg.getBoundingClientRect().height) : null });
    });
    return out;
  });
  res.push(...r);
  console.log(i + chunk.length, '/', ids.length);
}
fs.writeFileSync(dir, JSON.stringify(res, null, 1));
console.log('overflowing (continuation pages):', res.filter((r) => r.cont > 0).map((r) => r.id).join(' ') || 'none');
await browser.close();
