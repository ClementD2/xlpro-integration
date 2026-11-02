import { chromium } from "playwright-core";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const symbol = await readFile(path.join(root, "preview", "assets", "integration-symbol.svg"), "utf8");
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const pngs = [];
  for (const size of [16, 32, 48, 256]) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:white"><img width="${size}" height="${size}" src="data:image/svg+xml;base64,${Buffer.from(symbol).toString("base64")}"></body></html>`);
    await page.locator("img").evaluate(image => image.decode());
    pngs.push(await page.screenshot({ type: "png" }));
    await page.close();
  }
  const directorySize = 6 + pngs.length * 16;
  const directory = Buffer.alloc(directorySize);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(pngs.length, 4);
  let offset = directorySize;
  for (const [index, size] of [16, 32, 48, 256].entries()) {
    const position = 6 + index * 16;
    directory.writeUInt8(size === 256 ? 0 : size, position);
    directory.writeUInt8(size === 256 ? 0 : size, position + 1);
    directory.writeUInt16LE(1, position + 4);
    directory.writeUInt16LE(32, position + 6);
    directory.writeUInt32LE(pngs[index].length, position + 8);
    directory.writeUInt32LE(offset, position + 12);
    offset += pngs[index].length;
  }
  await mkdir(path.join(root, "desktop", "assets"), { recursive: true });
  await writeFile(path.join(root, "preview", "assets", "integration-icon.png"), pngs.at(-1));
  await writeFile(path.join(root, "desktop", "assets", "integration.ico"), Buffer.concat([directory, ...pngs]));
  console.log("Generated Windows 16/32/48/256 icons and native window PNG from the dedicated XL symbol.");
} finally {
  await browser.close();
}
