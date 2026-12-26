/* Run with: node test.js */
const assert = require('assert');
const E = require('./core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    console.error('FAIL ' + name);
    console.error('     ' + err.message);
    process.exitCode = 1;
  }
}

const ROWS = [
  ['id', 'note'],
  ['1', 'Write to ana.ruiz@example.com or call +351 912 345 678'],
  ['2', 'No contact here at all'],
  ['3', 'Two: ben@example.com, cara@example.org, on 2026-03-02'],
  ['4', 'Site https://example.com/pricing is live']
];

test('finds one email address', () => {
  assert.deepStrictEqual(E.extractFrom('write to ana@example.com now', 'email'), ['ana@example.com']);
});

test('finds two email addresses in one cell', () => {
  assert.deepStrictEqual(E.extractFrom('ben@example.com and cara@example.org', 'email'), ['ben@example.com', 'cara@example.org']);
});

test('does not repeat the same address twice', () => {
  assert.deepStrictEqual(E.extractFrom('a@b.co then a@b.co again', 'email'), ['a@b.co']);
});

test('an address with a plus and dots is read whole', () => {
  assert.deepStrictEqual(E.extractFrom('ana.ruiz+list@mail.example.co.uk', 'email'), ['ana.ruiz+list@mail.example.co.uk']);
});

test('finds a link with a scheme', () => {
  assert.deepStrictEqual(E.extractFrom('see https://example.com/a?b=1 ok', 'url'), ['https://example.com/a?b=1']);
});

test('finds a link written with www', () => {
  assert.deepStrictEqual(E.extractFrom('go to www.example.com today', 'url'), ['www.example.com']);
});

test('finds an international phone number', () => {
  assert.deepStrictEqual(E.extractFrom('call +351 912 345 678', 'phone'), ['+351 912 345 678']);
});

test('finds a phone number written with brackets and dashes', () => {
  assert.deepStrictEqual(E.extractFrom('ring (020) 7946-0123', 'phone'), ['(020) 7946-0123']);
});

test('does not treat a date as a phone number', () => {
  assert.deepStrictEqual(E.extractFrom('on 12/03/2026 we spoke', 'phone'), []);
});

test('does not treat a short number as a phone number', () => {
  assert.deepStrictEqual(E.extractFrom('order 12345 shipped', 'phone'), []);
});

test('finds an ISO date', () => {
  assert.deepStrictEqual(E.extractFrom('signed on 2026-03-02', 'date'), ['2026-03-02']);
});

test('finds a written date', () => {
  assert.deepStrictEqual(E.extractFrom('signed on 3 Mar 2026', 'date'), ['3 Mar 2026']);
});

test('finds a month-first date', () => {
  assert.deepStrictEqual(E.extractFrom('March 3, 2026', 'date'), ['March 3, 2026']);
});

test('adds one column per kind and keeps the original', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'] });
  assert.deepStrictEqual(out.headers, ['id', 'note', 'note email']);
  assert.strictEqual(out.rows[1][2], 'ana.ruiz@example.com');
});

test('joins every match when the mode is all', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'], mode: 'all' });
  assert.strictEqual(out.rows[3][2], 'ben@example.com; cara@example.org');
});

test('keeps only the first match when asked', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'], mode: 'first' });
  assert.strictEqual(out.rows[3][2], 'ben@example.com');
});

test('leaves a blank cell where nothing was found', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'] });
  assert.strictEqual(out.rows[2][2], '');
});

test('can extract two kinds at once', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email', 'phone'] });
  assert.deepStrictEqual(out.headers, ['id', 'note', 'note email', 'note phone']);
  assert.strictEqual(out.rows[1][3], '+351 912 345 678');
});

test('one row per match makes an extra row for each match', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'], mode: 'rows' });
  assert.strictEqual(out.rows.length, 1 + 1 + 1 + 2 + 1);
  assert.strictEqual(out.rows[4][2], 'cara@example.org');
  assert.strictEqual(out.extraRows, 1);
});

test('counts the matches and the rows that had one', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'] });
  assert.strictEqual(out.matches, 3);
  assert.strictEqual(out.rowsWithMatches, 2);
});

test('the header row is never rewritten', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email'] });
  assert.deepStrictEqual(out.rows[0], out.headers);
  assert.strictEqual(out.rows[0][1], 'note');
});

test('the input rows are not modified', () => {
  const copy = JSON.parse(JSON.stringify(ROWS));
  E.extractRows(ROWS, { column: 1, kinds: ['email'] });
  assert.deepStrictEqual(ROWS, copy);
});

test('an unknown kind is ignored rather than crashing', () => {
  const out = E.extractRows(ROWS, { column: 1, kinds: ['email', 'nonsense'] });
  assert.deepStrictEqual(out.headers, ['id', 'note', 'note email']);
});

test('an empty cell produces nothing', () => {
  assert.deepStrictEqual(E.extractFrom('', 'email'), []);
  assert.deepStrictEqual(E.extractFrom(null, 'date'), []);
});

test('CSV quoting survives a round trip', () => {
  const rows = E.parseCsv('a,b\n"x, y","said ""hi"""\n');
  assert.deepStrictEqual(rows, [['a', 'b'], ['x, y', 'said "hi"']]);
  assert.strictEqual(E.toCsv(rows), 'a,b\n"x, y","said ""hi"""');
});

test('a date written in Arabic-Indic digits is found and copied as written', () => {
  assert.deepStrictEqual(E.extractFrom('\u062a\u0627\u0631\u064a\u062e \u0662\u0660\u0662\u0666-\u0661\u0662-\u0662\u0664', 'date'), ['\u0662\u0660\u0662\u0666-\u0661\u0662-\u0662\u0664']);
});

test('a phone number written in Arabic-Indic digits is found and copied as written', () => {
  assert.deepStrictEqual(E.extractFrom('\u0631\u0642\u0645 \u0660\u0667\u0669\u0660\u0660\u0660\u0660\u0660\u0660\u0660', 'phone'), ['\u0660\u0667\u0669\u0660\u0660\u0660\u0660\u0660\u0660\u0660']);
});

test('an ISO date is a date, not a phone number', () => {
  assert.deepStrictEqual(E.extractFrom('2026-12-24', 'phone'), []);
  assert.deepStrictEqual(E.extractFrom('\u0662\u0660\u0662\u0666-\u0661\u0662-\u0662\u0664', 'phone'), []);
});

test('reads a UTF-16 file the way Excel writes one for Arabic', () => {
  const text = '\u0627\u0644\u0627\u0633\u0645';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xFF; bytes[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xFF;
    bytes[3 + i * 2] = code >> 8;
  }
  const out = E.decodeBytes(bytes);
  assert.strictEqual(out.encoding, 'utf-16le');
  assert.strictEqual(out.text, text);
});

test('still guesses Windows-1256 for a page of Arabic bytes', () => {
  const out = E.decodeBytes(new Uint8Array([0xE3, 0xCD, 0xE3, 0xCF]));
  assert.strictEqual(out.encoding, 'windows-1256');
  assert.strictEqual(out.text, '\u0645\u062D\u0645\u062F');
});

console.log('\n' + passed + ' checks passed');
