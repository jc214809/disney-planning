// A finished stay shows as a card; an unfinished one stays a form until Done, even once its last field is filled.
// js/budget/phone-budget-hotels.js runs in a sandbox over the real model.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pbStayComplete, pbStayCard } = require('../js/budget/phone-budget-model.js');

const source = fs.readFileSync(path.resolve(__dirname, '..', 'js/budget/phone-budget-hotels.js'), 'utf8');

function sandbox(hotels) {
  const pbHotel = btn => hotels.find(h => h.id === Number(btn.dataset.id)); // phone-budget.js
  const ctx = { budget: { hotels }, pbHotel, pbStayComplete, pbStayCard, pbRender: () => {} };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  const press = (fn, id) => ctx[fn]({ dataset: { id: String(id) } });
  const isCard = h => Boolean(ctx.pbStayView(h).card);
  return { ctx, press, isCard };
}

const stay = (over = {}) => ({ id: 1, resort: 'Pop Century Resort', checkIn: '2026-12-22', checkOut: '2026-12-24', rateValue: 200, rateMode: 'night', ...over });

test('a loaded finished stay is a card; Edit opens the form and Done closes it', () => {
  const h = stay();
  const s = sandbox([h]);
  assert.equal(s.isCard(h), true);
  s.press('pbHotelEdit', 1);
  assert.equal(s.isCard(h), false);
  s.press('pbHotelDone', 1);
  assert.equal(s.isCard(h), true);
});

test('a new stay stays a form after its dates are filled, until Done', () => {
  const h = stay({ checkIn: '', checkOut: '' });
  const s = sandbox([h]);
  assert.equal(s.isCard(h), false);
  s.press('pbHotelDone', 1); // incomplete: nothing happens
  assert.equal(s.isCard(h), false);
  Object.assign(h, { checkIn: '2026-12-22', checkOut: '2026-12-24' });
  assert.equal(s.isCard(h), false);
  s.press('pbHotelDone', 1);
  assert.equal(s.isCard(h), true);
});
