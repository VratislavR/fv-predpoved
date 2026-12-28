import { powerChart, priceChart, yearChart, dayTiles, yearTiles, hourRows, weekRows, yearRows, dateLabel, num, PRICE_NOTE, SUNNY_NOTE } from './view.js';

const load = src => new Promise((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => { s.remove(); fail(new Error('Nepodarilo sa načítať knižnicu PDF.')); } });
  document.head.append(s);
});

const table = (rows, boldLast) => ({
  table: {
    headerRows: 1, dontBreakRows: true, widths: ['auto', ...rows[0].slice(1).map(() => '*')],
    body: rows.map((r, i) => r.map((text, j) => ({ text, alignment: j ? 'right' : 'left', bold: !i || (boldLast && i === rows.length - 1) }))),
  },
  layout: 'lightHorizontalLines', fontSize: 8, margin: [0, 4, 0, 10],
});
const tiles = list => ({
  table: { widths: ['*', '*', '*', '*'], body: Array.from({ length: Math.ceil(list.length / 4) }, (_, r) => Array.from({ length: 4 }, (_, c) => {
    const t = list[r * 4 + c];
    return t ? { stack: [{ text: t[0], fontSize: 8, color: '#5f5f5f' }, { text: t[1], bold: true, fontSize: 11 }] } : '';
  })) },
  layout: 'noBorders', margin: [0, 6, 0, 8],
});
const plant = p => ({
  margin: [0, 2, 0, 4], fontSize: 9,
  text: `Poloha: ${p.name ? p.name + ', ' : ''}${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}\nElektráreň: ${num(p.kwp, 2)} kWp, sklon ${num(p.tilt, 1)}°, natočenie ${num(p.az, 1)}° (180° = juh), straty ${num(p.loss, 1)} %, menič ${p.ac ? num(p.ac, 2) + ' kW' : 'bez obmedzenia'}`,
});
const h = text => ({ text, bold: true, fontSize: 11, margin: [0, 8, 0, 2], headlineLevel: 1 });
const note = text => ({ text, fontSize: 8, color: '#5f5f5f', margin: [0, 2, 0, 4] });

async function save(title, content, file) {
  if (!window.pdfMake) await load('vendor/pdfmake.min.js');
  if (!window.pdfMake.vfs) await load('vendor/vfs_fonts.js');
  const made = new Date().toLocaleString('sk-SK');
  await new Promise((ok, fail) => {
    // pdfmake chybu pri generovaní inak len vypíše do konzoly
    const timer = setTimeout(() => fail(new Error('PDF sa nepodarilo vytvoriť.')), 60000);
    window.pdfMake.createPdf({
      info: { title }, pageSize: 'A4', pageMargins: [36, 36, 36, 40], defaultStyle: { font: 'Roboto', fontSize: 9 },
      pageBreakBefore: (node, following) => node.headlineLevel === 1 && !following.length,
      footer: (page, pages) => ({ margin: [36, 8], fontSize: 7, color: '#5f5f5f', columns: [`Vytvorené ${made}. Počasie: Open-Meteo.com (CC BY 4.0). Ceny: OKTE, a.s.`, { text: `${page} / ${pages}`, alignment: 'right', width: 40 }] }),
      content: [{ text: title, fontSize: 17, bold: true }, ...content],
    }).download(file, () => { clearTimeout(timer); ok(); });
  });
}

export const dayPdf = (day, days, p) => save(`Predpoveď výroby FV: ${dateLabel(day.date)}`, [
  plant(p), tiles(dayTiles(day, p)),
  h('Výkon elektrárne (kW)'), { svg: powerChart(day, 520) },
  ...(day.avgPrice == null ? [note(PRICE_NOTE)] : [h('Spotová cena OKTE (€/MWh)'), { svg: priceChart(day, 520) }]),
  { ...h('Hodinový priebeh'), pageBreak: 'before' }, table(hourRows(day)),
  h('Najbližších 7 dní'), table(weekRows(days)),
  note('Výroba je počítaná po 15 minútach a rovnako ocenená 15-minútovou cenou denného trhu OKTE bez DPH a poplatkov. Teoretický odhad bez tienenia, snehu a porúch. Presnosť predpovede klesá s každým ďalším dňom.'),
], `fv-predpoved-${day.date}.pdf`);

export const yearPdf = (year, p) => save('Ročná výroba FV po mesiacoch', [
  plant(p), tiles(yearTiles(year, p)),
  h('Výroba (kWh za mesiac)'), { svg: yearChart(year, 520) },
  table(yearRows(year), true),
  note(`Typický rok = priemer rokov ${year.from} – ${year.to} z archívu počasia ERA5. Stĺpec „± medzi rokmi“ je smerodajná odchýlka. ${SUNNY_NOTE}`),
  note('Teoretický odhad bez tienenia, snehu a porúch. ERA5 má bunky približne 25 km, v horských dolinách preto môže výrobu nadhodnotiť.'),
], `fv-rok-${year.from}-${year.to}.pdf`);
