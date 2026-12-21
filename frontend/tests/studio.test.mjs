import test from 'node:test';
import assert from 'node:assert/strict';
import { canRender, center, fits, frame, limitZoom, packSizes, parseScreen, presets, readFraming, sizeKey } from '../src/utils/screen.ts';
import { requestParams } from '../src/utils/playground.ts';

const square = { width: 1080, height: 1080 };
const portrait = { width: 1600, height: 2000 };

test('screen parsing and stricter browser canvas limits', () => {
    assert.deepEqual(parseScreen(' 1600X2000 '), portrait);
    for (const s of [null, '0x1', '8x', '1600.5x800', '10x16385', '1x2x3', '-42x300']) assert.equal(parseScreen(s), null);
    for (const p of presets) assert.ok(canRender(p));
    for (const s of ['4096x4096', '20x40', '100x500', '5000x1200']) assert.equal(canRender(parseScreen(s)), false);
});

test('exact 20% crop, endpoints and no upscaling', () => {
    assert.equal(frame(portrait, square).kept, 0.8);
    assert.equal(frame(portrait, square).top, 200);
    assert.equal(frame(portrait, square, { ...center, y: 0 }).top, 0);
    assert.equal(frame(portrait, square, { ...center, y: 100 }).top, 400);
    assert.equal(limitZoom(portrait, square), 148);
    assert.equal(fits(square, portrait), false);
});

test('crop stays within the source, preserves target aspect and never enlarges', () => {
    const source = { width: 4027, height: 3079 };
    for (const target of presets) for (const zoom of [100, 125, 175, 299]) for (const x of [0, 4, 50, 91, 100]) {
        const f = frame(source, target, { x, y: 100 - x, zoom, dim: 0 });
        assert.ok(f.left >= 0 && f.top >= 0 && f.left + f.width <= source.width + 1e-6 && f.top + f.height <= source.height + 1e-6);
        assert.ok(f.width >= target.width - 1e-6 && f.height >= target.height - 1e-6);
        assert.ok(Math.abs(f.width / f.height - target.width / target.height) < 1e-6);
    }
});

test('pack includes custom size once and only resolutions that fit', () => {
    for (const size of [square, { width: 922, height: 1640 }]) {
        const sizes = packSizes(portrait, size);
        assert.equal(sizes[0], size);
        assert.equal(new Set(sizes.map(sizeKey)).size, sizes.length);
        assert.ok(sizes.every(s => fits(portrait, s)));
    }
});

test('share link clamps malformed values and retains zero', () => {
    assert.deepEqual(readFraming(new URLSearchParams('x=0&y=999&zoom=oops&dim=88')), { x: 0, y: 100, zoom: 100, dim: 70 });
});

test('playground preserves exact-fit requests and drops invalid dependent parameters', () => {
    const params = s => Object.fromEntries(requestParams(new URLSearchParams(s)));
    assert.deepEqual(params('screen=1920x1080&maxCrop=0'), { screen: '1920x1080', maxCrop: '0' });
    assert.deepEqual(params('screen=100x200&maxCrop=105'), { screen: '100x200' });
    assert.deepEqual(params('screen=broken&maxCrop=1'), {});
    assert.deepEqual(params('maxCrop=1'), {});
});
