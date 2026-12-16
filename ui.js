export function el(tag, text = '', cls = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
}
export function button(text, run) {
    const b = el('button', text);
    b.type = 'button';
    b.onclick = run;
    return b;
}
export function field(text, input) {
    const label = el('label', text);
    label.append(input);
    return label;
}
export function input(type = 'text', value = '') {
    const i = el('input');
    i.type = type;
    i.value = value;
    return i;
}
