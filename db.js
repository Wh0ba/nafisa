import { check, initial, sections, schoolYear, openDay, today, } from './domain.js';
let db;
const keys = {
    settings: 'key',
    years: 'label',
    sections: ['year', 'code'],
    students: 'id',
    enrollments: ['year', 'id'],
    attendance: ['year', 'id', 'date'],
    changes: ['year', 'id', 'date'],
};
const names = Object.keys(keys);
function request(r) {
    return new Promise((ok, no) => {
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
    });
}
export async function start() {
    const r = indexedDB.open('nafisa', 4);
    r.onupgradeneeded = (e) => {
        const b = r.result;
        if (e.oldVersion < 1) {
            for (const n of names)
                if (n !== 'changes')
                    b.createObjectStore(n, { keyPath: keys[n] });
            const t = r.transaction;
            t.objectStore('settings').put({ ...initial(), key: 'app' });
            t.objectStore('enrollments').createIndex('class', ['year', 'section']);
            t.objectStore('attendance').createIndex('date', ['year', 'date']);
        }
        const a = r.transaction.objectStore('attendance');
        if (e.oldVersion < 4) {
            const changes = b.createObjectStore('changes', { keyPath: keys.changes });
            changes.createIndex('pending', ['pending', 'year', 'id']);
            // A legacy installation has no delivery history. Its current marks
            // are pending until the operator confirms the first incremental export.
            const cursor = a.openCursor();
            cursor.onsuccess = () => {
                const item = cursor.result;
                if (item) {
                    changes.add({ ...item.value, pending: 1 });
                    item.continue();
                }
            };
        }
        if (e.oldVersion < 2) {
            a.createIndex('student', ['year', 'id']);
            a.createIndex('origin', ['year', 'section', 'date']);
        }
        if (e.oldVersion < 3)
            a.createIndex('yearStudentMark', ['year', 'id', 'mark', 'date']);
    };
    db = await request(r);
    db.onversionchange = () => db.close();
}
async function run(write, fn) {
    const t = db.transaction(names, write ? 'readwrite' : 'readonly');
    const done = new Promise((ok, no) => {
        t.oncomplete = () => ok();
        t.onabort = () => no(t.error);
    });
    try {
        const result = await fn((n) => t.objectStore(n));
        await done;
        return result;
    }
    catch (e) {
        try {
            t.abort();
        }
        catch { }
        await done.catch(() => { });
        throw e;
    }
}
async function settings(s) {
    const { key, ...rest } = await request(s('settings').get('app'));
    return rest;
}
export const info = () => run(false, async (s) => ({
    app: await settings(s),
    years: await request(s('years').getAll()),
    empty: !(await request(s('students').count())),
}));
export const snapshot = () => run(false, async (s) => Object.fromEntries(await Promise.all(names.map(async (n) => [
    n,
    n === 'settings' ? await settings(s) : await request(s(n).getAll()),
]))));
export const roster = (year, section) => run(false, async (s) => {
    const rows = await request(s('enrollments').index('class').getAll([year, section]));
    const index = s('attendance').index('yearStudentMark');
    const through = today();
    return Promise.all(rows
        .filter((x) => x.active)
        .sort((a, b) => a.index - b.index)
        .map(async (x) => ({
        ...x,
        absences: await request(index.count(IDBKeyRange.bound([year, x.id, 'G', ''], [year, x.id, 'G', through]))),
        ...(await request(s('students').get(x.id))),
    })));
});
export const windowMarks = (year, a, b) => run(false, (s) => request(s('attendance')
    .index('date')
    .getAll(IDBKeyRange.bound([year, a], [year, b]))));
async function commit(token, change, dirty = true) {
    return run(true, async (s) => {
        const old = await settings(s);
        check(old.token === token, 'تغيّرت البيانات في نافذة أخرى، أعيدي التحميل');
        const a = await change(s, old);
        if (dirty)
            a.revision++;
        a.token = crypto.randomUUID();
        a.stamp = Math.max(Date.now(), old.stamp);
        s('settings').put({ ...a, key: 'app' });
        return a;
    });
}
export const configure = (a, dirty = true) => commit(a.token, async () => ({ ...a }), dirty);
export const replace = (data, token, restore = false) => commit(token, async (s, current) => {
    if (!restore)
        check(current.revision === data.settings.revision);
    for (const n of names)
        if (n !== 'settings') {
            if (n === 'changes') {
                if (restore) {
                    s(n).clear();
                    for (const edit of data.changes ??
                        data.attendance.map((x) => ({ ...x, pending: 1 })))
                        s(n).add(edit);
                }
            }
            else if (restore) {
                s(n).clear();
                for (const x of data[n])
                    s(n).add(x);
            }
            else if (n === 'attendance') {
                // Only seed records get the new revision. Roster changes never rewrite marks.
                for (const x of data.attendance)
                    if (x.revision === current.revision + 1) {
                        s(n).add(x);
                        s('changes').put({ ...x, pending: 1 });
                    }
            }
            else
                for (const x of data[n])
                    s(n).put(x);
        }
    return { ...data.settings };
});
export function mark(token, id, date, section, from, to) {
    return commit(token, async (s, a) => {
        const year = a.year;
        const y = await request(s('years').get(year));
        const e = await request(s('enrollments').get([year, id]));
        check(e.active &&
            section === e.section &&
            openDay(date) &&
            date >= y.startsOn &&
            date <= y.endsOn &&
            (to === null || to === 'M' || (to === 'G' && date <= today())));
        const store = s('attendance'), key = [year, id, date];
        const old = await request(store.get(key));
        check((old?.mark ?? null) === from);
        const prior = old ?? (await request(s('changes').get(key)));
        // Ensure rapid consecutive edits are strictly ordered even within one ms.
        const updated = new Date(Math.max(Date.now(), prior ? Date.parse(prior.updated) + 1 : 0)).toISOString();
        const edit = {
            year,
            id,
            date,
            section,
            mark: to,
            updated,
            revision: a.revision + 1,
        };
        if (!to)
            store.delete(key);
        else
            store.put(edit);
        s('changes').put({ ...edit, pending: 1 });
        return a;
    });
}
// Only switch automatically on launch or at the Baghdad school-year boundary.
// Existing custom ranges from previous versions retain their original records.
export function selectCurrentYear(date = today()) {
    const target = schoolYear(date);
    return run(true, async (s) => {
        const a = await settings(s);
        const years = await request(s('years').getAll());
        const existing = years.find((y) => y.label === target.label ||
            (y.startsOn <= target.endsOn && y.endsOn >= target.startsOn));
        if (existing?.label === a.year)
            return;
        if (!existing) {
            s('years').add(target);
            for (const code of sections)
                s('sections').add({ year: target.label, code });
            if (years.length)
                a.revision++;
        }
        a.year = existing?.label ?? target.label;
        a.token = crypto.randomUUID();
        s('settings').put({ ...a, key: 'app' });
    });
}
const keyOf = (e) => [e.year, e.id, e.date];
function pendingScope(s, scope) {
    return request(s('enrollments').index('class').getAll([scope.year, scope.section]));
}
export function hasPending(scope) {
    return run(false, async (s) => {
        const index = s('changes').index('pending');
        const members = await pendingScope(s, scope);
        const keys = await Promise.all(members
            .filter((r) => r.active)
            .map((r) => request(index.getKey([1, r.year, r.id]))));
        return keys.some((k) => k !== undefined);
    });
}
export function pendingEdits(scope) {
    return run(false, async (s) => {
        const index = s('changes').index('pending');
        if (!scope)
            return request(index.getAll(IDBKeyRange.bound([1], [1, []])));
        const rows = await pendingScope(s, scope);
        const lists = await Promise.all(rows
            .filter((r) => r.active)
            .map((r) => request(index.getAll([1, r.year, r.id]))));
        return lists.flat();
    });
}
// Acknowledgement is independent of local backup confirmation. Only the
// exact versions that were shared may leave the queue.
export function acknowledge(batch) {
    return run(true, async (s) => {
        const store = s('changes');
        await Promise.all(batch.map(async (edit) => {
            const key = keyOf(edit);
            const current = await request(store.get(key));
            if (!current?.pending ||
                current.updated !== edit.updated ||
                current.revision !== edit.revision ||
                current.mark !== edit.mark)
                return;
            if (edit.mark === null)
                store.put({ ...current, pending: 0 });
            else
                store.delete(key);
        }));
    });
}
export function previewEdits(edits) {
    return run(false, async (s) => {
        const a = await settings(s);
        const years = new Map((await request(s('years').getAll())).map((y) => [y.label, y]));
        const members = new Map((await request(s('enrollments').getAll())).map((e) => [
            JSON.stringify([e.year, e.id]),
            e,
        ]));
        const people = new Map((await request(s('students').getAll())).map((x) => [
            x.id,
            x.name,
        ]));
        const decisions = await Promise.all(edits.map(async (edit) => {
            const y = years.get(edit.year);
            const member = members.get(JSON.stringify([edit.year, edit.id]));
            check(y && member && people.has(edit.id), 'العام أو معرّف الطالبة غير موجود. استوردي قائمة الأسماء المطابقة أولاً.');
            check(edit.date >= y.startsOn &&
                edit.date <= y.endsOn &&
                openDay(edit.date), 'تاريخ خارج العام الدراسي');
            const key = keyOf(edit);
            const [row, change] = await Promise.all([
                request(s('attendance').get(key)),
                request(s('changes').get(key)),
            ]);
            const prior = change ?? row;
            if (prior && prior.updated >= edit.updated) {
                if (prior.updated === edit.updated && prior.mark !== edit.mark)
                    return { status: 'conflict' };
                return { status: 'skip' };
            }
            check(edit.mark !== 'G' || edit.date <= today(), 'لا يمكن استيراد غياب مستقبلي');
            const glyph = (m) => m === 'G' ? 'غ' : m === 'M' ? 'م' : 'فارغ';
            const conflict = change?.pending === 1 && prior?.mark !== edit.mark;
            const detail = [
                member.section,
                people.get(edit.id),
                edit.date,
                glyph(prior?.mark ?? null) + ' ← ' + glyph(edit.mark),
                conflict ? 'تعديل محلي غير مرسل' : '',
            ].join(' · ');
            return { status: 'apply', edit, detail, conflict };
        }));
        const updates = decisions.filter((d) => d.status === 'apply');
        return {
            token: a.token,
            updates: updates.map((d) => d.edit),
            details: updates.map((d) => d.detail),
            unsent: updates.some((d) => d.conflict),
            skipped: decisions.filter((d) => d.status === 'skip').length,
            conflicts: decisions.filter((d) => d.status === 'conflict').length,
        };
    });
}
export function applyEdits(plan) {
    check(plan.updates.length);
    return commit(plan.token, async (s, a) => {
        for (const edit of plan.updates) {
            const row = { ...edit, revision: a.revision + 1 };
            const key = keyOf(row);
            if (row.mark === null) {
                s('attendance').delete(key);
                s('changes').put({ ...row, pending: 0 });
            }
            else {
                check(row.mark !== 'G' || row.date <= today());
                s('attendance').put(row);
                s('changes').delete(key);
            }
        }
        return a;
    });
}
