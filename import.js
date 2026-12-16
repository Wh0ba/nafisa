import { check, sections, addYear, today, school, zone, title, } from './domain.js';
import { shape, validate } from './backup.js';
export const fields = ['student_id', 'grade', 'section', 'index', 'full_name'];
export const aliases = [
    'معرف الطالبة',
    'الصف',
    'الشعبة',
    'التسلسل',
    'الاسم الكامل',
];
export function csv(input, delimiter = '') {
    const text = input.replace(/^\uFEFF/, '');
    if (!delimiter) {
        const head = text.split(/[\r\n]/)[0].replace(/"[^"]*"/g, '');
        delimiter = [',', ';', '\t', '،'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
    }
    const rows = [];
    let row = [], value = '', quoted = false, closed = false;
    for (let i = 0; i <= text.length; i++) {
        const c = text[i];
        if (quoted) {
            check(c !== undefined, 'اقتباس غير مكتمل');
            if (c !== '"')
                value += c;
            else if (text[i + 1] === '"') {
                value += '"';
                i++;
            }
            else {
                quoted = false;
                closed = true;
            }
        }
        else if (c === delimiter || c === '\n' || c === '\r' || c === undefined) {
            row.push(value.trim());
            value = '';
            closed = false;
            if (c !== delimiter) {
                if (row.length > 1 || row[0])
                    rows.push(row);
                row = [];
                if (c === '\r' && text[i + 1] === '\n')
                    i++;
            }
        }
        else if (c === '"' && !value && !closed)
            quoted = true;
        else {
            check(c !== '"' && !closed, 'صيغة CSV غير صحيحة');
            value += c;
        }
    }
    check(rows.length > 1 && rows.every((r) => r.length === rows[0].length), 'تحققي من الحقول وعدد الأعمدة');
    return rows;
}
export function report(rows) {
    return ('\uFEFF' +
        fields.join(',') +
        '\r\n' +
        rows
            .map((row) => row
            .map((v) => '"' +
            (/^[\s]*[=+@\-\t\r]/.test(v) ? "'" : '') +
            v.replaceAll('"', '""') +
            '"')
            .join(','))
            .join('\r\n'));
}
const normalize = (s) => s.trim().replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
export function seed(data, f) {
    shape(f, 'format schemaVersion schoolName registerTitle timeZone schoolYear sections students attendance');
    check(f.format === 'nafisa-attendance-seed' &&
        f.schemaVersion === 1 &&
        f.schoolName === school &&
        f.registerTitle === title &&
        f.timeZone === zone &&
        Array.isArray(f.sections) &&
        JSON.stringify([...f.sections].sort()) ===
            JSON.stringify([...sections].sort()) &&
        Array.isArray(f.students) &&
        Array.isArray(f.attendance));
    const y = f.schoolYear;
    shape(y, 'label startsOn endsOn');
    const old = data.years.find((x) => x.label === y.label);
    if (old) {
        check(old.startsOn === y.startsOn && old.endsOn === y.endsOn);
        data.settings.year = y.label;
    }
    else
        addYear(data, y);
    const rows = f.students.map((r) => {
        shape(r, fields.join(' '));
        return fields.map((k) => {
            check(typeof r[k] === 'string' ||
                (['grade', 'index'].includes(k) && typeof r[k] === 'number'));
            return String(r[k]);
        });
    });
    const summary = plan(data, rows);
    const year = data.settings.year;
    const active = new Map(data.enrollments
        .filter((x) => x.year === year && x.active)
        .map((x) => [x.id, x.section]));
    const taken = new Set([...data.attendance, ...(data.changes ?? [])]
        .filter((x) => x.year === year)
        .map((x) => JSON.stringify([x.id, x.date])));
    for (const [i, r] of f.attendance.entries()) {
        shape(r, 'student_id date mark');
        const id = normalize(r.student_id), section = active.get(id), key = JSON.stringify([id, r.date]);
        check(section &&
            !taken.has(key) &&
            (r.mark === 'M' || (r.mark === 'G' && r.date <= today())), 'تعارض أو خطأ في سجل الدوام ' + (i + 1));
        taken.add(key);
        data.attendance.push({
            year,
            id,
            section,
            date: r.date,
            mark: r.mark,
            revision: data.settings.revision + 1,
            updated: new Date().toISOString(),
        });
    }
    validate({
        ...data,
        settings: { ...data.settings, revision: data.settings.revision + 1 },
    });
    return summary + ' · سجلات مؤرخة ' + f.attendance.length;
}
export function plan(data, rows) {
    const year = data.settings.year;
    check(year, 'حددي العام الدراسي أولاً');
    const students = new Map(data.students.map((x) => [x.id, x]));
    const current = new Map(data.enrollments.filter((x) => x.year === year).map((x) => [x.id, x]));
    const used = new Set(), lines = new Map();
    let fresh = 0, changed = 0, matched = 0, ambiguous = 0;
    const details = [];
    rows.forEach(([raw, g, c, n, name], i) => {
        const line = 'السطر ' + (i + 2) + ' — ';
        const section = normalize(g) + normalize(c).replace(/^أ$/, 'ا'), index = Number(normalize(n));
        name = name.trim();
        check(/^[123]$/.test(normalize(g)) &&
            sections.includes(section) &&
            /^\d+$/.test(normalize(n)) &&
            Number.isSafeInteger(index) &&
            index > 0 &&
            name, line + 'الصف أو الشعبة أو التسلسل أو الاسم غير صالح');
        const id = normalize(raw) || crypto.randomUUID();
        check(!used.has(id), line + 'معرف مكرر');
        used.add(id);
        lines.set(id, i + 2);
        const student = students.get(id), e = current.get(id);
        let note = '';
        if (student) {
            matched++;
            if (student.name !== name ||
                (e && (!e.active || e.section !== section || e.index !== index))) {
                changed++;
                note =
                    'تغيير من ' +
                        student.name +
                        ' ' +
                        (e?.section ?? '') +
                        ' ' +
                        (e?.index ?? '');
            }
            student.name = name;
        }
        else {
            fresh++;
            if (!raw && data.students.some((s) => s.name === name)) {
                ambiguous++;
                note = 'اسم مشابه، ستنشأ هوية مستقلة';
            }
            data.students.push({ id, name, created: new Date().toISOString() });
        }
        const enrollment = { year, id, section, index, active: true };
        if (e)
            Object.assign(e, enrollment);
        else
            data.enrollments.push(enrollment);
        details.push([i + 2, id, section, index, name, note].join(' · '));
    });
    const slots = new Map();
    for (const e of data.enrollments)
        if (e.year === year && e.active) {
            const k = e.section + '/' + e.index, other = slots.get(k);
            check(!other, 'تسلسل مكرر ' +
                k +
                ' في السطر ' +
                (lines.get(e.id) ?? lines.get(other)));
            slots.set(k, e.id);
        }
    validate(data);
    return (year +
        ' | جديدة ' +
        fresh +
        ' · مطابقة ' +
        matched +
        ' · تغييرات ' +
        changed +
        ' · ملتبسة ' +
        ambiguous +
        ' · مؤرشفة ' +
        [...current.values()].filter((e) => !e.active).length +
        ' · مكررة 0\n' +
        details.join('\n'));
}
