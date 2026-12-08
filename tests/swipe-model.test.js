const test = require('node:test');
const assert = require('node:assert/strict');
const { SW_SLOP, swAxis, swOffset, swSettleOpen } = require('../js/budget/swipe-model.js');

test('swAxis: undecided inside the slop, then the larger move wins (a tie is a scroll)', () => {
  assert.equal(swAxis(0, 0), '');
  assert.equal(swAxis(SW_SLOP - 1, -(SW_SLOP - 1)), '');
  assert.equal(swAxis(-SW_SLOP, 3), 'x');
  assert.equal(swAxis(SW_SLOP + 5, 2), 'x', 'a right swipe is still a swipe (it closes an open card)');
  assert.equal(swAxis(4, SW_SLOP), 'y');
  assert.equal(swAxis(-12, 12), 'y');
});

test('swOffset: follows the finger between closed and open, never right of 0, rubber band past the button', () => {
  assert.equal(swOffset(0, -40, 88), -40);
  assert.equal(swOffset(0, 30, 88), 0, 'a closed card does not move right');
  assert.equal(swOffset(-88, 50, 88), -38, 'an open card follows a right swipe');
  assert.equal(swOffset(-88, 200, 88), 0);
  assert.equal(swOffset(0, -88, 88), -88);
  assert.equal(swOffset(0, -118, 88), -98, 'past the button: a third as far');
});

test('swSettleOpen: past half the button opens; a flick overrides the distance', () => {
  assert.equal(swSettleOpen(-45, 88), true);
  assert.equal(swSettleOpen(-44, 88), false, 'exactly half stays closed');
  assert.equal(swSettleOpen(0, 88), false);
  assert.equal(swSettleOpen(-10, 88, -0.8), true, 'a quick left flick opens');
  assert.equal(swSettleOpen(-80, 88, 0.8), false, 'a quick right flick closes');
  assert.equal(swSettleOpen(-80, 88, 0.2), true, 'a slow move keeps the distance rule');
});
