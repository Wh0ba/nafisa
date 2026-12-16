import { check, iraq, sections } from './domain.js';
import { snapshot, replace, configure, roster, info } from './db.js';
import { csv, fields, aliases, plan, seed, report } from './import.js';
import { pack, unpack, limit } from './backup.js';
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
    observer.observe(document.querySelector('dialog'), {
        childList: true,
        subtree: true,
    });
    return a;
}
export function openFiles(ctx) {
    const { show, app, changed } = ctx;
    const pass = input('password'), message = el('p');
    message.setAttribute('role', 'status');
    pass.autocomplete = 'new-password';
    const password = field('كلمة المرور (٨ أحرف على الأقل)', pass);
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
                        : 'تعذرت العملية. تحققي من الملف وكلمة المرور والمساحة';
            }
            finally {
                b.disabled = false;
            }
        });
        return b;
    }
    const select = el('select');
    for (const s of sections)
        select.add(new Option(s, s, false, ctx.section === s));
    if (ctx.mode !== 'import') {
        const plain = input('checkbox'), out = el('div');
        const prepare = task('تجهيز النسخة', async () => {
            const secret = pass.value;
            const localOnly = plain.checked;
            pass.value = '';
            if (localOnly) {
                if (!confirm('الملف غير مشفر، يمكن لأي شخص فتحه. متابعة؟'))
                    return;
            }
            else
                check(secret.length >= 8, 'كلمة المرور قصيرة');
            const data = await snapshot(), a = data.settings;
            const content = await pack(data, localOnly ? '' : secret);
            const file = new File([content], 'nafisa-attendance_' + iraq() + (localOnly ? '.json' : '.backup.json'), { type: 'application/json' });
            const result = el('p', 'تم التجهيز فقط · ' + iraq());
            const nodes = [result, download(file)];
            if (ctx.mode === 'share' && !localOnly)
                nodes.push(button('إرسال نسخة', async () => {
                    try {
                        if (!navigator.canShare?.({ files: [file] }))
                            throw Error();
                        await navigator.share({
                            files: [file],
                            title: 'نسخة سجل الغيابات',
                        });
                        result.textContent =
                            'تم تمرير الملف للمشاركة دون تأكيد وصوله أو حفظه';
                    }
                    catch (e) {
                        if (e.name !== 'AbortError')
                            result.textContent = 'احفظي في الملفات ثم شاركي يدوياً';
                    }
                }));
            nodes.push(message, task('أؤكد أنني احتفظت بالنسخة', async () => {
                const current = (await info()).app;
                check(current.token === a.token, 'توجد تغييرات أحدث، جهزي نسخة جديدة');
                await configure({ ...a, saved: a.revision, confirmed: new Date().toISOString() }, false);
                await changed();
            }));
            show('نسخة السجل', ...nodes);
        });
        const template = el('a', 'قالب الأسماء CSV'), json = el('a', 'قالب قاعدة البيانات');
        template.href = './NAFISA_ROSTER_TEMPLATE.csv';
        json.href = './NAFISA_DB_SEED_TEMPLATE.json';
        template.download = 'NAFISA_ROSTER_TEMPLATE.csv';
        json.download = 'NAFISA_DB_SEED_TEMPLATE.json';
        show('تصدير', el('p', 'نسخة كاملة لكل الأعوام. لا يمكن استرجاع كلمة المرور، لا ترسليها مع الملف. اختاري مستلماً مخولاً فقط. يتطلب واتساب توفر التطبيق والاتصال للإرسال.'), password, field('حفظ محلي غير مشفر (بيانات حساسة)', plain), prepare, message, template, json, field('أسماء الشعبة فقط', select), task('تصدير أسماء CSV', async () => {
            check(app.year, 'حددي العام الدراسي');
            if (!confirm('قائمة غير مشفرة وليست نسخة احتياطية. متابعة؟'))
                return;
            const s = select.value, rows = await roster(app.year, s);
            out.replaceChildren(download(new File([
                report(rows.map((r) => [r.id, s[0], s[1], String(r.index), r.name])),
            ], 'roster_' + iraq() + '.csv', { type: 'text/csv' })));
        }), out);
        return;
    }
    const file = input('file'), delimiter = el('select');
    file.accept = '.csv,.json';
    for (const [text, v] of [
        ['تلقائي', ''],
        ['فاصلة', ','],
        ['منقوطة', ';'],
        ['جدولة', '\t'],
        ['عربية', '،'],
    ])
        delimiter.add(new Option(text, v));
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
        show('معاينة', view, message, confirmButton, button('تصحيح واختيار ملف آخر', () => openFiles(ctx)), button('تصدير البيانات الحالية أولاً', () => openFiles({ ...ctx, mode: 'export' })));
    }
    const read = task('قراءة الملف', async () => {
        const f = file.files?.[0];
        check(f && f.size <= limit, 'اختاري ملفاً حتى 20 ميغابايت');
        const raw = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
        const secret = pass.value;
        pass.value = '';
        if (raw.trimStart().startsWith('{')) {
            const obj = JSON.parse(raw);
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
        const [head, ...rows] = csv(raw, delimiter.value);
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
    show('استيراد', field('ملف CSV أو JSON', file), field('فاصل CSV', delimiter), password, read, message, button('إعداد العام الدراسي', ctx.settings));
}
