// Offline verification of the same two classic scripts as the browser loads.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = path.join(__dirname, '..', 'docs');
const output = path.join(__dirname, process.argv[2] || 'build');
const context = vm.createContext({});
for (const file of ['model.js', 'predict.js']) {
  const local = fs.readFileSync(path.join(source, file), 'utf8');
  if (fs.existsSync(path.join(output, file))) {
    assert.equal(local.replaceAll('\r\n', '\n'), fs.readFileSync(path.join(output, file), 'utf8').replaceAll('\r\n', '\n'));
  }
  vm.runInContext(local, context);
}
const cases = JSON.parse(fs.readFileSync(path.join(output, 'synthetic.json')));
let worst = 0;
for (const {probability, baseline, ...pet} of cases) {
  const result = context.forecast({...pet, extra: true});
  worst = Math.max(worst, Math.abs(result.probability - probability), Math.abs(result.baseline - baseline));
}
assert.ok(worst <= 1e-10);
const [example] = cases;
let errors = 0;
for (const [key, min, max] of context.careGapModel.fields) {
  for (const value of [undefined, null, '1', NaN, Infinity, min - 1, max + 1, 1.5]) {
    assert.throws(() => context.forecast({...example, [key]: value}), {name: 'RangeError'});
    errors++;
  }
}
console.log({cases: cases.length, maxAbsoluteError: worst, invalidCasesRejected: errors});
