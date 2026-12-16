import { check, days, sections, openDay } from './domain.js';
export const limit = 20 * 1024 * 1024;
export function shape(x, fields) {
    check(x &&
        typeof x === 'object' &&
        !Array.isArray(x) &&
        JSON.stringify(Object.keys(x).sort()) ===
            JSON.stringify(fields.split(' ').sort()), 'بنية الملف غير صحيحة');
}
const str = (s) => typeof s === 'string' &&
    s.length <= 512 &&
    s.trim() === s &&
    s.length > 0 &&
    !s.includes('\0');
const num = (v) => Number.isSafeInteger(v) && v >= 0;
const instant = (s) => str(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
function unique(set, ...values) {
    const key = JSON.stringify(values);
    check(!set.has(key), 'تكرار في السجلات');
    set.add(key);
}
export function validate(d) {
    shape(d, 'settings years sections students enrollments attendance' +
        ('changes' in d ? ' changes' : ''));
    const a = d.settings;
    shape(a, 'year label reset arabic revision saved confirmed stamp token');
    check(str(a.label) &&
        str(a.token) &&
        typeof a.reset === 'boolean' &&
        typeof a.arabic === 'boolean' &&
        num(a.revision) &&
        a.revision < Number.MAX_SAFE_INTEGER - 1 &&
        num(a.saved) &&
        a.saved <= a.revision &&
        num(a.stamp) &&
        (a.confirmed === '' || instant(a.confirmed)));
    for (const [k, v] of Object.entries(d))
        if (k !== 'settings')
            check(Array.isArray(v));
    const years = new Map();
    for (const y of d.years) {
        shape(y, 'label startsOn endsOn');
        check(str(y.label) &&
            !years.has(y.label) &&
            ![...years.values()].some((x) => x.startsOn <= y.endsOn && x.endsOn >= y.startsOn));
        days(y);
        years.set(y.label, y);
    }
    check(years.size ? years.has(a.year) : a.year === '');
    const codes = new Set(), ids = new Set(), members = new Set(), slots = new Set(), marks = new Set();
    for (const x of d.sections) {
        shape(x, 'year code');
        check(years.has(x.year) && sections.includes(x.code));
        unique(codes, x.year, x.code);
    }
    check(codes.size === years.size * sections.length);
    for (const x of d.students) {
        shape(x, 'id name created');
        check(str(x.id) && str(x.name) && instant(x.created) && !ids.has(x.id));
        ids.add(x.id);
    }
    for (const x of d.enrollments) {
        shape(x, 'year id section index active');
        check(years.has(x.year) &&
            ids.has(x.id) &&
            sections.includes(x.section) &&
            num(x.index) &&
            x.index > 0 &&
            typeof x.active === 'boolean');
        unique(members, x.year, x.id);
        if (x.active)
            unique(slots, x.year, x.section, x.index);
    }
    for (const x of d.attendance) {
        shape(x, 'year id date section mark updated revision');
        const y = years.get(x.year);
        check(y &&
            members.has(JSON.stringify([x.year, x.id])) &&
            sections.includes(x.section) &&
            openDay(x.date) &&
            x.date >= y.startsOn &&
            x.date <= y.endsOn &&
            instant(x.updated) &&
            num(x.revision) &&
            x.revision <= a.revision &&
            (x.mark === 'G' || x.mark === 'M'));
        unique(marks, x.year, x.id, x.date);
    }
    if (d.changes) {
        const seen = new Set();
        const records = new Map(d.attendance.map((r) => [JSON.stringify([r.year, r.id, r.date]), r]));
        for (const c of d.changes) {
            shape(c, 'year id date section mark updated revision pending');
            const y = years.get(c.year);
            const r = records.get(JSON.stringify([c.year, c.id, c.date]));
            check(y &&
                members.has(JSON.stringify([c.year, c.id])) &&
                sections.includes(c.section) &&
                openDay(c.date) &&
                c.date >= y.startsOn &&
                c.date <= y.endsOn &&
                instant(c.updated) &&
                num(c.revision) &&
                c.revision <= a.revision &&
                (c.pending === 0 || c.pending === 1));
            if (c.mark === null)
                check(!r);
            else
                check(c.pending === 1 &&
                    r &&
                    r.mark === c.mark &&
                    r.section === c.section &&
                    r.updated === c.updated &&
                    r.revision === c.revision);
            unique(seen, c.year, c.id, c.date);
        }
    }
}
const bytes = (s) => new TextEncoder().encode(s);
export function encode(b) {
    const a = new Uint8Array(b);
    let s = '';
    for (let i = 0; i < a.length; i += 8192)
        s += String.fromCharCode(...a.subarray(i, i + 8192));
    return btoa(s);
}
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function canonical(v) {
    if (Array.isArray(v))
        return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object')
        return ('{' +
            Object.keys(v)
                .sort()
                .map((k) => JSON.stringify(k) + ':' + canonical(Reflect.get(v, k)))
                .join(',') +
            '}');
    return JSON.stringify(v);
}
const hash = async (v) => encode(await crypto.subtle.digest('SHA-256', bytes(canonical(v))));
const counts = (d) => ({
    years: d.years.length,
    sections: d.sections.length,
    students: d.students.length,
    enrollments: d.enrollments.length,
    attendance: d.attendance.length,
    ...(d.changes ? { changes: d.changes.length } : {}),
});
const meta = {
    format: 'nafisa-encrypted',
    schemaVersion: 1,
    algorithm: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations: 600000,
};
async function cipher(pass, salt, iv) {
    check(pass.length >= 8 && decode(salt).length === 16 && decode(iv).length === 12);
    const base = await crypto.subtle.importKey('raw', bytes(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: decode(salt),
        iterations: meta.iterations,
    }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return {
        key,
        params: {
            name: 'AES-GCM',
            iv: decode(iv),
            additionalData: bytes(canonical({ ...meta, salt, iv })),
        },
    };
}
export async function pack(data, pass) {
    validate(data);
    const body = {
        format: 'nafisa-attendance-backup',
        schemaVersion: 1,
        appVersion: '1.0',
        exportAt: new Date().toISOString(),
        recordCounts: counts(data),
        data,
    };
    let output = JSON.stringify({ ...body, checksum: await hash(body) });
    if (pass) {
        const random = (n) => encode(crypto.getRandomValues(new Uint8Array(n)).buffer);
        const salt = random(16), iv = random(12);
        const { key, params } = await cipher(pass, salt, iv);
        output = JSON.stringify({
            ...meta,
            salt,
            iv,
            ciphertext: encode(await crypto.subtle.encrypt(params, key, bytes(output))),
        });
    }
    check(bytes(output).length <= limit, 'حجم النسخة أكبر من الحد');
    return output;
}
export async function unpack(raw, pass) {
    check(bytes(raw).length <= limit);
    let obj = JSON.parse(raw);
    if (obj.format === meta.format) {
        shape(obj, 'format schemaVersion algorithm kdf iterations salt iv ciphertext');
        const { salt, iv, ciphertext, ...header } = obj;
        check(canonical(header) === canonical(meta) &&
            typeof salt === 'string' &&
            salt.length === 24 &&
            typeof iv === 'string' &&
            iv.length === 16 &&
            typeof ciphertext === 'string');
        const { key, params } = await cipher(pass, salt, iv);
        obj = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(params, key, decode(ciphertext))));
    }
    shape(obj, 'format schemaVersion appVersion exportAt recordCounts data checksum');
    const { checksum, ...body } = obj;
    check(body.format === 'nafisa-attendance-backup' &&
        body.schemaVersion === 1 &&
        str(body.appVersion) &&
        instant(body.exportAt) &&
        checksum === (await hash(body)), 'نسخة تالفة أو إصدار غير مدعوم');
    validate(body.data);
    check(canonical(body.recordCounts) === canonical(counts(body.data)));
    return body;
}
