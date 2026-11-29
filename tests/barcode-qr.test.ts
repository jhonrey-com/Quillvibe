import { describe, expect, it } from 'vitest';
import {
  computeEan13CheckDigit,
  encodeCode128BBits,
  encodeEan13Bits,
  encodeEan5AddonBits,
  encodeQrMatrix,
  normalizeIsbn13,
} from '../src/core/barcode-qr';
import {
  COVER_TEMPLATES,
  applyTemplateToCover,
  buildScannerCodeSvgMarkup,
  defaultBookCover,
  defaultCoverBarcode,
} from '../src/core/cover';
import { createEmptyBookProject } from '../src/core/library';

describe('Real ISO barcodes, QR codes, and editable Canva-style cover templates', () => {
  it('computes exact Mod-10 check digits and converts ISBN-10 to ISBN-13', () => {
    // Classic standard ISBN test vector: 978-0-306-40615-7 (check digit 7)
    expect(computeEan13CheckDigit('978030640615')).toBe(7);
    const valid = normalizeIsbn13('978-0-306-40615-7');
    expect(valid.digits13).toBe('9780306406157');
    expect(valid.isValidCheckDigit).toBe(true);
    expect(valid.expectedCheckDigit).toBe(7);

    // ISBN-10 0-306-40615-2 maps to 978-0-306-40615-7
    const from10 = normalizeIsbn13('0-306-40615-2');
    expect(from10.digits13).toBe('9780306406157');
    expect(from10.isValidCheckDigit).toBe(true);

    // Wrong 13th digit is flagged with exact expected check digit
    const invalid = normalizeIsbn13('978-0-306-40615-3');
    expect(invalid.isValidCheckDigit).toBe(false);
    expect(invalid.actualCheckDigit).toBe(3);
    expect(invalid.expectedCheckDigit).toBe(7);
    expect(invalid.correctedDigits13).toBe('9780306406157');
  });

  it('encodes exact 95-module EAN-13, 47-module EAN-5, and Mod-103 Code 128B patterns', () => {
    // Digit '9' uses L-G-G-L-G-L for left 6 digits of 9780306406157 -> '7'(G), '8'(G), '0'(L), '3'(G), '0'(L) -> Wait: index0=9 -> LGGLGL on digits [7,8,0,3,0,6]
    const bits = encodeEan13Bits('9780306406157');
    expect(bits.length).toBe(95);
    const bitStr = bits.join('');
    // Guards: start 101, center 01010, end 101
    expect(bitStr.slice(0, 3)).toBe('101');
    expect(bitStr.slice(45, 50)).toBe('01010');
    expect(bitStr.slice(92, 95)).toBe('101');
    // Left digit 1 = '7' (L parity = 0111011), Left digit 2 = '8' (G parity = 0001001)
    expect(bitStr.slice(3, 10)).toBe('0111011');
    expect(bitStr.slice(10, 17)).toBe('0001001');
    // Right digit 6 = '7' (R parity = 1000100)
    expect(bitStr.slice(85, 92)).toBe('1000100');

    // Different ISBN produces distinct EAN-13 barcode SVG bars
    const svgA = buildScannerCodeSvgMarkup({ ...defaultCoverBarcode(), kind: 'isbn-13', codeText: '978-0-306-40615-7' });
    const svgB = buildScannerCodeSvgMarkup({ ...defaultCoverBarcode(), kind: 'isbn-13', codeText: '978-1-402-89462-6' });
    expect(svgA).not.toBe(svgB);
    expect(svgA).toContain('ISBN 978-0-306-40615-7');

    // EAN-5 price add-on: 47 exact modules
    const ean5 = encodeEan5AddonBits('51999');
    expect(ean5.length).toBe(47);
    expect(ean5.slice(0, 4).join('')).toBe('1011');

    // Code 128B starts with Start-B (11010010000) and ends with Stop (1100011101011)
    const c128 = encodeCode128BBits('QUILLVIBE-340').join('');
    expect(c128.startsWith('11010010000')).toBe(true);
    expect(c128.endsWith('1100011101011')).toBe(true);
    expect(encodeCode128BBits('A').join('')).not.toBe(encodeCode128BBits('B').join(''));
  });

  it('encodes real ISO/IEC 18004 QR matrices with finder patterns, timing strips, dark module, and distinct payloads', () => {
    const qrShort = encodeQrMatrix('https://quillvibe.jhonrey.com');
    expect(qrShort.version).toBeGreaterThanOrEqual(2);
    expect(qrShort.size).toBe(17 + qrShort.version * 4);

    // Top-left 7x7 finder pattern outer square & 3x3 center
    expect(qrShort.modules[0][0]).toBe(true);
    expect(qrShort.modules[0][6]).toBe(true);
    expect(qrShort.modules[6][0]).toBe(true);
    expect(qrShort.modules[1][1]).toBe(false);
    expect(qrShort.modules[3][3]).toBe(true);
    // White separator around top-left finder
    expect(qrShort.modules[7][0]).toBe(false);
    expect(qrShort.modules[0][7]).toBe(false);
    // Dark module always at (4 * version + 9, 8)
    expect(qrShort.modules[4 * qrShort.version + 9][8]).toBe(true);
    // Symmetric BCH format info between (8, 0..5) and (size-1..size-6, 8)
    for (let i = 0; i < 6; i++) {
      expect(qrShort.modules[8][i]).toBe(qrShort.modules[qrShort.size - 1 - i][8]);
    }
    // Timing pattern alternating on row 6
    expect(qrShort.modules[6][8]).toBe(true);
    expect(qrShort.modules[6][9]).toBe(false);

    const qrLong = encodeQrMatrix('https://quillvibe.jhonrey.com/books/the-salt-cartographer-edition-2026');
    expect(qrLong.version).toBeGreaterThan(qrShort.version);
    const svg1 = buildScannerCodeSvgMarkup({ ...defaultCoverBarcode(), kind: 'qr-code', qrUrl: 'https://example.com/a' });
    const svg2 = buildScannerCodeSvgMarkup({ ...defaultCoverBarcode(), kind: 'qr-code', qrUrl: 'https://example.com/b' });
    expect(svg1).not.toBe(svg2);
  });

  it('applies rich Canva-style editable template layers and swaps cleanly without wiping user elements', () => {
    const project = createEmptyBookProject('Canva Template Test');
    let cover = defaultBookCover(project);
    cover.shapeLayers = [
      {
        id: 'user-kept-shape',
        face: 'front',
        name: 'User Custom Box',
        shape: 'rect',
        xPct: 20,
        yPct: 20,
        widthPct: 20,
        heightPct: 10,
        fillColor: '#ffffff',
        strokeColor: '#ffffff',
        strokeWidth: 0,
        cornerRadius: 0,
        rotationDeg: 0,
        opacity: 0.8,
      },
    ];

    for (const preset of COVER_TEMPLATES) {
      cover = applyTemplateToCover(cover, preset.id, project);
      expect(cover.template).toBe(preset.id);
      expect(cover.shapeLayers?.some((s) => s.id === 'user-kept-shape')).toBe(true);
      if (preset.id !== 'blank') {
        const totalSeeded =
          (cover.shapeLayers?.filter((s) => s.templateSeeded).length ?? 0) +
          (cover.graphicLayers?.filter((g) => g.templateSeeded).length ?? 0) +
          (cover.pathLayers?.filter((p) => p.templateSeeded).length ?? 0) +
          (cover.textLayers?.filter((t) => t.templateSeeded).length ?? 0);
        expect(totalSeeded).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
