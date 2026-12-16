import { days, grades, nearest, next, openDay, today, utc, } from './domain.js';
import { roster, windowMarks } from './db.js';
import { el, button } from './ui.js';
export async function register(root, y, section, a, save, share, idle, signal) {
    const now = today(), dates = days(y), home = nearest(dates, now);
    const locale = 'ar-IQ-u-ca-gregory-nu-' + (a.arabic ? 'arab' : 'latn');
    const format = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
    const full = format({ dateStyle: 'full' }), month = format({ month: 'long', year: 'numeric' }), weekday = format({ weekday: 'long' }), number = format({ day: 'numeric' });
    const bar = el('header', '', 'bar'), back = el('a', '→'), send = button('إرسال نسخة', share);
    back.href = '#';
    back.ariaLabel = 'الرئيسية';
    send.id = 'send';
    bar.append(back, el('h2', grades[+section[0] - 1] + ' — شعبة ' + section[1]), send);
    const date = el('input'), months = el('select'), controls = el('div', '', 'controls');
    date.type = 'date';
    date.min = y.startsOn;
    date.max = y.endsOn;
    date.ariaLabel = 'اختيار التاريخ';
    months.ariaLabel = 'اختيار الشهر';
    for (const d of dates)
        if (![...months.options].some((o) => o.value === d.slice(0, 7)))
            months.add(new Option(month.format(utc(d)), d.slice(0, 7)));
    controls.append(button('اليوم', () => jump(home)), date, months);
    const area = el('div', '', 'grid'), head = el('div', '', 'row head');
    area.tabIndex = 0;
    area.ariaLabel = 'سجل الدوام';
    const corner = el('strong', 'اسم الطالبة', 'name');
    head.append(corner);
    area.append(head);
    root.append(bar, el('div', full.format(utc(now)) + (openDay(now) ? '' : ' · اليوم عطلة أسبوعية')), controls, el('small', 'غ غياب · م ' + a.label + ' · فارغ غير مسجل'), area);
    const students = await roster(y.label, section);
    if (signal.aborted)
        return;
    const ids = new Set(students.map((s) => s.id));
    if (!students.length)
        root.append(el('p', 'لا توجد طالبات هنا. استيراد أسماء الطالبات من الرئيسية'));
    let focused;
    function focusRow(row) {
        const anchor = row ?? focused;
        if (!anchor)
            return;
        const top = anchor.offsetTop;
        focused?.classList.remove('focused');
        focused?.firstElementChild?.setAttribute('aria-pressed', 'false');
        focused = focused === row ? undefined : row;
        focused?.classList.add('focused');
        focused?.firstElementChild?.setAttribute('aria-pressed', 'true');
        area.scrollTop += anchor.offsetTop - top;
    }
    const rows = students.map((s) => {
        const row = el('div', '', 'row'), name = el('button', '', 'name');
        name.append(el('small', s.index.toLocaleString(locale, { useGrouping: false })), document.createTextNode(s.name));
        name.setAttribute('aria-pressed', 'false');
        row.append(name);
        area.append(row);
        return row;
    });
    let center = home, first = 0, last = 0, generation = 0, anchors = [];
    const marks = new Map();
    function paint(b, name, d, m) {
        b.textContent = m === 'G' ? 'غ' : m === 'M' ? 'م' : '';
        b.dataset.mark = m ?? '';
        const warning = m === 'G' && d > now;
        b.classList.toggle('warning', warning);
        b.ariaLabel = [
            name,
            d,
            m === 'G' ? 'غياب' : m === 'M' ? a.label : 'غير مسجل',
            warning ? 'تنبيه غياب مستقبلي' : '',
        ].join(' ');
    }
    function position() {
        if (signal.aborted)
            return;
        const target = anchors[center - first];
        if (!target)
            return;
        const r = target.getBoundingClientRect();
        area.scrollBy({
            left: r.left +
                r.width / 2 -
                (area.getBoundingClientRect().left +
                    (area.clientWidth - corner.offsetWidth) / 2),
            behavior: 'instant',
        });
    }
    // Reflow can resnap to the old column before the new widths take effect.
    let layoutFrame = 0;
    function alignLayout() {
        cancelAnimationFrame(layoutFrame);
        area.style.scrollSnapType = 'none';
        position();
        layoutFrame = requestAnimationFrame(() => {
            position();
            area.style.removeProperty('scroll-snap-type');
        });
    }
    function label(i) {
        center = i;
        date.value = dates[i];
        months.value = dates[i].slice(0, 7);
        anchors.forEach((h, j) => h.classList.toggle('center', j + first === i));
    }
    async function jump(i) {
        intent = false;
        reset = false;
        const ticket = ++generation;
        const start = Math.max(0, i - 6), end = Math.min(dates.length - 1, i + 6);
        area.setAttribute('aria-busy', 'true');
        await idle();
        const records = await windowMarks(y.label, dates[start], dates[end]);
        if (ticket !== generation || signal.aborted)
            return;
        marks.clear();
        for (const r of records)
            if (ids.has(r.id))
                marks.set(r.id + '|' + r.date, r.mark);
        first = start;
        last = end;
        const prev = dates.filter((d) => d < now).at(-1), future = dates.find((d) => d > now);
        const cols = dates.slice(first, last + 1).map((d) => {
            const t = utc(d), tone = d === now
                ? 'today'
                : d < now
                    ? d === prev
                        ? 'previous'
                        : 'past'
                    : d === future
                        ? 'next'
                        : 'future';
            const h = el('div', '', 'day ' + tone);
            h.ariaLabel = full.format(t);
            h.append(el('small', month.format(t)), el('b', number.format(t)), el('span', weekday.format(t)));
            return { d, tone, h };
        });
        anchors = cols.map((c) => c.h);
        for (const [j, row] of [head, ...rows].entries()) {
            const children = cols.map(({ d, tone, h }) => {
                if (!j)
                    return h;
                const s = students[j - 1], b = el('button', '', 'cell ' + tone);
                b.dataset.date = d;
                b.dataset.student = String(j - 1);
                paint(b, s.name, d, marks.get(s.id + '|' + d) ?? null);
                return b;
            });
            // Keep name nodes mounted so focus and sticky positioning survive paging.
            while (row.children.length > 1)
                row.lastChild.remove();
            row.append(el('div', '', 'pad'), ...children, el('div', '', 'pad'));
        }
        label(i);
        alignLayout();
        area.removeAttribute('aria-busy');
    }
    date.onchange = () => {
        if (date.value)
            void jump(nearest(dates, date.value));
    };
    months.onchange = () => void jump(nearest(dates, months.value + '-01'));
    function size() {
        const w = area.clientWidth, rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const min = Math.max(44, Math.ceil(2.75 * rem));
        const count = w >= 5 * (min + 3) + 120 ? 5 : w >= 3 * (min + 3) + 120 ? 3 : 1;
        const names = Math.min(w - count * (min + 3), Math.max(120, Math.min(230, w * 0.41)));
        area.style.setProperty('--names', names + 'px');
        area.style.setProperty('--step', (w - names) / count + 'px');
        area.style.setProperty('--pad', ((w - names) * (count - 1)) / (2 * count) + 'px');
        alignLayout();
    }
    const observer = new ResizeObserver(size);
    observer.observe(area);
    signal.addEventListener('abort', () => observer.disconnect());
    let x = 0, top = 0, onName = false, drag = false, reset = false, timer = 0, active = false, intent = false;
    function settle() {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
            if (active || !intent || !anchors.length || signal.aborted)
                return;
            intent = false;
            if (reset) {
                reset = false;
                void jump(home);
                return;
            }
            const mid = area.getBoundingClientRect().left +
                (area.clientWidth - corner.offsetWidth) / 2;
            const diff = (h) => Math.abs(h.getBoundingClientRect().left + h.offsetWidth / 2 - mid);
            const i = first +
                anchors.indexOf(anchors.reduce((best, h) => (diff(h) < diff(best) ? h : best)));
            label(i);
            if ((i - first <= 2 && first > 0) ||
                (last - i <= 2 && last < dates.length - 1))
                void jump(i);
        }, 160);
    }
    function scrollIntent(vertical) {
        intent = true;
        if (focused)
            focusRow();
        if (vertical && onName && a.reset)
            reset = true;
        settle();
    }
    area.addEventListener('focusin', (e) => {
        if (e.target.matches('.cell') && !active) {
            intent = true;
            onName = false;
            settle();
        }
    });
    const nameTarget = (e) => !!e.target.closest('button.name');
    area.onpointerdown = (e) => {
        if (!e.isPrimary) {
            drag = true;
            return;
        }
        active = true;
        drag = false;
        onName = nameTarget(e);
        x = e.clientX;
        top = e.clientY;
    };
    area.onpointermove = (e) => {
        if (!active || drag)
            return;
        const dx = Math.abs(e.clientX - x), dy = Math.abs(e.clientY - top);
        if (Math.max(dx, dy) > 9) {
            drag = true;
            scrollIntent(dy > dx);
        }
    };
    let lastY = 0;
    area.onpointercancel = () => {
        active = false;
        drag = true;
        intent = true;
        settle();
    };
    window.addEventListener('pointerup', () => {
        if (active) {
            active = false;
            settle();
        }
    }, { signal });
    area.addEventListener('scroll', () => {
        if ((intent || active) && !area.hasAttribute('aria-busy')) {
            if (active)
                drag = true;
            scrollIntent(area.scrollTop !== lastY);
        }
        lastY = area.scrollTop;
    }, { passive: true });
    area.addEventListener('wheel', (e) => {
        onName = nameTarget(e);
        scrollIntent(Math.abs(e.deltaY) > Math.abs(e.deltaX));
    }, { passive: true });
    area.onkeydown = (e) => {
        if (/^(Arrow|Page|Home|End)/.test(e.key)) {
            onName = nameTarget(e);
            scrollIntent(!/Left|Right/.test(e.key));
        }
    };
    area.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b || (drag && e.detail) || area.hasAttribute('aria-busy'))
            return;
        if (b.classList.contains('name')) {
            intent = false;
            reset = false;
            focusRow(b.parentElement);
            return;
        }
        intent = false;
        reset = false;
        const s = students[Number(b.dataset.student)], d = b.dataset.date, k = s.id + '|' + d, from = marks.get(k) ?? null, to = next(from, d);
        marks.set(k, to);
        paint(b, s.name, d, to);
        save(s.id, d, from, to);
    };
    size();
    await jump(home);
}
