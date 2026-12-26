# Pull the contacts out of a text column

> Part of a set of small tools for spreadsheet files: https://mr-noor-aldeen.github.io/csv-tools/

A spreadsheet of enquiry notes, chat exports or support tickets, where the useful part is an email address buried in a sentence. Copying them out by hand is slow and misses the ones with a plus sign or a full stop in them.

https://mr-noor-aldeen.github.io/extract/

## What it does

- Pick the column with the text in it.
- Tick what to find: email addresses, phone numbers, links, dates.
- Choose the shape: every match joined into one cell, only the first match, or one row per match.
- New columns are added to the right of the original data, named after the source column: `note email`, `note phone`.
- A preview shows the result before you download, with a count of matches and of rows that had one.

## What it will not do

It does not validate an address against a mail server, and it does not normalise a phone number into one format. What it finds is what was written. A phone number needs 7 to 15 digits, so order numbers and years are left alone; a value written `12/03/2026` is treated as a date rather than a phone number, because that is what it is.

An email address is matched the way mail servers accept it: letters, digits, dots, plus, percent and hyphen before the at sign, then a domain with at least two letters after the last dot.

## Runs offline

One page, two scripts, no dependencies, no network calls. Open `index.html` from disk and it works.

## Checks

```
node test.js
```

Thirty checks: one and two addresses in a cell, no duplicate matches, a plus-and-dots address, links with and without a scheme, international and bracketed phone numbers, a date not mistaken for a phone, an ISO date not mistaken for one either, a short number refused, ISO and written dates, dates and phone numbers written in Arabic-Indic digits and copied exactly as they stand, one column per kind with the original kept, join, first-only and one-row-per-match modes, a blank cell where nothing was found, two kinds at once, the match and row counts, the header left alone, the input untouched, an unknown kind ignored, empty cells, and CSV quoting.
