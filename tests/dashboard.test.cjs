const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../script.js'), 'utf8');

function setup(state, categories = []) {
  const elements = {};
  const context = vm.createContext({
    state, categories, Set,
    $: id => elements[id] ||= { textContent: '' },
    money: value => value,
    renderHouseAnalysis() {}, renderExpenseTypePercentages() {}
  });
  vm.runInContext(source.slice(source.indexOf('function totals()'), source.indexOf('function expensesByCategory()')), context);
  vm.runInContext(source.slice(source.indexOf('function sumHouseExpenses('), source.indexOf('function renderHouseExpenses(')), context);
  vm.runInContext(source.slice(source.indexOf('function renderDashboard('), source.indexOf('function renderHouseAnalysis(')), context);
  return { context, elements };
}

test('dashboard cards follow their sources regardless of paid status and unrelated amounts', () => {
  const state = {
    incomes: [{ value: '3000' }, { value: 500 }],
    fixedExpenses: [{ value: '1000', categoryId: 'housing', paid: true }, { value: 200, categoryId: 'other', paid: false }],
    variableExpenses: [{ value: 150, categoryId: 'housing', paid: false }, { value: 50, categoryId: 'other', paid: true }],
    houseExpenses: { rent: 600, condo: '100', gas: 20, energy: 80, internet: 50 },
    supermarketExpenses: [{ value: 999 }], house: { total: 99999 },
    investments: [{ value: 999 }]
  };
  const { context, elements } = setup(state, [{ id: 'housing', name: 'Moradia' }, { id: 'other', name: 'Lazer' }]);
  context.renderDashboard();
  assert.equal(elements.dashIncome.textContent, 3500);
  assert.equal(elements.dashExpense.textContent, 1400);
  assert.equal(elements.dashBalance.textContent, 2100);
  assert.equal(elements.dashFixed.textContent, 1200);
  assert.equal(elements.dashVariable.textContent, 200);
  assert.equal(elements.dashInvestments, undefined);
  state.variableExpenses.push({ value: 3000, categoryId: 'other' });
  context.renderDashboard();
  assert.equal(elements.dashBalance.textContent, -900);
  assert.equal(elements.dashVariable.textContent, 3200);
});

test('empty data and missing Moradia category produce a zero house total', () => {
  const state = { incomes: [], fixedExpenses: [], variableExpenses: [], houseExpenses: {} };
  const { context, elements } = setup(state);
  context.renderDashboard();
  for (const element of Object.values(elements)) assert.equal(element.textContent, 0);
  state.houseExpenses = { rent: 250 };
  state.fixedExpenses.push({ value: 100, categoryId: 'unknown' });
  assert.equal(context.dashboardHouseExpensesTotal(), 0);
});

test('house total sums fixed and variable expenses of the Moradia category only', () => {
  const { context } = setup({
    incomes: [], fixedExpenses: [{ value: 100, categoryId: 'a' }],
    variableExpenses: [{ value: 50, categoryId: 'b' }, { value: 500, categoryId: 'c' }], houseExpenses: { rent: 900 }
  }, [{ id: 'a', name: 'Moradia' }, { id: 'b', name: ' moradia ' }, { id: 'c', name: 'Alimentação' }]);
  assert.equal(context.dashboardHouseExpensesTotal(), 150);
});

test('house analysis uses the income entries and ignores the house split', () => {
  const { context, elements } = setup({
    incomes: [{ value: 1500 }, { value: '500' }], fixedExpenses: [{ value: 400, categoryId: 'a' }],
    variableExpenses: [{ value: 100, categoryId: 'a' }],
    house: { income1: 7777, income2: 8888 }, houseExpenses: { rent: 9999 }
  }, [{ id: 'a', name: 'Moradia' }]);
  vm.runInContext(source.slice(source.indexOf('function renderHouseAnalysis('), source.indexOf('function renderExpenseTypePercentages(')), context);
  context.renderHouseAnalysis();
  const html = elements.houseAnalysis.innerHTML;
  assert.match(html, /<strong>25%<\/strong>/);
  assert.match(html, /Renda total<\/span><strong>2000</);
  assert.match(html, /Despesas da casa<\/span><strong>500</);
});
