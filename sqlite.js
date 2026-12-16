import { check, sections } from './domain.js';
import { limit } from './backup.js';
// Fixed SQLite v1 layout. Never execute SQL from an imported file.
// https://www.sqlite.org/fileformat.html#b_tree_pages
const page = 4096, block = page - 4, local = 1024;
const schema = Uint8Array.from(atob('U1FMaXRlIGZvcm1hdCAzABAAAQEAQCAgAAAACAAAAAIAAAAAAAAAAAAAAAcAAAAEAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAC6R4A0AAAAHBqQAD7sOug3oDOcLegmvBqQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACGCAcHFR0dCItndmlld3NldHRpbmdzc2V0dGluZ3NDUkVBVEUgVklFVyBzZXR0aW5ncyBBUyBTRUxFQ1QganNvbl9leHRyYWN0KGpzb25fZXh0cmFjdChzbmFwc2hvdCwnJC5kYXRhLnNldHRpbmdzJyksICckLnllYXInKSBBUyAieWVhciIsanNvbl9leHRyYWN0KGpzb25fZXh0cmFjdChzbmFwc2hvdCwnJC5kYXRhLnNldHRpbmdzJyksICckLmxhYmVsJykgQVMgImxhYmVsIixqc29uX2V4dHJhY3QoanNvbl9leHRyYWN0KHNuYXBzaG90LCckLmRhdGEuc2V0dGluZ3MnKSwgJyQucmVzZXQnKSBBUyAicmVzZXQiLGpzb25fZXh0cmFjdChqc29uX2V4dHJhY3Qoc25hcHNob3QsJyQuZGF0YS5zZXR0aW5ncycpLCAnJC5hcmFiaWMnKSBBUyAiYXJhYmljIixqc29uX2V4dHJhY3QoanNvbl9leHRyYWN0KHNuYXBzaG90LCckLmRhdGEuc2V0dGluZ3MnKSwgJyQucmV2aXNpb24nKSBBUyAicmV2aXNpb24iLGpzb25fZXh0cmFjdChqc29uX2V4dHJhY3Qoc25hcHNob3QsJyQuZGF0YS5zZXR0aW5ncycpLCAnJC5zYXZlZCcpIEFTICJzYXZlZCIsanNvbl9leHRyYWN0KGpzb25fZXh0cmFjdChzbmFwc2hvdCwnJC5kYXRhLnNldHRpbmdzJyksICckLmNvbmZpcm1lZCcpIEFTICJjb25maXJtZWQiLGpzb25fZXh0cmFjdChqc29uX2V4dHJhY3Qoc25hcHNob3QsJyQuZGF0YS5zZXR0aW5ncycpLCAnJC5zdGFtcCcpIEFTICJzdGFtcCIsanNvbl9leHRyYWN0KGpzb25fZXh0cmFjdChzbmFwc2hvdCwnJC5kYXRhLnNldHRpbmdzJyksICckLnRva2VuJykgQVMgInRva2VuIiBGUk9NIGJhY2t1cINIBgcVISEIhl92aWV3YXR0ZW5kYW5jZWF0dGVuZGFuY2VDUkVBVEUgVklFVyBhdHRlbmRhbmNlIEFTIFNFTEVDVCBqc29uX2V4dHJhY3QoaXRlbS52YWx1ZSwgJyQueWVhcicpIEFTICJ5ZWFyIixqc29uX2V4dHJhY3QoaXRlbS52YWx1ZSwgJyQuaWQnKSBBUyAiaWQiLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5kYXRlJykgQVMgImRhdGUiLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5zZWN0aW9uJykgQVMgInNlY3Rpb24iLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5tYXJrJykgQVMgIm1hcmsiLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC51cGRhdGVkJykgQVMgInVwZGF0ZWQiLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5yZXZpc2lvbicpIEFTICJyZXZpc2lvbiIgRlJPTSBiYWNrdXAsIGpzb25fZWFjaChzbmFwc2hvdCwgJyQuZGF0YS5hdHRlbmRhbmNlJykgQVMgaXRlbYJqBQcVIyMIhR92aWV3ZW5yb2xsbWVudHNlbnJvbGxtZW50c0NSRUFURSBWSUVXIGVucm9sbG1lbnRzIEFTIFNFTEVDVCBqc29uX2V4dHJhY3QoaXRlbS52YWx1ZSwgJyQueWVhcicpIEFTICJ5ZWFyIixqc29uX2V4dHJhY3QoaXRlbS52YWx1ZSwgJyQuaWQnKSBBUyAiaWQiLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5zZWN0aW9uJykgQVMgInNlY3Rpb24iLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5pbmRleCcpIEFTICJpbmRleCIsanNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLmFjdGl2ZScpIEFTICJhY3RpdmUiIEZST00gYmFja3VwLCBqc29uX2VhY2goc25hcHNob3QsICckLmRhdGEuZW5yb2xsbWVudHMnKSBBUyBpdGVtgX4EBxUdHQiDU3ZpZXdzdHVkZW50c3N0dWRlbnRzQ1JFQVRFIFZJRVcgc3R1ZGVudHMgQVMgU0VMRUNUIGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5pZCcpIEFTICJpZCIsanNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLm5hbWUnKSBBUyAibmFtZSIsanNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLmNyZWF0ZWQnKSBBUyAiY3JlYXRlZCIgRlJPTSBiYWNrdXAsIGpzb25fZWFjaChzbmFwc2hvdCwgJyQuZGF0YS5zdHVkZW50cycpIEFTIGl0ZW2BTwMHFR0dCIJ1dmlld3NlY3Rpb25zc2VjdGlvbnNDUkVBVEUgVklFVyBzZWN0aW9ucyBBUyBTRUxFQ1QganNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLnllYXInKSBBUyAieWVhciIsanNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLmNvZGUnKSBBUyAiY29kZSIgRlJPTSBiYWNrdXAsIGpzb25fZWFjaChzbmFwc2hvdCwgJyQuZGF0YS5zZWN0aW9ucycpIEFTIGl0ZW2BfgIHFRcXCINfdmlld3llYXJzeWVhcnNDUkVBVEUgVklFVyB5ZWFycyBBUyBTRUxFQ1QganNvbl9leHRyYWN0KGl0ZW0udmFsdWUsICckLmxhYmVsJykgQVMgImxhYmVsIixqc29uX2V4dHJhY3QoaXRlbS52YWx1ZSwgJyQuc3RhcnRzT24nKSBBUyAic3RhcnRzT24iLGpzb25fZXh0cmFjdChpdGVtLnZhbHVlLCAnJC5lbmRzT24nKSBBUyAiZW5kc09uIiBGUk9NIGJhY2t1cCwganNvbl9lYWNoKHNuYXBzaG90LCAnJC5kYXRhLnllYXJzJykgQVMgaXRlbUMBBhcZGQFjdGFibGViYWNrdXBiYWNrdXACQ1JFQVRFIFRBQkxFIGJhY2t1cChzbmFwc2hvdCBURVhUIE5PVCBOVUxMKQ=='), (c) => c.charCodeAt(0));
export const dbLimit = (2 + Math.ceil((limit - local) / block)) * page;
function varint(n) {
    const bytes = [n & 127];
    while (n >= 128) {
        n >>>= 7;
        bytes.unshift(128 | (n & 127));
    }
    return bytes;
}
// Pad JSON with spaces to keep a constant amount of text on the leaf page.
// Each subsequent page starts with a four-byte pointer to the next page.
function layout(count) {
    const length = local + count * block;
    const serial = varint(13 + 2 * length);
    const record = [1 + serial.length, ...serial];
    const cell = [...varint(length + record.length), 1, ...record];
    const start = 2 * page - local - (count ? 4 : 0);
    const header = new Uint8Array(start);
    const view = new DataView(header.buffer);
    header.set(schema);
    view.setUint32(28, count + 2);
    header[page] = 13;
    view.setUint16(page + 3, 1);
    const offset = start - cell.length - page;
    view.setUint16(page + 5, offset);
    view.setUint16(page + 8, offset);
    header.set(cell, start - cell.length);
    return { length, header, start };
}
export function database(raw) {
    const input = new TextEncoder().encode(raw);
    check(input.length <= limit, 'حجم النسخة أكبر من الحد');
    const count = Math.max(0, Math.ceil((input.length - local) / block));
    const { header, start } = layout(count);
    const out = new Uint8Array((2 + count) * page);
    const view = new DataView(out.buffer);
    out.set(header);
    out.fill(32, start);
    out.set(input.subarray(0, local), start);
    for (let i = 0; i < count; i++) {
        const pos = (2 + i) * page;
        if (!i)
            view.setUint32(pos - 4, 3);
        view.setUint32(pos, i + 1 < count ? i + 4 : 0);
        out.set(input.subarray(local + i * block, local + (i + 1) * block), pos + 4);
    }
    return out;
}
export function readDatabase(buffer) {
    const count = buffer.byteLength / page - 2;
    const invalid = 'ملف قاعدة البيانات تالف أو غير مدعوم';
    check(Number.isInteger(count) && count >= 0 && buffer.byteLength <= dbLimit, invalid);
    const { header, start, length } = layout(count);
    const input = new Uint8Array(buffer), view = new DataView(buffer);
    // The SQLite library version at offset 96 can differ between builds.
    check(header.every((v, i) => (i >= 96 && i < 100) || input[i] === v), invalid);
    const text = new Uint8Array(length);
    text.set(input.subarray(start, start + local));
    for (let i = 0; i < count; i++) {
        const pos = (2 + i) * page;
        check(view.getUint32(2 * page - 4) === 3 &&
            view.getUint32(pos) === (i + 1 < count ? i + 4 : 0), invalid);
        text.set(input.subarray(pos + 4, pos + page), local + i * block);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(text).trimEnd();
}
// Read only the original roster generator's UTF-8, 4096-byte table pages.
// No SQL execution, overflow records, arbitrary indexes or schema migrations.
export function rosterRows(buffer) {
    const bytes = new Uint8Array(buffer), v = new DataView(buffer);
    const msg = 'ملف أسماء غير صالح أو تالف';
    const decode = new TextDecoder('utf-8', { fatal: true });
    check(buffer.byteLength >= 6 * page &&
        buffer.byteLength <= dbLimit &&
        buffer.byteLength % page === 0 &&
        decode.decode(bytes.slice(0, 16)) === 'SQLite format 3\0' &&
        v.getUint16(16) === page &&
        v.getUint32(28) === buffer.byteLength / page &&
        v.getUint32(56) === 1, msg);
    const visited = new Set();
    function table(n, depth = 0) {
        check(n > 0 && n <= bytes.length / page && !visited.has(n) && depth <= 4, msg);
        visited.add(n);
        const base = (n - 1) * page, end = base + page;
        const h = base + (n === 1 ? 100 : 0), leaf = bytes[h] === 13;
        check(leaf || bytes[h] === 5, msg);
        const count = v.getUint16(h + 3), ptr = h + (leaf ? 8 : 12);
        check(ptr + count * 2 <= end, msg);
        const rows = [];
        for (let j = 0; j < count; j++) {
            let pos = base + v.getUint16(ptr + j * 2);
            check(pos >= ptr + count * 2 && pos < end, msg);
            if (!leaf) {
                check(pos + 4 <= end, msg);
                rows.push(...table(v.getUint32(pos), depth + 1));
                continue;
            }
            function readInt() {
                let value = 0;
                for (let k = 0; k < 5; k++) {
                    check(pos < end, msg);
                    const b = bytes[pos++];
                    value = value * 128 + (b & 127);
                    if (b < 128)
                        return value;
                }
                throw Error(msg);
            }
            const size = readInt();
            readInt(); // rowid
            const stop = pos + size, headerEnd = pos + readInt();
            check(size <= page - 35 && stop <= end && headerEnd <= stop, msg);
            const types = [];
            while (pos < headerEnd) {
                check(types.length < 5, msg);
                types.push(readInt());
            }
            check(pos === headerEnd, msg);
            const row = types.map((t) => {
                if (t === 0)
                    return '';
                if (t === 8 || t === 9)
                    return String(t - 8);
                if (t >= 1 && t <= 4) {
                    let x = 0;
                    for (let k = 0; k < t; k++)
                        x = x * 256 + bytes[pos++];
                    check(x < 2 ** (t * 8 - 1), msg);
                    return String(x);
                }
                check(t >= 13 && t % 2 === 1, msg);
                const start = pos;
                pos += (t - 13) / 2;
                check(pos <= stop, msg);
                return decode.decode(bytes.subarray(start, pos));
            });
            check(pos === stop, msg);
            rows.push(row);
        }
        if (!leaf)
            rows.push(...table(v.getUint32(h + 8), depth + 1));
        return rows;
    }
    const schemaRows = table(1);
    check(schemaRows.some((r) => r[1] === 'sections' && r[3] === '2') &&
        schemaRows.some((r) => r[1] === 'roster' &&
            r[3] === '4' &&
            r[4].startsWith('CREATE TABLE roster(student_id TEXT PRIMARY KEY,')), msg);
    const codes = table(2).map((r) => r.join(''));
    check(codes.length === sections.length &&
        sections.every((s) => codes.includes(s)), msg);
    const rows = table(4);
    check(rows.length > 0 &&
        rows.every((r) => r.length === 5 && r[0] && sections.includes(r[1] + r[2]) && r[4]), msg);
    return rows;
}
