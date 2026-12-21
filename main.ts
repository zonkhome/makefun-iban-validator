// Fastest Bulk IBAN Checksum Validator in Node — make.fun entry.
// Reads one test file from /input/<id>.in and writes one answer line per
// input line to /output/<id>.out. With no /input file it reads stdin and
// writes stdout (the brief's local sample mode).
//
// Rule (per the brief): strip spaces, upper-case. If the first two
// characters are not both A-Z the answer is "XX INVALID". Otherwise the
// line is valid when it is 15-34 characters, matches
// /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the number formed by moving the first
// 4 characters to the end and replacing letters A-Z by 10-35 is 1 mod 97.
//
// Implementation: one pass over the raw bytes (no string decoding).
// Spaces are skipped and a-z upper-cased via lookup tables; bytes >= 0x80
// (UTF-8 lead/continuation bytes of letters outside A-Z) and punctuation
// are "other" and can never match the pattern. The mod-97 remainder is
// accumulated digit by digit with chunked reduction (no BigInt): the
// first 4 characters are accumulated separately (they always expand to
// exactly 6 digits: letter, letter, digit, digit), the rest on their own,
// and the two are combined at the end of the line with 10^6 mod 97 = 27.
// Once a line's answer is decided, the rest of the line is skipped with a
// native indexOf scan for the newline.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

// KIND: 0 = other, 1 = digit, 2 = letter, 3 = space. VAL: digit value for
// digits, 10-35 for letters (a-z folded to A-Z).
const KIND = new Uint8Array(256);
const VAL = new Uint8Array(256);
for (let d = 0; d <= 9; d++) { KIND[48 + d] = 1; VAL[48 + d] = d; }
for (let l = 0; l < 26; l++) {
  KIND[65 + l] = 2; VAL[65 + l] = 10 + l;
  KIND[97 + l] = 2; VAL[97 + l] = 10 + l;
}
KIND[32] = 3;

// Pre-built answer strings for every country-code pair.
const VALID = new Array(676);
const INVALID = new Array(676);
for (let a = 0; a < 26; a++) {
  for (let b = 0; b < 26; b++) {
    const cc = String.fromCharCode(65 + a, 65 + b);
    VALID[a * 26 + b] = cc + ' VALID';
    INVALID[a * 26 + b] = cc + ' INVALID';
  }
}
const XX_INVALID = 'XX INVALID';

function run(buf) {
  const out = [];
  const len = buf.length;
  let pos = 0;
  while (pos < len) {
    let n = 0;          // non-space characters seen on this line
    let bad = false;    // pattern broken (past the country-code decision)
    let ccIdx = -1;     // country-code index once both letters are known
    let remHead = 0;    // mod-97 remainder of characters 0..3, expanded
    let remRest = 0;    // mod-97 remainder of characters 4..
    let decided = false;
    let i = pos;
    while (i < len) {
      const byte = buf[i];
      if (byte === 10) break; // LF
      const kind = KIND[byte];
      if (kind === 3) { i++; continue; } // space: stripped
      if (kind === 0) {
        // A character that can never match. It still counts for the
        // first-two-characters decision and the length.
        if (n < 2) { out.push(XX_INVALID); decided = true; }
        else bad = true;
        n++;
        i++;
        if (decided) break;
        if (bad && ccIdx >= 0) break; // answer is CC INVALID: skip line
        continue;
      }
      const v = VAL[byte];
      if (n < 2) {
        if (kind !== 2) { out.push(XX_INVALID); decided = true; i++; break; }
        if (n === 0) ccIdx = (v - 10) * 26;
        else ccIdx += v - 10;
        remHead = remHead * 100 + v;
      } else if (n < 4) {
        if (kind !== 1) bad = true;
        remHead = remHead * 10 + (kind === 1 ? v : 0);
      } else {
        if (kind === 1) {
          remRest = remRest * 10 + v;
          if (remRest > 1e9) remRest %= 97;
        } else {
          remRest = remRest * 100 + v;
          if (remRest > 1e9) remRest %= 97;
        }
      }
      n++;
      i++;
      if (bad && ccIdx >= 0) break; // answer decided: skip to end of line
    }
    if (!decided) {
      if (ccIdx < 0 || n < 2) {
        out.push(XX_INVALID);
      } else if (bad || n < 15 || n > 34) {
        out.push(INVALID[ccIdx]);
      } else {
        const total = (remRest * 27 + remHead) % 97;
        out.push(total === 1 ? VALID[ccIdx] : INVALID[ccIdx]);
      }
    }
    if (i < len && buf[i] !== 10) {
      // Skipped the middle of a line: jump to its LF.
      const nl = buf.indexOf(10, i);
      i = nl === -1 ? len : nl;
    }
    pos = i + 1; // consume the LF (or step past the end)
  }
  return out.length ? out.join('\n') + '\n' : '';
}

let inputName = null;
try {
  const files = readdirSync('/input').filter((f) => f.endsWith('.in'));
  if (files.length) inputName = files[0];
} catch { /* no /input: local sample mode */ }

if (inputName) {
  const buf = readFileSync('/input/' + inputName);
  const id = inputName.slice(0, -3);
  try { mkdirSync('/output', { recursive: true }); } catch { /* exists */ }
  writeFileSync('/output/' + id + '.out', run(buf));
} else {
  process.stdout.write(run(readFileSync(0)));
}
