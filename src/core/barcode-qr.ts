/**
 * Real ISO-compliant barcode and QR Code matrix generators for Book Cover Studio.
 * Zero third-party dependencies:
 * - ISBN-13 / EAN-13 (ISO/IEC 15420) with L/G/R parity & exact Mod-10 check digit
 * - EAN-5 Price Add-on (e.g. 51999 = $19.99 USD)
 * - Code 128B (ISO/IEC 15417) with exact Mod-103 checksum
 * - QR Code Model 2 (ISO/IEC 18004) Versions 1-10, Error Correction Level M, Byte mode (UTF-8)
 */

const EAN_L_CODES = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
] as const;

const EAN_G_CODES = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
] as const;

const EAN_R_CODES = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
] as const;

const EAN13_FIRST_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
] as const;

const EAN5_PARITY = [
  'GGLLL',
  'GLGLL',
  'GLLGL',
  'GLLLG',
  'LGGLL',
  'LLGGL',
  'LLLGG',
  'LGLGL',
  'LGLLG',
  'LLGLG',
] as const;

export interface NormalizedIsbn13 {
  digits13: string;
  correctedDigits13: string;
  formatted: string;
  expectedCheckDigit: number;
  actualCheckDigit: number;
  isValidCheckDigit: boolean;
}

export function computeEan13CheckDigit(first12Digits: string): number {
  const clean = first12Digits.replace(/[^0-9]/g, '').padEnd(12, '0').slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = clean.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? d : d * 3;
  }
  return (10 - (sum % 10)) % 10;
}

export function formatIsbn13Hyphens(digits13: string): string {
  const d = digits13.replace(/[^0-9]/g, '').padEnd(13, '0').slice(0, 13);
  return `${d.slice(0, 3)}-${d.slice(3, 4)}-${d.slice(4, 7)}-${d.slice(7, 12)}-${d.slice(12, 13)}`;
}

export function normalizeIsbn13(raw: string): NormalizedIsbn13 {
  const upper = (raw || '').trim().toUpperCase();
  const rawAlnum = upper.replace(/[^0-9X]/g, '');
  let clean13 = '';

  if (/^[0-9]{9}[0-9X]$/.test(rawAlnum)) {
    // Convert ISBN-10 to ISBN-13 with 978 prefix + exact Mod-10 check digit
    const base12 = `978${rawAlnum.slice(0, 9)}`;
    clean13 = `${base12}${computeEan13CheckDigit(base12)}`;
  } else {
    const digitsOnly = upper.replace(/[^0-9]/g, '');
    if (digitsOnly.length === 12) {
      clean13 = `${digitsOnly}${computeEan13CheckDigit(digitsOnly)}`;
    } else if (digitsOnly.length === 0) {
      const base12 = '978000000000';
      clean13 = `${base12}${computeEan13CheckDigit(base12)}`;
    } else {
      clean13 = digitsOnly.slice(0, 13).padEnd(13, '0');
    }
  }

  const expectedCheckDigit = computeEan13CheckDigit(clean13.slice(0, 12));
  const actualCheckDigit = Number(clean13[12]);
  const correctedDigits13 = `${clean13.slice(0, 12)}${expectedCheckDigit}`;

  return {
    digits13: clean13,
    correctedDigits13,
    formatted: formatIsbn13Hyphens(correctedDigits13),
    expectedCheckDigit,
    actualCheckDigit,
    isValidCheckDigit: actualCheckDigit === expectedCheckDigit,
  };
}

export function encodeEan13Bits(digits13: string): number[] {
  const clean = digits13.replace(/[^0-9]/g, '').padEnd(13, '0').slice(0, 13);
  const firstDigit = Number(clean[0]) % 10;
  const parity = EAN13_FIRST_PARITY[firstDigit];
  const bits: number[] = [1, 0, 1]; // Left guard

  for (let i = 1; i <= 6; i++) {
    const digit = Number(clean[i]) % 10;
    const code = parity[i - 1] === 'G' ? EAN_G_CODES[digit] : EAN_L_CODES[digit];
    for (let k = 0; k < 7; k++) bits.push(code.charCodeAt(k) - 48);
  }

  bits.push(0, 1, 0, 1, 0); // Center guard

  for (let i = 7; i <= 12; i++) {
    const digit = Number(clean[i]) % 10;
    const code = EAN_R_CODES[digit];
    for (let k = 0; k < 7; k++) bits.push(code.charCodeAt(k) - 48);
  }

  bits.push(1, 0, 1); // Right guard
  return bits; // Exact 95 modules
}

export function encodeEan5AddonBits(priceAddon: string): number[] {
  const digits = (priceAddon || '51999').replace(/[^0-9]/g, '').padEnd(5, '0').slice(0, 5);
  const d = Array.from(digits, (ch) => Number(ch) % 10);
  const checksum = ((d[0] + d[2] + d[4]) * 3 + (d[1] + d[3]) * 9) % 10;
  const parity = EAN5_PARITY[checksum];
  const bits: number[] = [1, 0, 1, 1]; // Add-on start guard

  for (let i = 0; i < 5; i++) {
    if (i > 0) bits.push(0, 1); // Delineator
    const code = parity[i] === 'G' ? EAN_G_CODES[d[i]] : EAN_L_CODES[d[i]];
    for (let k = 0; k < 7; k++) bits.push(code.charCodeAt(k) - 48);
  }
  return bits; // Exact 47 modules
}

// ISO/IEC 15417 Code 128 patterns (indices 0..106)
const CODE128_PATTERNS = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100', '10001001100',
  '10011001000', '10011000100', '10001100100', '11001001000', '11001000100', '11000100100',
  '10110011100', '10011011100', '10011001110', '10111001100', '10011101100', '10011100110',
  '11001110010', '11001011100', '11001001110', '11011100100', '11001110100', '11101101110',
  '11101001100', '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000', '10001000110',
  '10110001000', '10001101000', '10001100010', '11010001000', '11000101000', '11000100010',
  '10110111000', '10110001110', '10001101110', '10111011000', '10111000110', '10001110110',
  '11101110110', '11010001110', '11000101110', '11011101000', '11011100010', '11011101110',
  '11101011000', '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100', '10010110000',
  '10010000110', '10000101100', '10000100110', '10110010000', '10110000100', '10011010000',
  '10011000010', '10000110100', '10000110010', '11000010010', '11001010000', '11110111010',
  '11000010100', '10001111010', '10100111100', '10010111100', '10010011110', '10111100100',
  '10011110100', '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110', '10111101000',
  '10111100010', '11110101000', '11110100010', '10111011110', '10111101110', '11101011110',
  '11110101110', '11010000100', '11010010000', '11010011100', '1100011101011',
] as const;

export function encodeCode128BBits(text: string): number[] {
  const input = (text || 'QUILLVIBE').slice(0, 64);
  const symbols: number[] = [104]; // Start B
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    const clamped = code >= 32 && code <= 126 ? code : 63; // '?' fallback outside printable ASCII
    symbols.push(clamped - 32);
  }
  let checksum = symbols[0];
  for (let pos = 1; pos < symbols.length; pos++) {
    checksum += symbols[pos] * pos;
  }
  symbols.push(checksum % 103);
  symbols.push(106); // Stop

  const bits: number[] = [];
  for (const sym of symbols) {
    const pat = CODE128_PATTERNS[sym] ?? CODE128_PATTERNS[0];
    for (let k = 0; k < pat.length; k++) {
      bits.push(pat.charCodeAt(k) - 48);
    }
  }
  return bits;
}

// ISO/IEC 18004 QR Code Model 2 (Versions 1..10, Error Correction Level M)
interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1DataCw: number;
  g2Blocks: number;
  g2DataCw: number;
  alignments: readonly number[];
}

const QR_VERSION_M_SPECS: readonly QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, ecPerBlock: 10, g1Blocks: 1, g1DataCw: 16, g2Blocks: 0, g2DataCw: 0, alignments: [] },
  { version: 2, size: 25, dataCodewords: 28, ecPerBlock: 16, g1Blocks: 1, g1DataCw: 28, g2Blocks: 0, g2DataCw: 0, alignments: [6, 18] },
  { version: 3, size: 29, dataCodewords: 44, ecPerBlock: 26, g1Blocks: 1, g1DataCw: 44, g2Blocks: 0, g2DataCw: 0, alignments: [6, 22] },
  { version: 4, size: 33, dataCodewords: 64, ecPerBlock: 18, g1Blocks: 2, g1DataCw: 32, g2Blocks: 0, g2DataCw: 0, alignments: [6, 26] },
  { version: 5, size: 37, dataCodewords: 86, ecPerBlock: 24, g1Blocks: 2, g1DataCw: 43, g2Blocks: 0, g2DataCw: 0, alignments: [6, 30] },
  { version: 6, size: 41, dataCodewords: 108, ecPerBlock: 16, g1Blocks: 4, g1DataCw: 27, g2Blocks: 0, g2DataCw: 0, alignments: [6, 34] },
  { version: 7, size: 45, dataCodewords: 124, ecPerBlock: 18, g1Blocks: 4, g1DataCw: 31, g2Blocks: 0, g2DataCw: 0, alignments: [6, 22, 38] },
  { version: 8, size: 49, dataCodewords: 154, ecPerBlock: 22, g1Blocks: 2, g1DataCw: 38, g2Blocks: 2, g2DataCw: 39, alignments: [6, 24, 42] },
  { version: 9, size: 53, dataCodewords: 182, ecPerBlock: 22, g1Blocks: 3, g1DataCw: 36, g2Blocks: 2, g2DataCw: 37, alignments: [6, 26, 46] },
  { version: 10, size: 57, dataCodewords: 216, ecPerBlock: 26, g1Blocks: 4, g1DataCw: 43, g2Blocks: 1, g2DataCw: 44, alignments: [6, 28, 50] },
];

// GF(256) lookup tables for QR polynomial arithmetic (primitive poly 0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function qrRsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function qrRsComputeRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = qrRsGeneratorPoly(ecCount);
  const buf = new Uint8Array(data.length + ecCount);
  buf.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const factor = buf[i];
    if (factor === 0) continue;
    for (let j = 1; j < gen.length; j++) {
      buf[i + j] ^= gfMul(gen[j], factor);
    }
  }
  return buf.slice(data.length);
}

function computeBchFormatInfo(ecLevelBits: number, maskPattern: number): number {
  const data = (ecLevelBits << 3) | (maskPattern & 7);
  let rem = data << 10;
  const poly = 0x537;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function computeGolayVersionInfo(version: number): number {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 12);
    }
  }
  return (version << 12) | rem;
}

function utf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const arr: number[] = [];
  for (let i = 0; i < text.length; i++) {
    arr.push(text.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(arr);
}

export interface QrCodeMatrix {
  version: number;
  size: number;
  modules: boolean[][];
}

function evaluateQrPenalty(grid: boolean[][]): number {
  const n = grid.length;
  let penalty = 0;

  // N1: 5+ adjacent same-color modules in row or column
  for (let r = 0; r < n; r++) {
    let runColor = grid[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c++) {
    let runColor = grid[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = grid[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // N2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // N3: 1:1:3:1:1 with 4 light padding
  const checkPattern = (seq: boolean[]): number => {
    let hits = 0;
    for (let i = 0; i <= seq.length - 11; i++) {
      const a =
        !seq[i] &&
        !seq[i + 1] &&
        !seq[i + 2] &&
        !seq[i + 3] &&
        seq[i + 4] &&
        !seq[i + 5] &&
        seq[i + 6] &&
        seq[i + 7] &&
        seq[i + 8] &&
        !seq[i + 9] &&
        seq[i + 10];
      const b =
        seq[i] &&
        !seq[i + 1] &&
        seq[i + 2] &&
        seq[i + 3] &&
        seq[i + 4] &&
        !seq[i + 5] &&
        seq[i + 6] &&
        !seq[i + 7] &&
        !seq[i + 8] &&
        !seq[i + 9] &&
        !seq[i + 10];
      if (a || b) hits += 40;
    }
    return hits;
  };
  for (let r = 0; r < n; r++) penalty += checkPattern(grid[r]);
  for (let c = 0; c < n; c++) {
    const col: boolean[] = [];
    for (let r = 0; r < n; r++) col.push(grid[r][c]);
    penalty += checkPattern(col);
  }

  // N4: dark module ratio deviation from 50%
  let dark = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) dark++;
    }
  }
  const pct = (dark * 100) / (n * n);
  const prev5 = Math.floor(Math.abs(pct - 50) / 5);
  penalty += prev5 * 10;

  return penalty;
}

export function encodeQrMatrix(content: string): QrCodeMatrix {
  const bytes = utf8Bytes((content || 'https://quillvibe.jhonrey.com').trim() || 'quillvibe');
  // Choose smallest Version 1..10 (EC Level M) that fits UTF-8 Byte mode header + payload
  let spec = QR_VERSION_M_SPECS[QR_VERSION_M_SPECS.length - 1];
  let payload = bytes;
  for (const candidate of QR_VERSION_M_SPECS) {
    const ccBits = candidate.version >= 10 ? 16 : 8;
    const neededBits = 4 + ccBits + bytes.length * 8;
    if (neededBits <= candidate.dataCodewords * 8) {
      spec = candidate;
      break;
    }
  }
  const maxBytes = spec.dataCodewords - (spec.version >= 10 ? 3 : 2);
  if (payload.length > maxBytes) {
    payload = payload.slice(0, maxBytes);
  }

  // 1. Build bit stream: Byte Mode (0100) + char count + bytes + terminator + pad bytes
  const bitStream: number[] = [];
  const pushBits = (val: number, count: number) => {
    for (let b = count - 1; b >= 0; b--) {
      bitStream.push((val >> b) & 1);
    }
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, spec.version >= 10 ? 16 : 8);
  for (let i = 0; i < payload.length; i++) {
    pushBits(payload[i], 8);
  }
  const capacityBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, capacityBits - bitStream.length);
  for (let i = 0; i < terminatorLen; i++) bitStream.push(0);
  while (bitStream.length % 8 !== 0) bitStream.push(0);

  const dataBytes = new Uint8Array(spec.dataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bitStream.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bitStream[i + b];
    dataBytes[byteIdx++] = val;
  }
  let padToggle = 0;
  while (byteIdx < spec.dataCodewords) {
    dataBytes[byteIdx++] = padToggle % 2 === 0 ? 0xec : 0x11;
    padToggle++;
  }

  // 2. Split into EC blocks, generate Reed-Solomon parity, interleave codewords
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks; i++) {
    const blk = dataBytes.slice(offset, offset + spec.g1DataCw);
    offset += spec.g1DataCw;
    dataBlocks.push(blk);
    ecBlocks.push(qrRsComputeRemainder(blk, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Blocks; i++) {
    const blk = dataBytes.slice(offset, offset + spec.g2DataCw);
    offset += spec.g2DataCw;
    dataBlocks.push(blk);
    ecBlocks.push(qrRsComputeRemainder(blk, spec.ecPerBlock));
  }

  const finalBits: number[] = [];
  const maxDataLen = Math.max(spec.g1DataCw, spec.g2DataCw || 0);
  for (let col = 0; col < maxDataLen; col++) {
    for (const blk of dataBlocks) {
      if (col < blk.length) {
        for (let b = 7; b >= 0; b--) finalBits.push((blk[col] >> b) & 1);
      }
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col++) {
    for (const ec of ecBlocks) {
      for (let b = 7; b >= 0; b--) finalBits.push((ec[col] >> b) & 1);
    }
  }

  // 3. Build function module map
  const n = spec.size;
  const isFunction = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const baseModules = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    isFunction[r][c] = true;
    baseModules[r][c] = dark;
  };

  const placeFinder = (topR: number, leftC: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = topR + r;
        const cc = leftC + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inBorder = r === -1 || r === 7 || c === -1 || c === 7;
        const onOuter = r === 0 || r === 6 || c === 0 || c === 6;
        const onCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setFn(rr, cc, !inBorder && (onOuter || onCenter));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, n - 7);
  placeFinder(n - 7, 0);

  // Alignment patterns (V2+)
  for (const ar of spec.alignments) {
    for (const ac of spec.alignments) {
      const overlapsFinder =
        (ar <= 8 && ac <= 8) || (ar <= 8 && ac >= n - 9) || (ar >= n - 9 && ac <= 8);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dMax = Math.max(Math.abs(dr), Math.abs(dc));
          setFn(ar + dr, ac + dc, dMax === 2 || dMax === 0);
        }
      }
    }
  }

  // Timing strips
  for (let i = 8; i < n - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format areas
  setFn(n - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!isFunction[8][i]) setFn(8, i, false);
    if (!isFunction[i][8]) setFn(i, 8, false);
  }
  for (let i = n - 8; i < n; i++) {
    if (!isFunction[8][i]) setFn(8, i, false);
    if (!isFunction[i][8]) setFn(i, 8, false);
  }

  // Reserve and place Version Info for Version 7+
  if (spec.version >= 7) {
    const vBits = computeGolayVersionInfo(spec.version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = n - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // 4. Fill data bits along zigzag scan
  const dataGrid = baseModules.map((row) => row.slice());
  let bitCursor = 0;
  let goingUp = true;
  for (let rightCol = n - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5; // Skip timing column
    for (let step = 0; step < n; step++) {
      const r = goingUp ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        if (!isFunction[r][c]) {
          dataGrid[r][c] = bitCursor < finalBits.length ? finalBits[bitCursor] === 1 : false;
          bitCursor++;
        }
      }
    }
    goingUp = !goingUp;
  }

  // 5. Evaluate all 8 mask patterns & choose minimum penalty
  const maskFns = [
    (r: number, c: number) => (r + c) % 2 === 0,
    (r: number) => r % 2 === 0,
    (_r: number, c: number) => c % 3 === 0,
    (r: number, c: number) => (r + c) % 3 === 0,
    (r: number, c: number) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r: number, c: number) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r: number, c: number) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r: number, c: number) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];

  let bestGrid = dataGrid;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let m = 0; m < 8; m++) {
    const candidate = dataGrid.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : maskFns[m](r, c) ? !val : val)),
    );
    // Write 15-bit BCH format info (Level M = 0b00), MSB (bit 14) first
    const fmt = computeBchFormatInfo(0b00, m);
    for (let pos = 0; pos < 15; pos++) {
      const dark = ((fmt >> (14 - pos)) & 1) === 1;
      // Top-left around finder + timing col/row 6 skip
      if (pos < 6) candidate[8][pos] = dark;
      else if (pos === 6) candidate[8][7] = dark;
      else if (pos === 7) candidate[8][8] = dark;
      else if (pos === 8) candidate[7][8] = dark;
      else candidate[14 - pos][8] = dark;

      // Bottom-left vertical (bits 14..8 at rows n-1..n-7, preserving Dark Module at n-8) & top-right horizontal (bits 7..0 at cols n-8..n-1)
      if (pos < 7) candidate[n - 1 - pos][8] = dark;
      else candidate[8][n - 15 + pos] = dark;
    }

    const score = evaluateQrPenalty(candidate);
    if (score < bestScore) {
      bestScore = score;
      bestGrid = candidate;
    }
  }

  return {
    version: spec.version,
    size: n,
    modules: bestGrid,
  };
}
