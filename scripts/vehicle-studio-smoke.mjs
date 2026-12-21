// Run with node scripts/vehicle-studio-smoke.mjs after installing Playwright Chromium.
// Uses the same static HTML as GitHub Pages. No app server or account required.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { chromium } from 'playwright';

const url = 'https://studio.test/low-building-studio.html?mode=car';
const html = await readFile(new URL('../public/low-building-studio.html', import.meta.url));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: html }));
  if (process.env.STUDIO_TEST_ASSETS) {
    // Optional flat cache of the CDN files, for disconnected test runners.
    await page.route(/^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, route => {
      const file = basename(new URL(route.request().url()).pathname);
      return route.fulfill({
        path: join(process.env.STUDIO_TEST_ASSETS, file),
        headers: { 'Access-Control-Allow-Origin': '*' },
        ...(file === 'css2' && { contentType: 'text/css' }),
      });
    });
  }
  async function download(id) {
    const waiting = page.waitForEvent('download');
    await page.locator('#' + id).evaluate(el => el.click());
    const download = await waiting;
    return readFile(await download.path());
  }
  async function loadProject(buffer) {
    await page.locator('#resetBtn').evaluate(el => el.click());
    await page.setInputFiles('#projectInput', { name: 'car.json', mimeType: 'application/json', buffer });
    await page.waitForFunction(() => document.querySelector('#projectHint').textContent.startsWith('Projekt geöffnet'));
  }
  function inspectGlb(bytes, imageCount) {
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
    const wheels = gltf.nodes.filter(node => node.name?.startsWith('Wheel_'));
    assert.equal(wheels.length, 4);
    assert.ok(wheels.every(wheel => wheel.children.length && (wheel.translation?.[1] ?? wheel.matrix[13]) > 0));
    assert.equal(gltf.images.length, imageCount);
    assert.ok(gltf.images.every(image => Number.isInteger(image.bufferView)));
    return gltf;
  }
  await page.goto(url);
  assert.equal(await page.inputValue('#assetMode'), 'car');
  await page.click('#demoCar');
  await page.waitForFunction(() => !document.querySelector('#glbBtn').disabled);
  assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const demo = inspectGlb(await download('glbBtn'), 3);
  assert.equal(demo.nodes.filter(node => node.name === 'Rim_Photo').length, 4);
  const body = demo.meshes[demo.nodes.find(node => node.name === 'Car_Body').mesh];
  assert.ok(body.primitives.every(primitive => Number.isInteger(primitive.indices)));
  const vertices = demo.accessors[body.primitives[0].attributes.POSITION].count;
  assert.ok(vertices < body.primitives.reduce((sum, p) => sum + demo.accessors[p.indices].count, 0) / 2);
  const project = await download('jsonBtn');
  await loadProject(project);
  const restored = inspectGlb(await download('glbBtn'), 3);
  assert.deepEqual(restored.nodes, demo.nodes);
  assert.deepEqual(restored.accessors, demo.accessors);
  // Editing one axle on mobile must preserve the other one, also after reloading.
  async function setRearPosition() {
    await page.locator('#rearPosition').evaluate(el => {
      el.value = '16.5';
      el.dispatchEvent(new Event('input'));
    });
  }
  await page.click('#alignWheels');
  assert.ok(await page.locator('#axleDialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  const previous = await page.inputValue('#rearPosition');
  const front = await page.inputValue('#frontPosition');
  await setRearPosition();
  await page.click('#axleCancel');
  assert.ok(await page.isChecked('#wheelAuto'));
  await page.click('#alignWheels');
  assert.equal(await page.inputValue('#rearPosition'), previous);
  await setRearPosition();
  await page.click('#axleApply');
  assert.equal(await page.isChecked('#wheelAuto'), false);
  const adjusted = await download('jsonBtn');
  const { axlePositions, settings } = JSON.parse(adjusted);
  assert.ok(Math.abs(axlePositions[0] / settings.depth + .5 - .165) < 1e-6);
  assert.ok(Math.abs(axlePositions[1] / settings.depth + .5 - front / 100) < 1e-6);
  await loadProject(adjusted);
  const manual = inspectGlb(await download('quickGlb'), 3);
  assert.ok(Math.abs(manual.nodes.find(n => n.name === 'Wheel_L_Rear').matrix[14] - axlePositions[0]) < 1e-5);
  await page.click('#alignWheels');
  assert.equal(await page.inputValue('#rearPosition'), '16.5');
  await page.click('#axleAuto');
  assert.ok(await page.isChecked('#wheelAuto'));
  assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
  await page.locator('#remove-front').evaluate(el => el.click());
  for (const quality of ['16', '24', '36', '48']) {
    await page.selectOption('#hullQuality', quality);
    await page.click('#generateCar');
    assert.ok(await page.isEnabled('#glbBtn'));
    assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
  }
  await loadProject(await download('jsonBtn'));
  inspectGlb(await download('glbBtn'), 3);
  // Restore a V37 project without changing its manually set dimensions.
  const legacy = JSON.parse(project);
  legacy.version = 37;
  legacy.settings.height = '1.7';
  delete legacy.settings.carProportions;
  delete legacy.settings.carEndDetails;
  await loadProject(Buffer.from(JSON.stringify(legacy)));
  assert.equal(await page.inputValue('#height'), '1.7');
  assert.equal(await page.isChecked('#carEndDetails'), false);
  assert.equal(await page.isChecked('#wheelPhoto'), false);
  const old = inspectGlb(await download('glbBtn'), 2);
  assert.ok(!old.nodes.some(node => node.name === 'Rim_Photo'));
  await loadProject(project);
  for (const [kind, low, high] of [['coupe', 1.15, 1.4], ['compact', 1.5, 1.8], ['van', 2, 2.4]]) {
    await page.locator('#resetBtn').evaluate(el => el.click());
    await page.click(`[data-demo="${kind}"]`);
    await page.waitForFunction(() => !document.querySelector('#glbBtn').disabled);
    assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
    const height = Number(await page.inputValue('#height'));
    assert.ok(height >= low && height <= high);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const exported = JSON.parse(await download('jsonBtn'));
    const glb = inspectGlb(await download('glbBtn'), 3);
    const rearWheel = glb.nodes.find(node => node.name === 'Wheel_L_Rear');
    assert.ok(Math.abs(exported.wheelRadius - rearWheel.matrix[13]) < 0.0001);
    assert.ok(Math.abs(exported.axlePositions[0] - rearWheel.matrix[14]) < 0.0001);
  }
  // A solid white background previously produced a rectangular box.
  const opaque = await page.evaluate(async data => {
    const img = new Image();
    img.src = data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL().split(',')[1];
  }, JSON.parse(project).faces.left.dataUrl);
  await page.locator('#resetBtn').evaluate(el => el.click());
  await page.setInputFiles('#quickFile', { name: 'left.png', mimeType: 'image/png', buffer: Buffer.from(opaque, 'base64') });
  await page.waitForFunction(() => !document.querySelector('#glbBtn').disabled);
  assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
  assert.ok(await page.isVisible('#remove-left'));
  // A connected ground shadow can hide both contacts. Put it behind the
  // mirrored side view and exercise the right-side quick import as well.
  const shaded = await page.evaluate(async data => {
    const img = new Image();
    img.src = data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eeeeee';
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.translate(img.width, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = '#bababa';
    ctx.beginPath();
    ctx.ellipse(img.width / 2, img.height * .64, img.width * .42, img.height * .018, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/jpeg', .92).split(',')[1];
  }, JSON.parse(project).faces.left.dataUrl);
  await page.locator('#resetBtn').evaluate(el => el.click());
  await page.selectOption('#sideDirection', 'right');
  await page.setInputFiles('#quickFile', { name: 'right.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(shaded, 'base64') });
  await page.waitForFunction(() => !document.querySelector('#glbBtn').disabled);
  assert.match(await page.innerText('#wheelResult'), /Räder erkannt/);
  assert.ok(await page.isVisible('#remove-right'));
  await page.selectOption('#assetMode', 'prop');
  assert.ok(await page.isDisabled('#analyzeBtn'));
  assert.deepEqual(errors, []);
  console.log('Vehicle studio passed — mobile, four demos, indexed GLB, wheel alignment, JSON, four quality levels and shadows.');
} finally {
  await browser.close();
}
