import { check } from './domain.js';
import { info, replace, snapshot } from './db.js';
import { validate } from './backup.js';
import { button, el, input, field } from './ui.js';
const host = 'https://192.168.0.150:8443';
const desktop = location.origin === 'http://127.0.0.1:4175';
const keyName = 'nafisa-home-key';
function baseline(value) {
    return new Promise((ok, no) => {
        const open = indexedDB.open('nafisa-sync', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('state');
        open.onerror = () => no(open.error);
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('state', value === undefined ? 'readonly' : 'readwrite');
            const store = tx.objectStore('state');
            const req = value === undefined
                ? store.get('last')
                : value === null
                    ? store.delete('last')
                    : store.put(value, 'last');
            tx.oncomplete = () => {
                db.close();
                ok(value === undefined ? req.result : undefined);
            };
            tx.onabort = () => {
                db.close();
                no(tx.error);
            };
        };
    });
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const entries = (d) => [
    ...d.attendance,
    ...(d.changes ?? []).filter((e) => e.mark === null),
];
const editKey = (e) => JSON.stringify([e.year, e.id, e.date]);
const shared = (d) => [
    d.years,
    d.sections,
    d.students,
    d.enrollments,
    d.attendance,
    d.changes ?? [],
];
export function merge(base, here, remote, choose) {
    const result = {
        ...here,
        settings: { ...here.settings },
        attendance: [],
        changes: [],
    };
    function combine(left, right, old, key, view, describe, label) {
        const map = (items) => new Map(items.map((x) => [key(x), x]));
        const l = map(left), r = map(right), b = map(old ?? []);
        return Array.from(new Set([...l.keys(), ...r.keys()]))
            .sort()
            .map((k) => {
            const x = l.get(k), y = r.get(k), z = b.get(k);
            if (!x)
                return y;
            if (!y)
                return x;
            if (same(view(x), view(y)))
                return x instanceof Object &&
                    'updated' in x &&
                    y instanceof Object &&
                    'updated' in y &&
                    String(x.updated) > String(y.updated)
                    ? x
                    : y;
            if (z && same(view(x), view(z)))
                return y;
            if (z && same(view(y), view(z)))
                return x;
            return choose(label(x), describe(x), describe(y)) ? x : y;
        });
    }
    result.years = combine(here.years, remote.years, base?.years, (x) => x.label, (x) => x, (x) => x.startsOn + ' – ' + x.endsOn, (x) => x.label);
    result.sections = combine(here.sections, remote.sections, base?.sections, (x) => JSON.stringify([x.year, x.code]), (x) => x, (x) => x.code, (x) => x.year);
    result.students = combine(here.students, remote.students, base?.students, (x) => x.id, (x) => x.name, (x) => x.name, () => 'اسم الطالبة');
    const names = new Map(result.students.map((s) => [s.id, s.name]));
    const enrollment = (x) => x.section + ' / ' + x.index + (x.active ? '' : ' مؤرشفة');
    result.enrollments = combine(here.enrollments, remote.enrollments, base?.enrollments, (x) => JSON.stringify([x.year, x.id]), enrollment, enrollment, (x) => x.year + ' ' + names.get(x.id));
    const glyph = (x) => x.mark === 'G' ? 'غ' : x.mark === 'M' ? 'م' : 'فارغ';
    const edits = combine(entries(here), entries(remote), base && entries(base), editKey, (x) => x.mark, glyph, (x) => names.get(x.id) + ' ' + x.date);
    for (const e of edits) {
        if (e.mark === null)
            result.changes.push({ ...e, pending: 0 });
        else
            result.attendance.push({ ...e, mark: e.mark });
    }
    result.settings.revision = Math.max(here.settings.revision, remote.settings.revision);
    validate(result);
    return result;
}
export function setupSync(show, refresh, idle) {
    const control = button('مزامنة', settings);
    control.className = 'sync';
    document.querySelector('footer').prepend(control);
    let key = '';
    if (!desktop)
        try {
            key = localStorage.getItem(keyName) ?? '';
        }
        catch { }
    let busy = false, paused = false, previous;
    const dialog = document.querySelector('dialog');
    function settings() {
        const value = input('text', key);
        value.setAttribute('autocapitalize', 'none');
        value.dir = 'ltr';
        value.autocomplete = 'off';
        value.spellcheck = false;
        const msg = el('p');
        const run = button('مزامنة الآن', async () => {
            if (busy)
                return;
            if (!desktop) {
                const entered = value.value.trim().toLowerCase();
                if (!/^[a-f0-9]{24}$/.test(entered)) {
                    msg.textContent = 'أدخلي رمز الحاسوب المكوّن من 24 خانة';
                    return;
                }
                key = entered;
            }
            dialog.close();
            paused = false;
            await sync(true);
        });
        const controls = desktop
            ? [
                el('p', 'رمز ربط الهاتف'),
                el('code', key),
                button('نسخ الرمز', async () => {
                    await navigator.clipboard.writeText(key);
                    msg.textContent = 'تم النسخ';
                }),
            ]
            : [field('رمز الربط من الحاسوب', value)];
        if (!desktop && key)
            controls.push(button('فصل الحاسوب', async () => {
                if (busy)
                    return;
                key = '';
                localStorage.removeItem(keyName);
                previous = undefined;
                await baseline(null);
                dialog.close();
                control.textContent = 'مزامنة';
            }));
        show('مزامنة الشبكة المنزلية', el('p', '192.168.0.150 · افتحي التطبيق على الجهازين. تتزامن الأسماء والشعب والغيابات تلقائياً أثناء الاتصال.'), ...controls, msg, run);
    }
    async function api(path, init = {}) {
        const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
        try {
            const r = await fetch((desktop ? '' : host) + path, {
                ...init,
                cache: 'no-store',
                credentials: 'omit',
                redirect: 'error',
                signal: abort.signal,
                headers: { Authorization: 'Bearer ' + key, ...init.headers },
            });
            check(r.ok, r.status === 401
                ? 'رمز الربط غير صحيح'
                : r.status === 409
                    ? 'تغيّر السجل، أعيدي المزامنة'
                    : 'تعذر الاتصال بالحاسوب');
            return r;
        }
        finally {
            clearTimeout(timer);
        }
    }
    async function sync(manual = false) {
        if (!key ||
            busy ||
            document.hidden ||
            dialog.open ||
            (paused && !manual) ||
            (!manual && document.activeElement?.matches('input,select')))
            return;
        busy = true;
        try {
            await idle();
            previous ??= await baseline();
            const state = await info();
            if (previous?.token === state.app.token &&
                (await (await api('/version')).text()) === previous.version) {
                control.textContent = 'متزامن ✓';
                return;
            }
            const response = await api('/sync');
            const remote = await response.json();
            let version = response.headers.get('X-Version');
            check(version);
            if (remote)
                validate(remote);
            const here = await snapshot();
            const decide = (label, a, b) => {
                if (!manual) {
                    paused = true;
                    throw Error('تعارض · مزامنة');
                }
                if (confirm(label +
                    '\nهذا الجهاز ' +
                    a +
                    ' / السجل المشترك ' +
                    b +
                    '\nاعتماد قيمة هذا الجهاز؟ '))
                    return true;
                if (confirm(label + '\nاعتماد قيمة السجل المشترك؟ ' + b))
                    return false;
                paused = true;
                throw Error('ألغيت المزامنة');
            };
            const merged = remote ? merge(previous?.base, here, remote, decide) : here;
            const pull = !same(shared(merged), shared(here));
            const push = !remote || !same(shared(merged), shared(remote));
            if (push) {
                check(!dialog.open);
                version = await (await api('/sync', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'If-Match': version,
                    },
                    body: JSON.stringify(merged),
                })).text();
            }
            let settings = here.settings;
            if (pull) {
                check(!dialog.open);
                settings = await replace(merged, here.settings.token, true);
            }
            const base = { version, token: settings.token, base: merged };
            await baseline(base);
            previous = base;
            if (pull)
                await refresh();
            if (!desktop && localStorage.getItem(keyName) !== key)
                localStorage.setItem(keyName, key);
            control.textContent = 'متزامن ✓';
        }
        catch (e) {
            const why = e instanceof Error && /[ء-ي]/.test(e.message)
                ? e.message
                : 'تعذر الاتصال بالحاسوب. تحققي من الشبكة والشهادة.';
            control.textContent = paused ? 'تعارض · مزامنة' : 'مزامنة · غير متصل';
            if (manual)
                show('المزامنة', el('p', why), button('إعدادات الربط', settings));
        }
        finally {
            busy = false;
        }
    }
    async function poll() {
        if (desktop && !key) {
            try {
                const r = await fetch('/pair', { cache: 'no-store' });
                if (r.ok)
                    key = await r.text();
            }
            catch { }
        }
        await sync();
    }
    void poll();
    setInterval(poll, 5000);
    window.addEventListener('online', poll);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden)
            void poll();
    });
}
