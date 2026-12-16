import { check, openDay, sections } from './domain.js';
import { encode, limit } from './backup.js';
// Conservative app policy for a single chat message, not a WhatsApp API limit.
export const chatLimit = 4000;
const invalid = 'نص التغييرات غير مكتمل أو تالف';
const sizeError = 'التغييرات كبيرة جداً، أرسلي كل شعبة على حدة أو احفظي نسخة كاملة';
async function transform(bytes, compress) {
    const stream = new Blob([bytes])
        .stream()
        .pipeThrough(compress
        ? new CompressionStream('gzip')
        : new DecompressionStream('gzip'));
    const reader = stream.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        size += value.length;
        if (size > limit) {
            await reader.cancel();
            throw Error(sizeError);
        }
        chunks.push(value);
    }
    const out = new Uint8Array(size);
    let pos = 0;
    for (const chunk of chunks) {
        out.set(chunk, pos);
        pos += chunk.length;
    }
    return out;
}
export async function encodeEdits(edits) {
    check(edits.length, 'لا توجد تغييرات جديدة للإرسال');
    check(edits.length <= 150000, sizeError);
    check(typeof CompressionStream !== 'undefined', 'الضغط غير مدعوم، حدّثي المتصفح أو احفظي نسخة كاملة');
    // Use positional tuples and the same student ID for all of her dates.
    // The gzip footer protects against accidental truncation or corruption.
    const ids = [...new Set(edits.map((e) => e.id))];
    const index = new Map(ids.map((id, i) => [id, i]));
    const rows = edits.map((e) => [
        e.year,
        index.get(e.id),
        e.section,
        e.date,
        e.mark,
        Date.parse(e.updated),
        e.revision,
    ]);
    const bytes = new TextEncoder().encode(JSON.stringify(['nafisa-delta', 1, ids, rows]));
    check(bytes.length <= limit, sizeError);
    return encode((await transform(bytes, true)).buffer);
}
export async function decodeEdits(text) {
    check(typeof DecompressionStream !== 'undefined', 'يلزم تحديث المتصفح لقراءة التغييرات');
    check(text.length <= Math.ceil(limit / 3) * 4 &&
        text.length % 4 === 0 &&
        text.startsWith('H4sI'), invalid);
    let data;
    try {
        const binary = atob(text);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < bytes.length; i++)
            bytes[i] = binary.charCodeAt(i);
        const raw = await transform(bytes, false);
        data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    }
    catch {
        throw Error(invalid);
    }
    check(Array.isArray(data) &&
        data.length === 4 &&
        data[0] === 'nafisa-delta' &&
        data[1] === 1, invalid);
    const [, , ids, rows] = data;
    const validText = (s) => typeof s === 'string' &&
        s.trim() === s &&
        s.length > 0 &&
        s.length <= 512 &&
        !s.includes('\0');
    check(Array.isArray(rows) &&
        rows.length > 0 &&
        rows.length <= 150000 &&
        Array.isArray(ids) &&
        ids.length <= rows.length &&
        ids.every(validText) &&
        new Set(ids).size === ids.length, invalid);
    const seen = new Set();
    return rows.map((row) => {
        check(Array.isArray(row) && row.length === 7, invalid);
        const [year, i, section, date, mark, time, revision] = row;
        check(validText(year) &&
            Number.isInteger(i) &&
            i >= 0 &&
            i < ids.length &&
            sections.includes(section) &&
            openDay(date) &&
            (mark === 'G' || mark === 'M' || mark === null) &&
            Number.isSafeInteger(time) &&
            time >= 0 &&
            time <= Date.now() + 300000 &&
            Number.isSafeInteger(revision) &&
            revision >= 0, invalid);
        const key = JSON.stringify([year, i, date]);
        check(!seen.has(key), invalid);
        seen.add(key);
        return {
            year,
            id: ids[i],
            section,
            date,
            mark,
            updated: new Date(time).toISOString(),
            revision,
        };
    });
}
