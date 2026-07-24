import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, 'index.html should contain an inline script');

function createElement() {
  return {
    value: '',
    textContent: '',
    innerHTML: '',
    files: [],
    dataset: {},
    style: {},
    className: '',
    disabled: false,
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; },
    },
    appendChild() {},
    removeChild() {},
    replaceChildren() {},
    remove() {},
    focus() {},
    select() {},
    click() {},
    closest() { return null; },
  };
}

const elements = new Map();
function getElement(selector) {
  if (!elements.has(selector)) elements.set(selector, createElement());
  return elements.get(selector);
}

const context = vm.createContext({
  console,
  Date,
  Math,
  JSON,
  Map,
  Set,
  Promise,
  Blob,
  URL: {
    createObjectURL() { return 'blob:test'; },
    revokeObjectURL() {},
  },
  localStorage: {
    getItem() { return null; },
    setItem() {},
  },
  navigator: {
    clipboard: {
      async writeText() {},
    },
  },
  document: {
    body: createElement(),
    querySelector(selector) { return getElement(selector); },
    querySelectorAll() { return []; },
    getElementById(id) { return getElement('#' + id); },
    createElement,
    addEventListener() {},
    execCommand() { return true; },
  },
  setTimeout() { return 0; },
  clearTimeout() {},
});

vm.runInContext(scriptMatch[1], context, { filename: 'index.html' });

test('strict parser extracts explicit patients and ignores staff wording', () => {
  const result = context.parsePatients(
    '请安排张三丰，男，2026年8月1日入院；李四，女，2026年8月2日入院。王主任已知晓。'
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(result.map(({ name, gender, admissionDate }) => ({ name, gender, admissionDate })))),
    [
      { name: '张三丰', gender: '男', admissionDate: '2026-08-01' },
      { name: '李四', gender: '女', admissionDate: '2026-08-02' },
    ]
  );
  assert.equal(context.parsePatients('王主任已知晓，周三安排入院。').length, 0);
});

test('date status distinguishes overdue, today, tomorrow and upcoming', () => {
  const now = new Date(2026, 6, 24, 12, 0, 0);
  assert.equal(context.getDateStatus('2026-07-23', now).kind, 'overdue');
  assert.equal(context.getDateStatus('2026-07-24', now).kind, 'today');
  assert.equal(context.getDateStatus('2026-07-25', now).label, '明天入院');
  assert.equal(context.getDateStatus('2026-07-30', now).kind, 'soon');
  assert.equal(context.getDateStatus('', now).diffDays, null);
});

test('duplicate detection only warns for same-name pending records', () => {
  const list = [
    { id: 'pending-1', name: ' 张 三 ', notified: false, admissionDate: '2026-08-01' },
    { id: 'notified-1', name: '李四', notified: true, admissionDate: '2026-07-20' },
  ];
  assert.equal(context.findDuplicatePatient({ name: '张三' }, null, list)?.id, 'pending-1');
  assert.equal(context.findDuplicatePatient({ name: '张三' }, 'pending-1', list), null);
  assert.equal(context.findDuplicatePatient({ name: '李四' }, null, list), null);
});

test('normalization keeps gender blank instead of inferring a default', () => {
  const patient = context.normalizePatient({
    id: 'p1',
    name: ' 王五 ',
    gender: '未知',
    admissionDate: '2026-02-30',
    notified: false,
  });
  assert.equal(patient.name, '王五');
  assert.equal(patient.gender, '');
  assert.equal(patient.admissionDate, '');
});

test('share text respects the current tab and omits blank gender', () => {
  const text = context.formatShareText(
    [{ name: '赵六', gender: '', admissionDate: '2026-08-03' }],
    'notified'
  );
  assert.match(text, /^【已通知患者名单】/);
  assert.doesNotMatch(text, /性别/);
  assert.match(text, /入院时间：2026-08-03/);
});
