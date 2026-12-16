import { grades, sections, school, title, today, schoolYear, check, } from './domain.js';
import * as db from './db.js';
import { el, input, button, field } from './ui.js';
import { register } from './register.js';
const main = document.querySelector('main'), dialog = document.querySelector('dialog'), status = document.querySelector('#status'), notice = document.querySelector('#notice');
let app, years, pending = Promise.resolve(), route = new AbortController(), day = today(), failed = false;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('nafisa') : null;
function error(message = 'تعذر الحفظ، تحققي من مساحة الجهاز وأعيدي المحاولة') {
    notice.textContent = message;
}
window.onunhandledrejection = () => error();
function show(name, ...items) {
    const close = button('إغلاق', () => dialog.close());
    dialog.replaceChildren(close, el('h2', name), ...items);
    if (!dialog.open)
        dialog.showModal();
}
dialog.onclose = () => dialog.replaceChildren();
function dirty() {
    const send = document.querySelector('#send');
    if (send) {
        const section = decodeURIComponent(location.hash.slice(1));
        void db
            .hasPending({ year: app.year, section })
            .then((found) => send.classList.toggle('dirty', found));
    }
}
async function refresh() {
    main.inert = true;
    const token = (route = new AbortController());
    await pending;
    if (token.signal.aborted)
        return;
    if (!app || !app.year || schoolYear(day).label !== schoolYear().label)
        await db.selectCurrentYear();
    const state = await db.info();
    if (route !== token)
        return;
    app = state.app;
    years = state.years;
    day = today();
    failed = false;
    main.replaceChildren();
    main.inert = false;
    if (app.stamp - Date.now() > 3600000)
        error('تنبيه، تراجعت ساعة الجهاز. تحققي من التاريخ');
    const section = sections.find((s) => encodeURIComponent(s) === location.hash.slice(1)) ??
        '', year = years.find((y) => y.label === app.year);
    main.className = '';
    if (year && sections.includes(section)) {
        main.className = 'register';
        await register(main, year, section, app, (id, d, from, to) => save(section, id, d, from, to), () => exportText(section), () => pending, token.signal);
        dirty();
    }
    else
        home(state.empty);
}
function render() {
    route.abort();
    return refresh();
}
function save(section, id, date, from, to) {
    const signal = route.signal;
    notice.textContent = 'جارٍ الحفظ';
    pending = pending.then(async () => {
        if (failed)
            return;
        try {
            app = await db.mark(app.token, id, date, section, from, to);
            document.querySelector('#send')?.classList.add('dirty');
            channel?.postMessage(app.token);
        }
        catch {
            failed = true;
            error('تعذر الحفظ. أُعيد عرض السجلات المحفوظة، تحققي من آخر التعديلات');
            if (!signal.aborted)
                void render();
        }
    });
    const last = pending;
    void last.then(() => {
        if (last === pending && !failed)
            notice.textContent = 'تم الحفظ';
    });
}
async function changed() {
    dialog.close();
    channel?.postMessage('refresh');
    notice.textContent = '';
    await render();
}
function rosterMissing(empty) {
    // Non-identifying hint only. Clearing the whole origin can also erase this hint.
    try {
        if (!empty)
            localStorage.setItem('nafisa-roster-seen', '1');
        return empty && localStorage.getItem('nafisa-roster-seen') === '1';
    }
    catch {
        return false;
    }
}
function home(empty) {
    const missing = rosterMissing(empty);
    main.className = 'home';
    const gear = button('⚙', settings);
    gear.ariaLabel = 'الإعدادات';
    gear.className = 'gear';
    const teacher = el('p', '', 'teacher');
    const flower = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    flower.setAttribute('aria-hidden', 'true');
    flower.setAttribute('viewBox', '-12 -12 24 24');
    for (let angle = 0; angle < 360; angle += 72) {
        const petal = document.createElementNS(flower.namespaceURI, 'path');
        petal.setAttribute('d', 'M0 0 C-2 -1 -6 -7 -2 -11 L0 -9 L2 -11 C6 -7 2 -1 0 0');
        petal.setAttribute('transform', 'rotate(' + angle + ')');
        flower.append(petal);
    }
    const center = document.createElementNS(flower.namespaceURI, 'circle');
    center.setAttribute('r', '2');
    center.setAttribute('fill', '#9d526c');
    flower.append(center);
    teacher.append(flower, el('span', 'الأستاذة طيبه خالد احمد'), flower.cloneNode(true));
    main.append(gear, el('strong', school), teacher, el('h1', title));
    if (app.year)
        main.append(el('small', app.year));
    grades.forEach((name, i) => {
        const band = el('section', '', 'band g' + i);
        band.append(el('h2', name));
        for (const s of sections.filter((x) => +x[0] === i + 1)) {
            const link = el('a', s[1]);
            link.href = '#' + s;
            link.ariaLabel = name + ' — شعبة ' + s[1];
            if (!app.year)
                link.onclick = (e) => {
                    e.preventDefault();
                    settings();
                };
            band.append(link);
        }
        main.append(band);
    });
    if (empty) {
        const intro = button(missing ? 'استعادة نسخة سابقة' : 'استيراد أسماء الطالبات', () => (app.year || missing ? files('import') : settings()));
        intro.className = 'intro';
        main.append(intro, el('small', missing || app.year
            ? 'إن اختفت البيانات تحققي من مكان فتح التطبيق أو استعيدي نسخة'
            : 'حددي العام أولاً أو استعيدي نسخة من استيراد'));
    }
    const actions = el('div', '', 'actions');
    for (const mode of ['import', 'save', 'whatsapp']) {
        const b = mode === 'whatsapp'
            ? button('تصدير', () => exportText())
            : button(mode === 'import' ? 'استيراد' : 'حفظ', () => files(mode));
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('viewBox', '0 0 18 18');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        path.setAttribute('d', mode === 'save'
            ? 'M2 2h11l3 3v11H2z M5 2v5h7V2 M5 16v-6h8v6'
            : 'M2 11v5h14v-5 ' +
                (mode === 'import' ? 'M9 1v11M5 8l4 4 4-4' : 'M9 13V2M5 6l4-4 4 4'));
        svg.append(path);
        b.prepend(svg);
        actions.append(b);
    }
    main.append(actions, el('small', 'تصدير للتغييرات فقط · حفظ لنسخة كاملة'), el('small', app.saved !== app.revision
        ? 'توجد تغييرات لم تُنسخ · احتفظي بنسخة اليوم'
        : 'احتفظي بنسخة آمنة يومياً'));
    if (app.confirmed)
        main.append(el('small', 'آخر حفظ مؤكد ' +
            new Date(app.confirmed).toLocaleString('ar-IQ', {
                timeZone: 'Asia/Baghdad',
            })));
}
let exporting = false;
async function exportText(section) {
    if (exporting)
        return;
    exporting = true;
    notice.textContent = 'جارٍ تجهيز النسخة…';
    try {
        // Start the clipboard write inside the tap. Safari can resolve its Blob later.
        const module = import('./files.js');
        const batch = Promise.all([pending, module]).then(([, m]) => m.prepareChanges(section ? { year: app.year, section } : undefined));
        const copied = section
            ? false
            : (async () => {
                // Abort the deferred clipboard operation when the file path is selected.
                const text = batch.then((b) => {
                    if (b.large)
                        throw new DOMException('File export', 'AbortError');
                    return b.text;
                });
                text.catch(() => { });
                try {
                    if (typeof ClipboardItem !== 'undefined' &&
                        navigator.clipboard?.write) {
                        const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
                        blob.catch(() => { });
                        await navigator.clipboard.write([
                            new ClipboardItem({ 'text/plain': blob }),
                        ]);
                    }
                    else
                        await navigator.clipboard.writeText(await text);
                    return true;
                }
                catch {
                    return false;
                }
            })();
        const [mod, content, ok] = await Promise.all([module, batch, copied]);
        notice.textContent = '';
        mod.offerChanges(content, ok, show, () => {
            dialog.close();
            dirty();
            notice.textContent = 'تم تأكيد الإرسال';
        });
    }
    catch (e) {
        error(e instanceof Error && /[ء-ي]/.test(e.message)
            ? e.message
            : 'تعذر تصدير السجل. تحققي من المساحة وحاولي مرة أخرى');
    }
    finally {
        exporting = false;
    }
}
async function files(mode) {
    await pending;
    const mod = await import('./files.js');
    mod.openFiles({ mode, show, changed, app });
}
function settings() {
    const year = el('select'), label = input('text', app.label), reset = input('checkbox'), digits = input('checkbox');
    reset.checked = app.reset;
    digits.checked = app.arabic;
    years.forEach((y) => year.add(new Option(y.label, y.label, false, y.label === app.year)));
    const message = el('p'), storage = el('p');
    const token = app.token;
    const saveSettings = button('حفظ', async () => {
        try {
            check(label.value.trim() && label.value.trim().length <= 60, 'أدخلي وصف م');
            check(app.token === token, 'أعيدي فتح الإعدادات');
            if (label.value.trim() !== app.label &&
                !confirm('تأكيد تغيير وصف م لكل الأعوام؟'))
                return;
            const a = {
                ...app,
                year: year.value,
                label: label.value.trim(),
                reset: reset.checked,
                arabic: digits.checked,
            };
            await db.configure(a);
            await changed();
        }
        catch (e) {
            message.textContent = e instanceof Error ? e.message : 'تعذر الحفظ';
        }
    });
    show('الإعدادات', field('العام النشط', year), field('وصف م', label), field('إعادة التاريخ عند تمرير الأسماء', reset), field('الأرقام ١٢٣', digits), el('small', 'العام الدراسي من 1 تشرين الأول إلى 1 حزيران'), message, saveSettings, button('طلب التخزين الدائم', async () => {
        storage.textContent = !navigator.storage?.persist
            ? 'غير مدعوم'
            : (await navigator.storage.persist())
                ? 'تم منح التخزين الدائم'
                : 'لم يُمنح التخزين الدائم';
    }), storage, el('p', 'أضيفي التطبيق للشاشة الرئيسية وافتحيه منها قبل الاستيراد. قد تُحذف بيانات المتصفح، احفظي نسخة خارج الجهاز.'));
    navigator.storage
        ?.estimate?.()
        .then((x) => (storage.textContent =
        'المستخدم بالميغابايت ' + ((x.usage ?? 0) / 1048576).toFixed(2)));
}
async function resume() {
    if (!app || document.hidden)
        return;
    if (Date.now() < app.stamp - 3600000)
        error('تنبيه، تراجعت ساعة الجهاز. تحققي من التاريخ');
    await pending;
    if (day !== today() || (await db.info()).app.token !== app.token)
        await render();
}
async function boot() {
    try {
        await db.start();
        await render();
    }
    catch {
        error('تعذر فتح السجل. تحققي من التخزين ثم أعيدي الفتح لاستعادة نسخة');
        return;
    }
    window.onhashchange = () => {
        dialog.close();
        void render();
    };
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    if (channel)
        channel.onmessage = resume;
    setInterval(() => {
        if (day !== today() || Date.now() < app.stamp - 3600000)
            void resume();
    }, 5000);
}
async function offline() {
    const worker = navigator.serviceWorker;
    const reg = await worker.register('./sw.js');
    function update() {
        if (!worker.controller || !reg.waiting || document.querySelector('#update'))
            return;
        const b = button('تثبيت التحديث', async () => {
            await pending;
            if (!failed && !dialog.open) {
                main.inert = true;
                worker.addEventListener('controllerchange', () => location.reload(), {
                    once: true,
                });
                reg.waiting?.postMessage('activate');
            }
        });
        b.id = 'update';
        document.body.append(b);
    }
    update();
    worker.onmessage = (e) => {
        if (e.source === worker.controller)
            status.textContent =
                e.data === 'ready'
                    ? 'جاهز للعمل دون إنترنت'
                    : 'التجهيز غير مكتمل، أعيدي الفتح مع الاتصال';
    };
    const verify = () => {
        status.textContent = 'يتم تجهيز التطبيق للعمل دون إنترنت';
        worker.controller?.postMessage('verify');
    };
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden)
            verify();
    });
    worker.addEventListener('controllerchange', verify);
    const watch = () => reg.installing?.addEventListener('statechange', () => {
        if (!worker.controller && !reg.installing && !reg.active)
            status.textContent = 'تعذر التجهيز دون إنترنت';
        update();
    });
    watch();
    reg.onupdatefound = watch;
    await worker.ready;
    verify();
}
// Some iOS web views still dispatch native pinch gestures with a fixed viewport.
document.addEventListener('gesturestart', (event) => event.preventDefault(), {
    passive: false,
});
document.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1 && event.cancelable)
        event.preventDefault();
}, { passive: false });
document.addEventListener('selectstart', (event) => event.preventDefault());
document.addEventListener('contextmenu', (event) => event.preventDefault());
document.addEventListener('dragstart', (event) => event.preventDefault());
void boot();
offline().catch(() => (status.textContent = 'تعذر التجهيز دون إنترنت'));
