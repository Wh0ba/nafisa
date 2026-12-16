export const grades = ['الأول متوسط', 'الثاني متوسط', 'الثالث متوسط'];
export const sections = grades.flatMap((_, i) => [...(i === 1 ? 'ابج' : 'ابجد')].map((c) => i + 1 + c));
export const school = 'متوسطة السيدة نفيسة للبنات', title = 'سجل غيابات الطلبة';
export const zone = 'Asia/Baghdad';
const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
});
export function iraq(now = new Date()) {
    const p = Object.fromEntries(clock.formatToParts(now).map((x) => [x.type, x.value]));
    return p.year + '-' + p.month + '-' + p.day + '_' + p.hour + p.minute;
}
export const today = () => iraq().slice(0, 10);
export function check(value, message = 'بيانات غير صالحة') {
    if (!value)
        throw Error(message);
}
export const utc = (d) => new Date(d + 'T00:00:00Z');
export function valid(d) {
    return (typeof d === 'string' &&
        /^[1-9]\d{3}-\d\d-\d\d$/.test(d) &&
        isFinite(+utc(d)) &&
        utc(d).toISOString().slice(0, 10) === d);
}
export const openDay = (d) => valid(d) && utc(d).getUTCDay() < 5;
export function add(d, n) {
    const t = utc(d);
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
}
export function days(y) {
    check(valid(y.startsOn) &&
        valid(y.endsOn) &&
        y.startsOn <= y.endsOn &&
        +utc(y.endsOn) - +utc(y.startsOn) <= 550 * 86400000, 'تحققي من حدود العام الدراسي');
    const list = [];
    for (let d = y.startsOn;; d = add(d, 1)) {
        if (openDay(d))
            list.push(d);
        if (d === y.endsOn)
            break;
    }
    check(list.length, 'لا توجد أيام دوام');
    return list;
}
export function nearest(list, d) {
    const i = list.findIndex((x) => x >= d);
    return i < 0 ? list.length - 1 : i;
}
export function next(m, d, now = today()) {
    return m === 'M' ? null : m === 'G' || d > now ? 'M' : 'G';
}
export const initial = () => ({
    year: '',
    label: 'مجاز',
    reset: true,
    arabic: false,
    revision: 0,
    saved: 0,
    confirmed: '',
    stamp: Date.now(),
    token: crypto.randomUUID(),
});
export function addYear(data, y) {
    days(y);
    check(y.label.trim() &&
        !data.years.some((a) => a.label === y.label ||
            (a.startsOn <= y.endsOn && a.endsOn >= y.startsOn)), 'اسم أو نطاق العام مكرر');
    data.years.push(y);
    data.sections.push(...sections.map((code) => ({ year: y.label, code })));
    data.settings.year = y.label;
}
export function schoolYear(date = today()) {
    check(valid(date));
    const start = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) <= 6 ? 1 : 0);
    return {
        label: start + '-' + (start + 1),
        startsOn: start + '-10-01',
        endsOn: start + 1 + '-06-01',
    };
}
