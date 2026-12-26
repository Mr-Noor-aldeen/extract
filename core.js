/* Pulling emails, links, phone numbers and dates out of a free-text column. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EXTRACT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A spreadsheet on an Arabic machine writes digits as U+0660..U+0669 (Arabic-Indic) or U+06F0..U+06F9
  // (Persian), with U+066B, U+066C and U+066A for the decimal point, thousands mark and percent sign.
  // The patterns below are written for ordinary digits, so the text is mapped character for character
  // before matching, and the match is then cut out of the original text: what comes out is what the
  // cell actually says, never a rewritten value.
  function asciiDigits(text) {
    return String(text == null ? '' : text)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06f0-\u06f9]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); })
      .replace(/\u066b/g, '.').replace(/\u066c/g, ',').replace(/\u066a/g, '%');
  }


  var EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
  var URL = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  // A phone number: optional +, then 7 to 15 digits with spaces, dashes, dots, slashes or brackets between them.
  var PHONE = /(?:\+?\d[\d\s().\-]{5,}\d)/g;
  var DATE = /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b/gi;

  var KINDS = {
    email: { label: 'Email address', pattern: EMAIL },
    url: { label: 'Link', pattern: URL },
    phone: { label: 'Phone number', pattern: PHONE },
    date: { label: 'Date', pattern: DATE }
  };

  function parseCsv(text) {
    var source = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var firstLine = source.split(/\r?\n/)[0] || '';
    var delimiter = ',';
    var best = 0;
    [',', ';', '\t', '|'].forEach(function (candidate) {
      var count = firstLine.split(candidate).length - 1;
      if (count > best) { best = count; delimiter = candidate; }
    });

    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) {
      return r.length > 1 || (r.length === 1 && String(r[0]).trim() !== '');
    });
  }

  function toCsv(rows) {
    return rows.map(function (row) {
      return row.map(function (cell) {
        var text = cell == null ? '' : String(cell);
        return /[",\n\r]/.test(text) || /^\s|\s$/.test(text)
          ? '"' + text.replace(/"/g, '""') + '"'
          : text;
      }).join(',');
    }).join('\n');
  }

  function headerNames(rows) {
    return (rows && rows[0] ? rows[0] : []).map(function (name, i) {
      return String(name == null || name === '' ? 'column ' + (i + 1) : name);
    });
  }

  function matches(text, kind) {
    var spec = KINDS[kind];
    if (!spec) return [];
    var value = String(text == null ? '' : text);
    var flat = asciiDigits(value);
    var found = [];
    var pattern = new RegExp(spec.pattern.source, spec.pattern.flags.indexOf('g') === -1 ? spec.pattern.flags + 'g' : spec.pattern.flags);
    var hit;
    while ((hit = pattern.exec(flat)) !== null) {
      // Same length either side of the mapping, so the offsets land on the original characters.
      found.push(value.slice(hit.index, hit.index + hit[0].length));
      if (hit.index === pattern.lastIndex) pattern.lastIndex++;
    }
    var cleaned = found.map(function (item) { return item.trim().replace(/[.,;:\u060c]$/, ''); });
    return cleaned.filter(function (item, index) {
      return item !== '' && cleaned.indexOf(item) === index;
    });
  }

  // Phone numbers need a second pass: a run of digits that is too short is a date, an id, or part of an address.
  function digitsOf(value) {
    return asciiDigits(value).replace(/\D/g, '');
  }

  function extractFrom(text, kind) {
    var source = String(text == null ? '' : text);
    var found = matches(text, kind);
    if (kind === 'phone') {
      // A number written (020) 7946-0123 starts with a bracket, which the digit pattern cannot see.
      var withBrackets = [];
      var flatSource = asciiDigits(source);
      var pattern = new RegExp(PHONE.source, 'g');
      var hit;
      while ((hit = pattern.exec(flatSource)) !== null) {
        var start = hit.index;
        // Cut the candidate out of the original text: the value is copied as written, Arabic digits and all.
        var candidate = source.slice(hit.index, hit.index + hit[0].length);
        if (source.charAt(start - 1) === '(' && candidate.indexOf(')') > -1) candidate = '(' + candidate;
        withBrackets.push(candidate.trim());
      }
      found = withBrackets.filter(function (item, index) { return withBrackets.indexOf(item) === index; });
    }
    if (kind !== 'phone') return found;
    return found.filter(function (candidate) {
      var digits = digitsOf(candidate);
      if (digits.length < 7 || digits.length > 15) return false;
      // A date written 12/03/2026 has 8 digits and would pass the length test, so a value with two separators of the
      // same kind and no + is treated as a date, not a phone.
      if (!/^\+/.test(candidate) && (candidate.match(/\//g) || []).length >= 2) return false;
      if (!/^\+/.test(candidate) && (candidate.match(/\./g) || []).length >= 2) return false;
      // An ISO date is four digits, two, two with dashes: 2026-12-24 is a date, not a number to call.
      if (!/^\+/.test(candidate) && /^\d{4}-\d{2}-\d{2}$/.test(asciiDigits(candidate))) return false;
      return true;
    });
  }

  function extractRows(rows, options) {
    options = options || {};
    var head = headerNames(rows);
    var column = Number(options.column);
    if (isNaN(column)) column = 0;
    var kinds = (options.kinds || ['email']).filter(function (kind) { return KINDS[kind]; });
    var mode = options.mode || 'all';

    var newHeaders = kinds.map(function (kind) { return head[column] + ' ' + kind; });
    var out = [head.concat(newHeaders)];
    var changes = [];
    var extraRows = 0;

    for (var r = 1; r < rows.length; r++) {
      var source = rows[r];
      var text = source[column] == null ? '' : String(source[column]);
      var perKind = kinds.map(function (kind) { return extractFrom(text, kind); });

      if (mode === 'rows') {
        // One row per match: the widest set of matches decides how many rows this record becomes.
        var width = perKind.reduce(function (max, list) { return Math.max(max, list.length); }, 0);
        if (!width) {
          out.push(source.slice().concat(kinds.map(function () { return ''; })));
          continue;
        }
        for (var k = 0; k < width; k++) {
          var copy = source.slice();
          perKind.forEach(function (list) { copy.push(list[k] === undefined ? '' : list[k]); });
          out.push(copy);
          extraRows++;
        }
        changes.push({ row: r, found: perKind.reduce(function (sum, list) { return sum + list.length; }, 0) });
        continue;
      }

      var row = source.slice();
      perKind.forEach(function (list, index) {
        row.push(mode === 'first' ? (list[0] || '') : list.join('; '));
      });
      out.push(row);
      var total = perKind.reduce(function (sum, list) { return sum + list.length; }, 0);
      if (total) changes.push({ row: r, found: total });
    }

    var extraRows = Math.max(0, (out.length - 1) - (rows.length - 1));

    return {
      rows: out,
      headers: head.concat(newHeaders),
      kinds: kinds,
      matches: changes.reduce(function (sum, item) { return sum + item.found; }, 0),
      rowsWithMatches: changes.length,
      extraRows: extraRows,
      mode: mode
    };
  }

    // Reading the bytes of a file the person dropped in. UTF-8 first, then the two byte order
  // marks that mean UTF-16 - which is what Excel's "Unicode Text" export writes, and the export
  // Arabic speakers reach for because it is the one that keeps Arabic intact. Without this the
  // UTF-16 file falls through to the code-page guess and every character arrives as garbage.
  // Scores a decoding: Arabic letters and ordinary printable text count in its favour,
  // control characters and replacement characters count hard against it.
  function badness(text) {
    var bad = 0, good = 0, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0xFFFD) { bad++; continue; }
      if (c < 0x7F) { good++; continue; }
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0xFB50 && c <= 0xFEFF)) { good += 2; continue; }
      if ((c >= 0x00A0 && c <= 0x024F) || (c >= 0x2000 && c <= 0x206F) || (c >= 0x0600 && c <= 0x065F)) { good++; continue; }
      if (c === 0x20AC || c === 0x2018 || c === 0x2019 || c === 0x201C || c === 0x201D || c === 0x2013 || c === 0x2014) { good++; continue; }
      // Anything else - CJK, Hangul, private use, symbols - is what a single-byte Arabic file
      // turns into when it is read as UTF-16, so it counts against the reading.
      bad += 2;
    }
    return { bad: bad, score: good - bad * 4 };
  }

  function decodeBytes(bytes) {
    var b = bytes || new Uint8Array(0);
    if (!b.length) return { text: '', encoding: 'utf-8' };
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
    }
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
    }
    // No byte order mark. Excel and several ERP exports write UTF-16 without one, and an
    // Arabic file in that shape is mostly ASCII bytes in the low position plus 0x06 in the
    // high one, so a NUL count alone does not catch it and UTF-8 "succeeds" on the noise.
    // Decode every plausible way and keep the one with the fewest control characters.
    var evenNul = 0, oddNul = 0, pairs = 0;
    for (var i = 0; i + 1 < b.length; i += 2) {
      pairs++;
      if (b[i] === 0) evenNul++;
      if (b[i + 1] === 0) oddNul++;
    }
    if (pairs > 4 && oddNul > pairs * 0.6) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16le' };
    if (pairs > 4 && evenNul > pairs * 0.6) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16be' };

    var candidates = [];
    if (pairs > 4 && b.length % 2 === 0) {
      try {
        var le = new TextDecoder('utf-16le').decode(b);
        var sl = badness(le);
        candidates.push({ encoding: 'utf-16le', text: le, bad: sl.bad, score: sl.score });
      } catch (error) { /* ignore */ }
      try {
        var be = new TextDecoder('utf-16be').decode(b);
        var sb = badness(be);
        candidates.push({ encoding: 'utf-16be', text: be, bad: sb.bad, score: sb.score });
      } catch (error) { /* ignore */ }
    }
    var utf8 = null;
    try {
      var u = new TextDecoder('utf-8', { fatal: true }).decode(b);
      var su = badness(u);
      utf8 = { encoding: 'utf-8', text: u, bad: su.bad, score: su.score };
    } catch (error) { /* not UTF-8 */ }
    if (utf8) candidates.push(utf8);

    if (candidates.length) {
      var best = candidates[0];
      for (var k = 1; k < candidates.length; k++) {
        // A UTF-16 reading wins only if it scores strictly better, so ordinary UTF-8 text
        // that happens to be even-length is never pulled into UTF-16 by a tie.
        if (candidates[k].score > best.score) best = candidates[k];
      }
      if (best.bad === 0 || best.encoding === 'utf-8') return { text: best.text, encoding: best.encoding };
      // every reading has control characters: fall through to the legacy single-byte path
    }
    var high = 0, run = 0, longestRun = 0;
    for (var j = 0; j < b.length; j++) {
      if (b[j] < 0x80) { run = 0; continue; }
      high++;
      run++;
      if (run > longestRun) longestRun = run;
    }
    var encoding = high && longestRun >= 2 ? 'windows-1256' : 'windows-1252';
    return { text: new TextDecoder(encoding).decode(b), encoding: encoding };
  }

return {
    KINDS: KINDS,
    parseCsv: parseCsv,
    toCsv: toCsv,
    headerNames: headerNames,
    extractFrom: extractFrom,
    extractRows: extractRows,
    decodeBytes: decodeBytes
  };
});
