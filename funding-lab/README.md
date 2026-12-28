# CareGap sponsor budget lab

[Open the calculator](index.html). It runs offline and accepts new synthetic assumptions for successful RM10 gifts, open need, monthly pledge, staff hours and hosting. Every replay deliberately uses separate requests and CareGap's actual integer-sen quote, commit and refund engine.

## Results per 1,000 assumed monthly users

| Same ten RM10 gifts | RM12 opening gap | RM20 opening gap |
|---|---:|---:|
| Donor funds retained | RM100 | RM100 |
| Sponsor pledge | RM50 | RM50 |
| Matched | RM20 | RM50 |
| Unused | RM30 | RM0 |
| Gross earmarked | RM120 | RM150 |
| FPX fee incl. estimated tax | RM13.50 | RM13.50 |
| Staff at RM15/hour for 2 hours | RM30 | RM30 |
| Projected economic net | RM76.50 | RM106.50 |

This corrects the assumption that the entire pledge is used regardless of remaining eligible demand. Actual match is the smallest of the gift, unspent pledge and open need after the gift. The ten small-gap receipts close all ten requests; large-gap receipts close five requests and leave five with RM10 each still open. Both streams use identical gift amounts. A full pledge raises the economic net by RM50 only when eligible gaps allow all RM50 to be matched.

| Synthetic stress case | Economic net |
|---|---:|
| Ten gifts, no sponsor | RM56.50 |
| Ten RM12 gaps, first gift reversed after the tenth | RM64.50 |
| Ten RM20 gaps, first gift reversed after the tenth | RM86.50 |
| Ten RM12 gaps, six staff hours | RM16.50 |
| Ten gifts, six staff hours and no sponsor | −RM3.50 |
| Three gifts, no sponsor, RM50 hosting | −RM54.05 |

The projection retains the original processing fee on a reversal and does not reassign previously unused matching funds. With free hosting and two staff hours, the minimum successful gift counts are 2 with RM20 gaps and a RM50 pledge, 3 with RM12 gaps and a RM50 pledge, 4 without a sponsor. Without sponsorship, six staff hours raise the threshold to 11. These are economic break-even thresholds from fixed gift and cost assumptions. The gross care commitments still require a separate overhead budget of RM43.50 for ten successful gifts and two staff hours. Payment approval, staff work, donor response and sponsor uptake need real-world evidence.

## A practical way to use more of the pledge

Hold fifteen equally urgent-status requests with RM12 each still open, ten RM10 gifts and a RM50 cap fixed. Run earmarked gifts first, then donors who explicitly choose the shared pool. Every gift uses the actual engine.

| Opt-in pool gifts | Match used | Net | Animals reached | Requests closed |
|---:|---:|---:|---:|---:|
| 0 | RM20 | RM76.50 | 10 | 10 |
| 2 | RM36 | RM92.50 | 15 | 8 |
| 5 | RM50 | RM106.50 | 15 | 5 |
| 10 | RM50 | RM106.50 | 15 | 0 |

Five opt-in gifts use RM30 more of the fixed pledge at identical donor spend. Open need falls from RM60 to RM30, while fewer requests are fully covered. The pool should be offered explicitly for divisible care and remain an option for the donor. This is a paired synthetic allocation experiment conditional on the chosen gift order, consent and sufficient eligible needs. No change in participation or real fundraising is measured.

## Reproduce

From the workspace root

```powershell
node funding-lab/replay.cjs
node --test funding-lab/replay.test.cjs
$env:NODE_PATH=(Resolve-Path -LiteralPath 'tests/node_modules').Path
node funding-lab/browser.test.cjs
```

The JSON includes individual receipts and the engine digest. Seven tests reconcile all twelve prior fee projections, check cap exhaustion to the sen, refunds, costs, break-even, opt-in pool allocation and invalid inputs. The browser test exercises a new six-gift case on mobile and desktop. Six RM10 gifts with RM14.37 gaps and a RM20.01 pledge yield RM20.01 matched, RM8.10 fees, RM30 staff and RM41.91 net. The fifth match is RM2.53 and the sixth is zero.

All results are synthetic or projected. New inputs test the funding mechanism and budget sensitivity; a donor conversion experiment and actual eligible merchant approval remain separate requirements for viability.
