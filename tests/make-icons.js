// icons/*.svg를 크롬이 받는 PNG로 바꾼다. 그림을 고친 뒤 실행: node tests/make-icons.js
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const path = (name) => new URL(`../extension/icons/${name}`, import.meta.url);
const browser = await chromium.launch({ channel: 'chromium' });
for (const [size, source] of [[16, 'icon-small.svg'], [32, 'icon-small.svg'], [48, 'icon.svg'], [128, 'icon.svg']]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${readFileSync(path(source), 'utf8')}`);
  await page.screenshot({ path: path(`${size}.png`).pathname, omitBackground: true });
}
await browser.close();
