const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../script.js'), 'utf8');

function setup() {
  const elements = {};
  const get = id => elements[id] ||= { value: '', textContent: '', innerHTML: '', focus() {}, reset() {
    for (const field of ['listName', 'listItems']) get(field).value = '';
  } };
  let ids = 0;
  let saves = 0;
  let confirmation;
  const context = vm.createContext({
    $: get, listsState: [], openListIds: new Set(), listDrafts: new Map(), uid: () => `id-${++ids}`,
    escapeHTML: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    saveAll: () => saves++, toast() {},
    confirmAction: (title, text, callback) => { confirmation = callback; }
  });
  vm.runInContext(source.slice(source.indexOf('function normalizeLists('), source.indexOf('function saveTask(')), context);
  const create = (name, items) => {
    get('listName').value = name;
    get('listItems').value = items;
    context.saveList({ preventDefault() {} });
  };
  return { context, get, create, saves: () => saves, confirm: () => confirmation() };
}

test('creates a collapsed list with one item per line, ignoring blanks and escaping HTML', () => {
  const { context, get, create, saves } = setup();
  create('  Filmes ', 'Um\r\n\n  <b>Dois</b>  \n');
  assert.equal(context.listsState[0].name, 'Filmes');
  assert.deepEqual(Array.from(context.listsState[0].items, item => item.text), ['Um', '<b>Dois</b>']);
  assert.doesNotMatch(get('savedLists').innerHTML, /<b>| open>/);
  assert.equal(get('listName').value, '');
  assert.equal(saves(), 1);
});

test('a list needs a name but may start empty', () => {
  const { context, create, saves } = setup();
  create('   ', 'Item');
  assert.equal(context.listsState.length, 0);
  assert.equal(saves(), 0);
  create('Vazia', '');
  assert.equal(context.listsState[0].items.length, 0);
});

test('adds and deletes items while the list stays open', () => {
  const { context, get, create, saves } = setup();
  create('Livros', 'Primeiro');
  const list = context.listsState[0];
  const event = { preventDefault() {}, target: { dataset: { listAdd: list.id } } };
  context.openListIds.add(list.id);
  context.addListItem(event);
  assert.equal(list.items.length, 1);
  context.listDrafts.set(list.id, ' Segundo ');
  context.addListItem(event);
  assert.equal(list.items[1].text, 'Segundo');
  assert.match(get('savedLists').innerHTML, / open>/);
  context.deleteListItem(list.id, list.items[0].id);
  assert.deepEqual(Array.from(list.items, item => item.text), ['Segundo']);
  assert.equal(saves(), 3);
});

test('deleting a list requires confirmation', () => {
  const { context, create, confirm } = setup();
  create('A', '');
  create('B', '');
  context.deleteList(context.listsState[0].id);
  assert.equal(context.listsState.length, 2);
  confirm();
  assert.deepEqual(Array.from(context.listsState, list => list.name), ['A']);
});

test('lists persist in the account payload and old payloads load without lists', () => {
  const { context, create } = setup();
  create('Continuar', 'Item');
  Object.assign(context, {
    activeMonthKey: '2026-10', state: {}, categories: [], investmentState: {}, workState: {}, travelState: {}, notesState: [],
    document: { body: { classList: { contains: () => false } } }
  });
  vm.runInContext(source.slice(source.indexOf('function buildAppPayload('), source.indexOf('function legacyLocalPayload(')), context);
  const saved = JSON.parse(JSON.stringify(context.buildAppPayload().lists));
  assert.deepEqual(JSON.parse(JSON.stringify(context.normalizeLists(saved))), saved);
  assert.equal(context.normalizeLists(undefined).length, 0);
  assert.equal(context.normalizeLists([null, { name: 'X', items: [null, { text: ' ' }] }])[0].items.length, 0);
});
