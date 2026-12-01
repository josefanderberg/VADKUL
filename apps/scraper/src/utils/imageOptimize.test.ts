import { describe, expect, it } from 'vitest';
import zlib from 'zlib';
import { makeCoverThumb } from './imageOptimize';

// sips finns bara på macOS (MacBooken + minin, där scrapern kör). CI kör
// ubuntu, där makeCoverThumb alltid ger null - det testas för sig.
const onMac = process.platform === 'darwin';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
}
/** En RGBA-PNG med en färgtoning, så JPEG-kodaren har något att packa. */
function png(width: number, height: number, alpha = 255): Buffer {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; ihdr[9] = 6; // 8 bitar, RGBA
    const rows: number[] = [];
    for (let y = 0; y < height; y++) {
        rows.push(0);
        for (let x = 0; x < width; x++) rows.push((x * 255) / width, (y * 255) / height, 128, alpha);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(Buffer.from(rows))),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
/** Bredd och höjd ur JPEG:ens SOF-markör. */
function jpegSize(buf: Buffer): { width: number; height: number } | null {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i < buf.length) {
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xc3) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        i += 2 + len;
    }
    return null;
}

describe.skipIf(!onMac)('makeCoverThumb (sips)', () => {
    it('liggande bild blir en 96x96-JPEG på några kB', () => {
        const thumb = makeCoverThumb(png(900, 500))!;
        expect(thumb).not.toBeNull();
        expect(jpegSize(thumb)).toEqual({ width: 96, height: 96 });
        expect(thumb.length).toBeLessThan(8_000);
    });

    it('stående affisch blir också en kvadrat', () => {
        expect(jpegSize(makeCoverThumb(png(400, 1200))!)).toEqual({ width: 96, height: 96 });
    });

    it('liten bild förstoras inte, den beskärs bara till en kvadrat', () => {
        expect(jpegSize(makeCoverThumb(png(60, 40))!)).toEqual({ width: 40, height: 40 });
    });

    it('genomskinlig bild blir en JPEG (sips lägger den på vitt)', () => {
        expect(jpegSize(makeCoverThumb(png(300, 300, 0))!)).toEqual({ width: 96, height: 96 });
    });

    it('trasiga bytes ger null', () => {
        expect(makeCoverThumb(Buffer.from('<html>inte en bild</html>'))).toBeNull();
    });
});

describe.skipIf(onMac)('makeCoverThumb utan sips', () => {
    it('ger null, då visar klienterna originalet', () => {
        expect(makeCoverThumb(png(300, 300))).toBeNull();
    });
});
