export interface ParsedSheet { headers: string[]; rows: string[][] }

export function parseCsv(text: string): ParsedSheet {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); if (row.some(value => value.trim())) rows.push(row); }
  const headers = (rows.shift() ?? []).map(value => value.trim());
  return { headers, rows: rows.map(values => headers.map((_, index) => values[index] ?? '')) };
}

async function inflate(bytes: Uint8Array, method: number): Promise<string> {
  if (method === 0) return new TextDecoder().decode(bytes);
  if (method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open compressed Excel files. Please export the sheet as CSV.');
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat));
  return new Response(stream).text();
}

export async function parseXlsx(file: File): Promise<ParsedSheet> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('Invalid Excel workbook');
  const entryCount = view.getUint16(eocd + 10, true);
  if (entryCount > 10000) throw new Error('Workbook contains too many files');
  let centralOffset = view.getUint32(eocd + 16, true);
  let expandedSize = 0;
  const files = new Map<string, string>();
  for (let index = 0; index < entryCount; index++) {
    if (view.getUint32(centralOffset, true) !== 0x02014b50) throw new Error('Invalid Excel workbook directory');
    const method = view.getUint16(centralOffset + 10, true);
    const compressedSize = view.getUint32(centralOffset + 20, true);
    const uncompressedSize = view.getUint32(centralOffset + 24, true);
    const nameLength = view.getUint16(centralOffset + 28, true);
    const extraLength = view.getUint16(centralOffset + 30, true);
    const commentLength = view.getUint16(centralOffset + 32, true);
    const localOffset = view.getUint32(centralOffset + 42, true);
    const name = new TextDecoder().decode(bytes.slice(centralOffset + 46, centralOffset + 46 + nameLength));
    expandedSize += uncompressedSize;
    if (uncompressedSize > 15 * 1024 * 1024 || expandedSize > 20 * 1024 * 1024) throw new Error('Workbook expands beyond the 20 MB safety limit');
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (name.endsWith('.xml') && (name === 'xl/sharedStrings.xml' || name === 'xl/workbook.xml' || name === 'xl/_rels/workbook.xml.rels' || name.startsWith('xl/worksheets/'))) {
      files.set(name, await inflate(bytes.slice(dataOffset, dataOffset + compressedSize), method));
    }
    centralOffset += 46 + nameLength + extraLength + commentLength;
  }
  const parser = new DOMParser();
  const stringsDoc = files.has('xl/sharedStrings.xml') ? parser.parseFromString(files.get('xl/sharedStrings.xml')!, 'application/xml') : null;
  const shared = stringsDoc ? Array.from(stringsDoc.getElementsByTagName('si')).map(si => Array.from(si.getElementsByTagName('t')).map(t => t.textContent ?? '').join('')) : [];
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const workbookText = files.get('xl/workbook.xml');
  const relsText = files.get('xl/_rels/workbook.xml.rels');
  if (workbookText && relsText) {
    const workbook = parser.parseFromString(workbookText, 'application/xml');
    const rels = parser.parseFromString(relsText, 'application/xml');
    const firstSheet = workbook.getElementsByTagName('sheet')[0];
    const relationId = firstSheet?.getAttribute('r:id');
    const relation = Array.from(rels.getElementsByTagName('Relationship')).find(item => item.getAttribute('Id') === relationId);
    const target = relation?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheetText = files.get(sheetPath) ?? files.get('xl/worksheets/sheet1.xml');
  if (!sheetText) throw new Error('No worksheet found in the Excel workbook');
  const sheet = parser.parseFromString(sheetText, 'application/xml');
  const rows = Array.from(sheet.getElementsByTagName('row')).map(row => {
    const values: string[] = [];
    for (const cell of Array.from(row.getElementsByTagName('c'))) {
      const ref = cell.getAttribute('r') ?? '';
      const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A';
      let column = 0;
      for (const letter of letters) column = column * 26 + letter.charCodeAt(0) - 64;
      const value = cell.getElementsByTagName('v')[0]?.textContent ?? '';
      const type = cell.getAttribute('t');
      values[column - 1] = type === 's' ? (shared[Number(value)] ?? '') : type === 'inlineStr' ? Array.from(cell.getElementsByTagName('t')).map(t => t.textContent ?? '').join('') : value;
    }
    return values.map(value => value ?? '');
  }).filter(row => row.some(value => value.trim()));
  const headers = (rows.shift() ?? []).map(value => value.trim());
  return { headers, rows: rows.map(values => headers.map((_, index) => values[index] ?? '')) };
}

export function normalizeImportDate(value: string): string | null {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const isoDate = new Date(`${trimmed}T00:00:00Z`);
    return !Number.isNaN(isoDate.getTime()) && isoDate.toISOString().slice(0, 10) === trimmed ? trimmed : null;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const excelDays = Math.floor(Number(trimmed));
    if (excelDays > 0 && excelDays < 100000) return new Date(Date.UTC(1899, 11, 30 + excelDays)).toISOString().slice(0, 10);
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}
