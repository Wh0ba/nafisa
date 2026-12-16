import { check, iraq, sections } from './domain.js';
import { snapshot, replace, configure, info, previewEdits, applyEdits, pendingEdits, acknowledge, } from './db.js';
import { csv, fields, aliases, plan, seed } from './import.js';
import { encodeEdits, decodeEdits, chatLimit } from './delta.js';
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
    const isText = (name) => /\.(txt|b64|base64)$/i.test(name);
    // Leave the native picker unrestricted. Validate selected files locally.
    const databaseName = /\.(db|sqlite|sqflite|sqlite3)$/i;
    file.onchange = () => {
        fileReset();
        message.textContent = '';
        const name = file.files?.[0]?.name ?? '';
        if (databaseName.test(name) || isText(name))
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
    async function restorePreview(raw, secret) {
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
    async function restoreText(value) {
        const invalid = 'النص غير مكتمل أو تالف. اختاري ملف النسخة النصية الكامل.';
        check(value.length <= textLimit, invalid);
        const text = value.replace(/\s/g, '');
        if (text.startsWith('H4sI')) {
            const plan = await previewEdits(await decodeEdits(text));
            const summary = el('p', 'تعديلات جديدة ' +
                plan.updates.length +
                ' · مكررة أو أقدم ' +
                plan.skipped +
                ' · تعارضات متزامنة ' +
                plan.conflicts);
            const actions = [];
            if (plan.updates.length)
                actions.push(task('تطبيق التغييرات', async () => {
                    if (plan.unsent &&
                        !confirm('ستُستبدل بعض التعديلات المحلية غير المرسلة بتعديلات أحدث. متابعة؟'))
                        return;
                    await applyEdits(plan);
                    await changed();
                }));
            show('معاينة التغييرات', summary, el('pre', plan.details.join('\n') || 'لا توجد تغييرات جديدة لتطبيقها'), message, ...actions);
            return;
        }
        check(text.startsWith('U1FMaXRlIGZvcm1hdCAz') &&
            text.length % 4 === 0 &&
            text.length <= 4 * Math.ceil(dbLimit / 3), invalid);
        let raw;
        try {
            const binary = atob(text);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < bytes.length; i++)
                bytes[i] = binary.charCodeAt(i);
            raw = readDatabase(bytes.buffer);
        }
        catch {
            throw Error(invalid);
        }
        await restorePreview(raw, '');
    }
    const paste = task('لصق نسخة Base64', async () => {
        let text;
        try {
            text = await navigator.clipboard.readText();
        }
        catch {
            throw Error('تعذر اللصق. اسمحي بقراءة الحافظة أو اختاري ملف النسخة النصية.');
        }
        await restoreText(text);
    });
    const read = task('قراءة الملف', async () => {
        const f = file.files?.[0];
        if (f && isText(f.name)) {
            check(f.size <= textLimit, 'ملف النص كبير جداً');
            await restoreText(await f.text());
            return;
        }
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
                await restorePreview(raw, secret);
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
    show('استيراد', field('اختيار ملف السجل', file), password, read, paste, message);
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
        target.append(link);
        link.click();
        if (target === status)
            target.append(confirmSaved);
    }
    catch {
        note.textContent = 'تعذر تجهيز النسخة. أعيدي المحاولة';
    }
    finally {
        preparing = false;
    }
}
const textLimit = Math.ceil(dbLimit / 3) * 4 + 1024 * 1024;
export async function prepareChanges(scope) {
    const edits = await pendingEdits(scope);
    const text = await encodeEdits(edits);
    return { edits, text, large: text.length > chatLimit, scope };
}
export function offerChanges(batch, copied, show, confirmed) {
    const { text, large, edits, scope } = batch;
    const file = new File([text], 'nafisa_changes_' + iraq() + '.txt', {
        type: 'text/plain',
    });
    const link = download(file);
    link.textContent = 'حفظ ملف التغييرات';
    const whatsapp = el('a', 'فتح واتساب');
    whatsapp.href = 'whatsapp://send';
    const success = 'نُسخت التغييرات. الصقيها في واتساب.';
    const result = el('p', large
        ? 'النص طويل. شاركي الملف كاملاً لتجنب اقتطاعه.'
        : copied
            ? success
            : 'انسخي النص أو شاركي الملف.');
    const retry = button('نسخ النص', async () => {
        try {
            await navigator.clipboard.writeText(text);
            result.textContent = success;
        }
        catch {
            result.textContent = 'تعذر النسخ. احفظي الملف النصي وشاركيه من الملفات.';
        }
    });
    async function share() {
        try {
            const payload = large ? { files: [file] } : { text };
            if (!navigator.share ||
                (navigator.canShare && !navigator.canShare(payload)))
                throw Error();
            await navigator.share(payload);
            result.textContent = 'تحققي من الإرسال قبل التأكيد.';
        }
        catch (e) {
            if (e.name !== 'AbortError')
                result.textContent = large
                    ? 'احفظي الملف ثم شاركيه من الملفات.'
                    : 'انسخي النص للصق في واتساب أو احفظي الملف.';
        }
    }
    const ack = button('تأكيد الإرسال', async () => {
        ack.disabled = true;
        try {
            await acknowledge(edits);
            confirmed();
        }
        catch {
            ack.disabled = false;
            result.textContent = 'تعذر التأكيد، حاولي مرة أخرى';
        }
    });
    const title = scope ? 'تغييرات الشعبة ' + scope.section : 'تصدير التغييرات';
    const shareButton = button(large ? 'مشاركة الملف' : 'مشاركة النص', share);
    show(title, el('small', edits.length + ' تعديل · ' + text.length + ' حرف Base64'), result, ...(large ? [shareButton, link] : [retry, whatsapp, shareButton, link]), el('small', 'التغييرات غير مشفّرة. أكّدي فقط بعد إرسالها. الإغلاق يبقيها للإرسال لاحقاً.'), ack);
    if (large || scope)
        void share();
    else if (copied)
        whatsapp.click();
}
