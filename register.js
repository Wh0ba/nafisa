import { days, grades, sections, nearest, next, openDay, today, utc, } from './domain.js';
import { roster, windowMarks } from './db.js';
import { el, button } from './ui.js';
export async function register(root, y, section, a, save, idle, signal, place) {
    const now = today(), dates = days(y), home = nearest(dates, now);
    const locale = 'ar-IQ-u-ca-gregory-nu-' + (a.arabic ? 'arab' : 'latn');
    const format = (options) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
    const full = format({ dateStyle: 'full' }), month = format({ month: 'long', year: 'numeric' }), weekday = format({ weekday: 'long' }), number = format({ day: 'numeric' });
    const bar = el('header', '', 'bar'), back = el('a', '→');
    back.href = '#';
    back.ariaLabel = 'الرئيسية';
    bar.append(back, el('h2', grades[+section[0] - 1] + ' — شعبة ' + section[1]));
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
    const nav = el('nav', '', 'class-switch');
    for (const code of sections) {
        const link = el('a', code[0] + ' ' + code[1]);
        link.href = '#' + code;
        if (code === section)
            link.setAttribute('aria-current', 'page');
        nav.append(link);
    }
    root.insertBefore(nav, bar.nextSibling);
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
    const digits = new Intl.NumberFormat(locale, { useGrouping: false });
    const counters = [];
    function showCount(counter, n) {
        counter.textContent = digits.format(n);
        counter.ariaLabel = 'غيابات العام ' + counter.textContent;
    }
    const rows = students.map((s) => {
        const row = el('div', '', 'row'), name = el('button', '', 'name');
        const counter = el('span', '', 'absence-count');
        counter.setAttribute('role', 'img');
        showCount(counter, s.absences);
        counters.push(counter);
        name.append(el('small', s.index.toLocaleString(locale, { useGrouping: false })), el('span', s.name, 'student-name'), counter);
        name.setAttribute('aria-pressed', 'false');
        row.append(name);
        area.append(row);
        return row;
    });
    const searchBar = el('div', '', 'roster-search');
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'بحث بالاسم أو التسلسل';
    search.ariaLabel = search.placeholder;
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.enterKeyHint = 'search';
    const clear = button('×', () => {
        search.value = '';
        filterRows();
        search.blur();
    });
    clear.ariaLabel = 'مسح البحث';
    clear.hidden = true;
    const empty = el('p', 'لا توجد نتائج', 'no-match');
    empty.setAttribute('role', 'status');
    empty.hidden = true;
    area.append(empty);
    searchBar.append(search, clear);
    root.append(searchBar);
    // Normalize only the lookup text. Never change the stored spelling or index.
    function normalize(value) {
        return value
            .toLowerCase()
            .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
            .replace(/[ـً-ْٰ]/g, '')
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/\s+/g, ' ')
            .trim();
    }
    const keys = students.map((s) => normalize(s.name));
    function filterRows() {
        clearTimeout(resetTimer);
        if (focused)
            focusRow();
        const query = normalize(search.value);
        const byNumber = /^\d+$/.test(query);
        let any = false;
        rows.forEach((row, i) => {
            row.hidden = byNumber
                ? students[i].index !== Number(query)
                : !keys[i].includes(query);
            if (!row.hidden)
                any = true;
        });
        empty.hidden = any || !query;
        clear.hidden = !search.value;
        area.scrollTop = 0;
    }
    search.oninput = filterRows;
    search.onkeydown = (e) => {
        if (e.key === 'Enter')
            search.blur();
    };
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
    // The DOM contains only visible slots. Overscan lives in the data cache.
    let center = home, count = 0, first = 0, last = -1, generation = 0;
    let requested = home;
    const marks = new Map();
    const prev = dates.filter((d) => d < now).at(-1), future = dates.find((d) => d > now);
    const earlier = button('→', () => move(-1)), later = button('←', () => move(1));
    earlier.ariaLabel = 'يوم الدوام السابق';
    later.ariaLabel = 'يوم الدوام التالي';
    const arrows = el('div', '', 'day-nav');
    const period = el('span');
    arrows.append(earlier, period, later);
    head.append(arrows);
    corner.append(el('small', 'التسلسل · الاسم · الغياب'));
    function renderSlots() {
        date.value = dates[center];
        months.value = dates[center].slice(0, 7);
        earlier.disabled = center === 0;
        later.disabled = center === dates.length - 1;
        const mid = Math.floor(count / 2);
        const firstDay = dates[Math.max(0, center - mid)], lastDay = dates[Math.min(dates.length - 1, center + mid)];
        const cross = firstDay.slice(0, 7) !== lastDay.slice(0, 7);
        period.textContent = cross
            ? firstDay.slice(0, 7) + ' / ' + lastDay.slice(0, 7)
            : month.format(utc(dates[center]));
        for (let j = 0; j < count; j++) {
            const d = dates[center + j - mid];
            const h = head.children[j + 2];
            const tone = !d
                ? 'inactive'
                : d === now
                    ? 'today'
                    : d < now
                        ? d === prev
                            ? 'previous'
                            : 'past'
                        : d === future
                            ? 'next'
                            : 'future';
            h.className = 'day ' + tone + (j === mid ? ' center' : '');
            if (d) {
                const t = utc(d);
                h.ariaLabel = full.format(t);
                h.dataset.date = d;
                h.children[0].textContent = number.format(t);
                h.children[1].textContent = weekday.format(t);
            }
            else {
                h.ariaLabel = 'خارج العام الدراسي';
                delete h.dataset.date;
                for (const node of h.children)
                    node.textContent = '';
            }
            rows.forEach((row, k) => {
                const b = row.children[j + 1], s = students[k];
                b.className = 'cell ' + tone;
                b.disabled = !d;
                if (d) {
                    b.dataset.date = d;
                    paint(b, s.name, d, marks.get(s.id + '|' + d) ?? null);
                }
                else {
                    delete b.dataset.date;
                    delete b.dataset.mark;
                    b.textContent = '';
                    b.ariaLabel = 'خارج العام الدراسي';
                }
            });
        }
    }
    let resetTimer = 0;
    async function jump(i) {
        clearTimeout(resetTimer);
        const ticket = ++generation;
        requested = Math.max(0, Math.min(dates.length - 1, i));
        const target = requested;
        const radius = Math.max(2, Math.floor(count / 2));
        if (Math.max(0, target - radius) < first ||
            Math.min(dates.length - 1, target + radius) > last) {
            const start = Math.max(0, target - radius - 4), end = Math.min(dates.length - 1, target + radius + 4);
            area.setAttribute('aria-busy', 'true');
            try {
                await idle();
                if (ticket !== generation || signal.aborted)
                    return;
                const records = await windowMarks(y.label, dates[start], dates[end]);
                if (ticket !== generation || signal.aborted)
                    return;
                marks.clear();
                for (const r of records)
                    if (ids.has(r.id))
                        marks.set(r.id + '|' + r.date, r.mark);
                first = start;
                last = end;
            }
            catch {
                if (ticket === generation) {
                    requested = center;
                    area.removeAttribute('aria-busy');
                    date.value = dates[center];
                    months.value = dates[center].slice(0, 7);
                    document.querySelector('#notice').textContent =
                        'تعذر تحميل التواريخ، أعيدي المحاولة';
                }
                return;
            }
        }
        center = target;
        renderSlots();
        area.removeAttribute('aria-busy');
    }
    function move(delta) {
        if (focused)
            focusRow();
        void jump(requested + delta);
    }
    date.onchange = () => {
        if (date.value)
            void jump(nearest(dates, date.value));
    };
    months.onchange = () => void jump(nearest(dates, months.value + '-01'));
    function size() {
        const w = area.clientWidth;
        if (!w)
            return;
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const min = Math.max(44, Math.ceil(2.75 * rem));
        const visible = w >= 900 && w >= 300 + 7 * (min + 3)
            ? Math.min(21, 2 * Math.floor(((w - 300) / (min + 8) - 1) / 2) + 1)
            : w >= 5 * (min + 3) + 120
                ? 5
                : w >= 3 * (min + 3) + 120
                    ? 3
                    : 1;
        area.style.setProperty('--names', Math.min(w - visible * (min + 3), Math.max(120, Math.min(w >= 900 ? 300 : 230, w * 0.41))) + 'px');
        if (visible === count)
            return;
        count = visible;
        area.style.setProperty('--columns', String(count));
        for (const [k, row] of [head, ...rows].entries()) {
            const total = count + (k === 0 ? 2 : 1);
            while (row.children.length > total)
                row.lastElementChild.remove();
            while (row.children.length < total) {
                if (k === 0) {
                    const h = el('div', '', 'day');
                    h.append(el('b'), el('span'));
                    row.append(h);
                }
                else {
                    const b = el('button', '', 'cell');
                    b.disabled = true;
                    b.dataset.student = String(k - 1);
                    row.append(b);
                }
            }
        }
        if (last >= 0)
            void jump(requested);
    }
    const observer = new ResizeObserver(size);
    observer.observe(area);
    signal.addEventListener('abort', () => {
        observer.disconnect();
        clearTimeout(resetTimer);
    });
    let startX = 0, startY = 0, active = null, drag = false, onName = false, vertical = false;
    const nameTarget = (e) => !!e.target.closest('button.name');
    function verticalIntent() {
        vertical = true;
        if (focused)
            focusRow();
        clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
            vertical = false;
            if (onName && a.reset && requested !== home && !signal.aborted)
                void jump(home);
        }, 180);
    }
    area.onpointerdown = (e) => {
        if (!e.isPrimary) {
            active = null;
            drag = true;
            return;
        }
        clearTimeout(resetTimer);
        active = e.pointerId;
        drag = false;
        vertical = false;
        onName = nameTarget(e);
        startX = e.clientX;
        startY = e.clientY;
    };
    area.onpointermove = (e) => {
        if (active !== e.pointerId || drag)
            return;
        const dx = Math.abs(e.clientX - startX), dy = Math.abs(e.clientY - startY);
        if (Math.max(dx, dy) > 9) {
            drag = true;
            if (focused)
                focusRow();
            if (onName && dy > dx)
                verticalIntent();
        }
    };
    window.addEventListener('pointerup', (e) => {
        if (active !== e.pointerId)
            return;
        active = null;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (Math.max(Math.abs(dx), Math.abs(dy)) > 9)
            drag = true;
    }, { signal });
    area.onpointercancel = () => {
        active = null;
        drag = true;
        vertical = true;
    };
    area.addEventListener('scroll', () => {
        if (active !== null || vertical) {
            drag = true;
            verticalIntent();
        }
    }, { passive: true });
    area.addEventListener('wheel', (e) => {
        if (e.ctrlKey ||
            (area.clientWidth >= 900 && Math.abs(e.deltaX) <= Math.abs(e.deltaY)))
            return;
        onName = nameTarget(e);
        if (!onName || Math.abs(e.deltaX) > Math.abs(e.deltaY))
            e.preventDefault();
        else if (e.deltaY)
            verticalIntent();
    }, { passive: false });
    area.onkeydown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            move(e.key === 'ArrowLeft' ? 1 : -1);
        }
        else if (/^(ArrowUp|ArrowDown|Page|Home|End)/.test(e.key)) {
            onName = nameTarget(e);
            verticalIntent();
        }
    };
    area.onclick = (e) => {
        const b = e.target.closest('button');
        if (!b ||
            b.disabled ||
            (drag && e.detail) ||
            area.hasAttribute('aria-busy'))
            return;
        if (b.classList.contains('name')) {
            focusRow(b.parentElement);
            return;
        }
        if (!b.dataset.date)
            return;
        const s = students[Number(b.dataset.student)], d = b.dataset.date, k = s.id + '|' + d;
        const from = marks.get(k) ?? null, to = next(from, d);
        if (d <= now && (from === 'G' || to === 'G')) {
            s.absences += to === 'G' ? 1 : -1;
            showCount(counters[Number(b.dataset.student)], s.absences);
        }
        marks.set(k, to);
        paint(b, s.name, d, to);
        save(s.id, d, from, to);
    };
    size();
    if (place?.search) {
        search.value = place.search;
        filterRows();
    }
    await jump(place?.date ? nearest(dates, place.date) : home);
    if (place?.top)
        area.scrollTop = place.top;
}
