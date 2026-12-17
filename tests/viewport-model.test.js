const test = require('node:test');
const assert = require('node:assert/strict');
const { VN_SLOP, vnShifted, vnEditing } = require('../js/planner/viewport-model.js');

const vv = (offsetTop, height, scale = 1) => ({ offsetTop, height, scale });

test('vnShifted: a visible area offset or shorter than the page is shifted (the floating tab bar)', () => {
  assert.equal(vnShifted(vv(204, 670), 874, false), true, 'the reported case: about 200pt up');
  assert.equal(vnShifted(vv(0, 670), 874, false), true, 'shorter with no keyboard');
  assert.equal(vnShifted(vv(VN_SLOP + 1, 874), 874, false), true);
});

test('vnShifted: at rest, within rounding, is not shifted', () => {
  assert.equal(vnShifted(vv(0, 874), 874, false), false);
  assert.equal(vnShifted(vv(VN_SLOP, 874 - VN_SLOP), 874, false), false);
  assert.equal(vnShifted(vv(0.4, 873.6), 874, false), false);
});

test('vnShifted: never while editing (the keyboard shrinks it on purpose), zoomed, or without visualViewport', () => {
  assert.equal(vnShifted(vv(0, 500), 874, true), false);
  assert.equal(vnShifted(vv(120, 400, 2), 874, false), false);
  assert.equal(vnShifted(undefined, 874, false), false);
  assert.equal(vnShifted(null, 874, false), false);
  assert.equal(vnShifted({ offsetTop: 204, height: 670 }, 874, false), true, 'a missing scale counts as 1');
});

test('vnEditing: text boxes, date pickers, selects, textareas and editable text count; buttons and checkboxes do not', () => {
  assert.equal(vnEditing({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(vnEditing({ tagName: 'INPUT', type: 'number' }), true);
  assert.equal(vnEditing({ tagName: 'INPUT', type: 'datetime-local' }), true);
  assert.equal(vnEditing({ tagName: 'INPUT' }), true, 'no type is a text box');
  assert.equal(vnEditing({ tagName: 'SELECT' }), true);
  assert.equal(vnEditing({ tagName: 'TEXTAREA' }), true);
  assert.equal(vnEditing({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(vnEditing({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(vnEditing({ tagName: 'BUTTON' }), false);
  assert.equal(vnEditing({ tagName: 'H2' }), false, 'a focused screen title (pbPush) is not editing');
  assert.equal(vnEditing(null), false);
});
