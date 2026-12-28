"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { createLimiter } = require("../ratelimit");

test("лимит срабатывает после max запросов и сбрасывается с окном", () => {
  let t = 1000;
  const lim = createLimiter({ windowMs: 1000, max: 3, now: () => t });
  assert.ok(lim.hit("a").ok); assert.ok(lim.hit("a").ok); assert.ok(lim.hit("a").ok);
  const r = lim.hit("a");
  assert.equal(r.ok, false); assert.ok(r.retryAfter >= 1);
  assert.ok(lim.hit("b").ok, "другой ключ не затронут");
  t += 1001;
  assert.ok(lim.hit("a").ok, "после окна снова можно");
});
