import { check, iraq, sections } from './domain.js';
import { snapshot, replace, configure, info } from './db.js';
import { csv, fields, aliases, plan, seed } from './import.js';
import { pack, unpack, limit } from './backup.js';
import { database, dbLimit, readDatabase, rosterRows } from './sqlite.js';
import { el, button, input, field } from './ui.js';
function download(file) {
    const a = el('a', 'حفظ في الملفات');
    a.download = file.name;
    a.href = URL.createObjectURL(file);
    const observer = new MutationObserver(() => {
        if (!a.isConnected) {
            observer.disconnect();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        }
    });
    observer.observe(document.body, {
        childList: true,
        subtree: true,
    });
    return a;
}
export function openFiles(ctx) {
    const { show, app, changed } = ctx;
    if (ctx.mode !== 'import')
        return sendDatabase(ctx);
    const pass = input('password'), message = el('p');
    message.setAttribute('role', 'status');
    pass.autocomplete = 'new-password';
    const password = field('كلمة مرور النسخة القديمة', pass);
    password.hidden = true;
    function fileReset() {
        pass.value = '';
        password.hidden = true;
    }
    function task(text, fn) {
        const b = button(text, async () => {
            b.disabled = true;
            message.textContent = 'يرجى الانتظار';
            try {
                await fn();
                if (message.textContent === 'يرجى الانتظار')
                    message.textContent = '';
            }
            catch (e) {
                message.textContent =
                    e instanceof Error && /[ء-ي]/.test(e.message)
                        ? e.message
                        : 'تعذرت العملية. تحققي من الملف والمساحة';
            }
            finally {
                b.disabled = false;
            }
        });
        return b;
    }
    const select = el('select');
    for (const s of sections)
        select.add(new Option(s, s, false, false));
    const file = input('file');
    // Leave the native picker unrestricted. Validate selected files locally.
    const databaseName = /\.(db|sqlite|sqflite|sqlite3)$/i;
    file.onchange = () => {
        fileReset();
        message.textContent = '';
        if (databaseName.test(file.files?.[0]?.name ?? ''))
            read.click();
    };
    function preview(data, summary, restore = false) {
        const view = el('pre', summary);
        const confirmButton = task(restore ? 'استبدال جميع البيانات' : 'اعتماد الاستيراد', async () => {
            if (!confirm(restore
                ? 'تأكيد حذف البيانات الحالية واستبدالها بالنسخة كاملة؟'
                : 'اعتماد الأسماء والتغييرات والنقل المعروض؟ ستتغير الأسماء لكل الأعوام.'))
                return;
            if (restore) {
                data.settings.saved = 0;
                data.settings.confirmed = '';
            }
            await replace(data, app.token, restore);
            await changed();
        });
        show('معاينة', view, message, confirmButton, button('تصحيح واختيار ملف آخر', () => openFiles(ctx)), button('حفظ البيانات الحالية أولاً', () => openFiles({ ...ctx, mode: 'save' })));
    }
    const read = task('قراءة الملف', async () => {
        const f = file.files?.[0];
        check(f && f.size <= dbLimit, 'اختاري ملفاً حتى 20 ميغابايت');
        const contents = await f.arrayBuffer();
        const isDB = databaseName.test(f.name) ||
            new TextDecoder().decode(contents.slice(0, 15)) === 'SQLite format 3';
        check(isDB || f.size <= limit);
        if (isDB && new DataView(contents).getUint32(60) === 0) {
            const rows = rosterRows(contents);
            const data = await snapshot();
            preview(data, plan(data, rows));
            return;
        }
        const raw = isDB
            ? readDatabase(contents)
            : new TextDecoder('utf-8', { fatal: true }).decode(contents);
        const secret = pass.value;
        pass.value = '';
        if (raw.trimStart().startsWith('{')) {
            const obj = JSON.parse(raw);
            if (obj.format === 'nafisa-encrypted' && !secret) {
                password.hidden = false;
                pass.focus();
                message.textContent = 'أدخلي كلمة مرور النسخة القديمة';
                return;
            }
            if (obj.format === 'nafisa-attendance-seed') {
                const data = await snapshot();
                preview(data, seed(data, obj));
            }
            else {
                const { data, exportAt } = await unpack(raw, secret);
                preview(data, [
                    'إصدار 1',
                    exportAt,
                    'الأعوام ' + data.years.length,
                    'الشعب ' + data.sections.length,
                    'الطالبات ' + data.students.length,
                    'التسجيلات ' + data.enrollments.length,
                    'السجلات المؤرخة ' + data.attendance.length,
                ].join('\n'), true);
            }
            return;
        }
        check(app.year, 'حددي العام الدراسي أولاً');
        const [head, ...rows] = csv(raw);
        for (const [i, h] of head.entries())
            if (['year', 'school_year', 'العام الدراسي'].includes(h)) {
                const bad = rows.findIndex((r) => r[i] !== app.year);
                check(bad < 0, 'العام غير مطابق في السطر ' + (bad + 2));
            }
        const maps = fields.map((key, i) => {
            const s = el('select');
            s.add(new Option(i === 0
                ? 'توليد معرف جديد'
                : i < 3
                    ? 'من الشعبة المختارة'
                    : 'اختاري العمود', ''));
            head.forEach((h, j) => s.add(new Option(h, String(j), false, h === key || h === aliases[i])));
            return s;
        });
        show('مطابقة الأعمدة', el('p', rows[0].join(' · ')), ...maps.map((s, i) => field(aliases[i], s)), field('عند غياب الصف أو الشعبة', select), message, task('معاينة', async () => {
            const used = maps.map((s) => s.value).filter(Boolean);
            check(new Set(used).size === used.length, 'تكرار في مطابقة الأعمدة');
            const data = await snapshot();
            const values = rows.map((row) => maps.map((s, i) => s.value !== ''
                ? row[+s.value]
                : i === 1 || i === 2
                    ? select.value[i - 1]
                    : ''));
            preview(data, plan(data, values));
        }), button('اختيار ملف آخر', () => openFiles(ctx)));
    });
    show('استيراد', field('اختيار ملف السجل', file), password, read, message);
}
let preparing = false;
async function sendDatabase(ctx) {
    if (preparing)
        return;
    preparing = true;
    const status = document.querySelector('#notice');
    const dialog = document.querySelector('dialog');
    const target = dialog.open ? dialog : status;
    const note = el('span', 'جارٍ تجهيز النسخة…');
    if (dialog.open)
        dialog.append(note);
    else
        status.replaceChildren(note);
    try {
        const data = await snapshot();
        const a = data.settings;
        const bytes = database(await pack(data, ''));
        const file = new File([bytes], 'nafisa_' + iraq() + '.db', {
            type: 'application/octet-stream',
        });
        const link = download(file);
        const confirmSaved = button('تأكيد الحفظ', async () => {
            try {
                const current = (await info()).app;
                check(current.token === a.token);
                await configure({ ...a, saved: a.revision, confirmed: new Date().toISOString() }, false);
                await ctx.changed();
            }
            catch {
                note.textContent = 'تعذر التأكيد، صدّري نسخة حديثة';
            }
        });
        if (!note.isConnected)
            return;
        note.textContent = 'نسخة بدون كلمة مرور';
        if (ctx.mode === 'save') {
            target.append(link);
            link.click();
            if (target === status)
                target.append(confirmSaved);
            return;
        }
        async function share() {
            let supported = false;
            try {
                supported = navigator.canShare?.({ files: [file] }) ?? false;
                if (!supported)
                    throw Error();
                await navigator.share({ files: [file], title: 'نسخة سجل الغيابات' });
                note.textContent = 'تم فتح المشاركة';
                if (note.isConnected)
                    target.append(confirmSaved);
            }
            catch (e) {
                if (e.name === 'AbortError') {
                    note.remove();
                    return;
                }
                note.textContent = 'احفظي النسخة في الملفات ثم شاركيها عبر واتساب';
                const retry = button('إرسال نسخة', () => {
                    dialog.close();
                    void share();
                });
                ctx.show('نسخة السجل', el('p', 'نسخة بدون كلمة مرور'), link, ...(supported ? [retry] : []), confirmSaved);
            }
        }
        await share();
    }
    catch {
        note.textContent = 'تعذر تجهيز النسخة. أعيدي المحاولة';
    }
    finally {
        preparing = false;
    }
}
