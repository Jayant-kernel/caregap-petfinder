'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const engine = fs.existsSync(path.join(__dirname,'../demo/funds.js')) ? '../demo/funds.js' : '../docs/funds.js';
require(engine);
const {replay,breakEven,comparePool} = require('./replay-core.js');
const GIFT = 1000, NEED = 4000, FPX = 125, TAX = 10, HOURLY = 1500;

const inputs = {
  ten_small:{gap:1200}, base:{}, no_sponsor:{cap:0},
  low_conversion:{gifts:3}, hosting:{hosting:5000}, combined_downside:{gifts:3,cap:0,hosting:5000},
  zero:{gifts:0}, three:{gifts:3,cap:0}, four:{gifts:4,cap:0}, one_refund:{refund:1},
  small_gap:{gifts:1,gap:1200}, staff_stress:{hours:6}, partial_cap:{cap:2500},
  small_refund:{gap:1200,refund:1}, late_refund:{refund:10},
  small_staff:{gap:1200,hours:6}, no_sponsor_staff:{cap:0,hours:6},
  no_sponsor_host:{cap:0,hosting:5000}, exact_need:{gap:1000}
};
function scenarios() {
  return Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, replay(v)]));
}

module.exports = {replay, scenarios, breakEven, comparePool};
if (require.main === module) {
  const rows = scenarios();
  const thresholds = Object.fromEntries(['base','ten_small','no_sponsor','no_sponsor_staff',
    'no_sponsor_host'].map(k => [k, breakEven(inputs[k])]));
  const evidence = {
    scope:'Synthetic month per 1,000 active users. Financial fields are integer MYR sen.',
    engine_sha256:createHash('sha256').update(fs.readFileSync(require.resolve(engine))).digest('hex'),
    gift:GIFT, need:NEED, fpx_fee:FPX, tax_on_fee:TAX, hourly_cost:HOURLY,
    thresholds, scenarios:rows, pool_comparison:[0,2,5,10].map(comparePool)
  };
  const write = (name, content) => fs.writeFileSync(path.join(__dirname, name), content);
  write('results.json', JSON.stringify(evidence, null, 2) + '\n');
  const page = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8').replace('/*ENGINE*/', fs.readFileSync(require.resolve(engine), 'utf8')).replace('/*REPLAY*/', fs.readFileSync(require.resolve('./replay-core.js'), 'utf8'));
  write('index.html', page.replace('/*RESULTS*/', JSON.stringify(evidence).replaceAll('<','\\u003c')));
  console.log('Synthetic scenarios:', Object.keys(rows).length, 'break-even checks:', thresholds);
}
