import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeImportDate, parseCsv, parseXlsx } from '../src/utils/expenseImport.ts';

test('CSV parser preserves quoted commas, escaped quotes, and embedded line breaks', () => {
  const parsed = parseCsv('date,merchant,notes\r\n2026-01-02,"Corner, Market","line one\nline ""two"""\r\n');
  assert.deepEqual(parsed.headers, ['date', 'merchant', 'notes']);
  assert.deepEqual(parsed.rows, [['2026-01-02', 'Corner, Market', 'line one\nline "two"']]);
});

test('CSV parser keeps short rows aligned to the mapped headers', () => {
  const parsed = parseCsv('amount,date,merchant\n12.50,2026-02-03');
  assert.deepEqual(parsed.rows, [['12.50', '2026-02-03', '']]);
});

test('import date parser accepts ISO dates and Excel serial dates, and rejects invalid dates', () => {
  assert.equal(normalizeImportDate('2026-04-09'), '2026-04-09');
  assert.equal(normalizeImportDate('46000'), '2025-12-09');
  assert.equal(normalizeImportDate('not-a-date'), null);
  assert.equal(normalizeImportDate('2026-02-31'), null);
});

function zipStored(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name);
    const body = Buffer.from(content);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0, 6);
    header.writeUInt32LE(body.length, 18); header.writeUInt32LE(body.length, 22); header.writeUInt16LE(nameBytes.length, 26);
    local.push(header, nameBytes, body);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0, 8); directory.writeUInt32LE(body.length, 20); directory.writeUInt32LE(body.length, 24);
    directory.writeUInt16LE(nameBytes.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(directory, nameBytes);
    offset += header.length + nameBytes.length + body.length;
  }
  const directoryBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directoryBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directoryBytes, end]);
}

class XmlElement {
  constructor(name, attributes, content) { this.name = name; this.attributes = attributes; this.content = content; }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  get textContent() { return this.content.replace(/<[^>]*>/g, '').replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>'); }
  getElementsByTagName(name) {
    const pattern = new RegExp(`<${name}\\b([^>]*?)(?:\\/\\s*>|>([\\s\\S]*?)<\\/${name}\\s*>)`, 'g');
    return [...this.content.matchAll(pattern)].map(match => {
      const attrs = new Map([...match[1].matchAll(/([\w:.-]+)="([^"]*)"/g)].map(item => [item[1], item[2]]));
      return new XmlElement(name, attrs, match[2] ?? '');
    });
  }
}

test('xlsx parser reads the first sheet, shared strings, and inline strings', async () => {
  const previousParser = globalThis.DOMParser;
  globalThis.DOMParser = class {
    parseFromString(xml) { return new XmlElement('document', new Map(), xml); }
  };
  try {
    const archive = zipStored({
      'xl/workbook.xml': '<workbook><sheets><sheet name="Expenses" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Date</t></si><si><t>Amount</t></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>2026-01-02</t></is></c><c r="B2"><v>12.50</v></c></row></sheetData></worksheet>',
    });
    const parsed = await parseXlsx({ arrayBuffer: async () => archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) });
    assert.deepEqual(parsed.headers, ['Date', 'Amount']);
    assert.deepEqual(parsed.rows, [['2026-01-02', '12.50']]);
  } finally { globalThis.DOMParser = previousParser; }
});
