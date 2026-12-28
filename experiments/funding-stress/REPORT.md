# CareGap · When an offer no longer fits

26 December 2026 · Synthetic settlement audit. Every offer uses the [actual browser funding engine](../../demo/funds.js). The engine enforces the approved amount and destinations. The scenario generator supplies fictional choices. **No donor behavior or conversion was observed.**

With a shared RM6 sponsor allowance per run, five of ten elective donors choosing the pool, and five prepared to review a smaller amount, 1,073 of 1,536 simulated attempts settled. With the same attempts limited to their original size, 995 settled. The second review left RM545.89 less unmet across 128 runs. One run went the other way. The comparison isolates a behavior assumption. It cannot predict a change in donations from adding a button.

## Paired design

- Use the [prior settlement replay](../../funding-lab/replay.cjs) as a check. Ten separate RM10 gifts against RM12 gaps consume RM20 of RM50. RM20 gaps consume RM50. Both are tested against this runner.
- For each of 64 deterministic batches, seeds 194–257, create eight verified RM50 requests with remaining needs RM5, RM8.05, RM12, RM15.75, RM20, RM24, RM30 and RM40.95. Shuffle three urgent labels and verification ages of zero to seven days. One additional invoice closes after review. Another was verified eight days ago. Each gets one direct RM10 attempt before other donors arrive. Both must fail without moving any money or changing destination.
- The other ten offers are RM5 twice, RM7.50, RM8.50, RM10 three times, RM12.50, RM15 and RM20. Each donor has a seeded choice of direct recipient, with repeats allowed. Run each batch in forward and reverse elective order. The two orders reuse cases and choices, so the 128 runs are dependent. Per comparison arm there are 1,536 attempted donors, including 256 deliberate failures, RM15,808 offered, 1,024 eligible requests including 384 urgent cases, and RM19,936 eligible need.
- Cross sponsor limits RM0, RM6 and RM50 with zero, five or ten of the ten elective donors explicitly choosing pooled funding. Direct gifts stay on their selected case. Pool gifts follow the app's urgent-first redistribution rule. Changing the pool share changes an assumption about consent. Nobody is moved to the pool after rejection.
- Within each cell compare original amount only against a fresh review if the original gift exceeds a positive remaining need. Exactly five elective donors are preassigned willingness to choose the smaller amount, shuffled separately from pool choices. Those donors must accept a new quote on the same target. There is no automatic charge or backfill. An unavailable request remains unavailable.
- For every made or rejected offer, check unchanged state before approval or on rejection, caps, exact integer shares, urgency order, duplicate confirmation, destination and remaining need. Reconcile accepted plus rejected against attempts and retained donor amount plus sponsor plus unmet against opening eligible need. Count a request as complete only when its full gap is funded.

## Mixed choice results

Each row totals 128 synthetic runs. “Smaller” counts confirmed reduced offers. There can be fewer net new acceptances because earlier settlements change later opportunities. Rejections count each donor once after any fresh review.

| Sponsor per run | Review | Accepted | Rejected | Smaller | Completed | Donor RM | Match RM | Unmet RM | Urgent unmet RM |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| RM0 | Original | 1,019 | 517 | 0 | 320 | 10,279.00 | 0 | 9,657.00 | 764.40 |
| RM0 | Fresh | 1,094 | 442 | 86 | 388 | 10,771.36 | 0 | 9,164.64 | 691.82 |
| RM6 | Original | 995 | 541 | 0 | 349 | 10,013.00 | 768.00 | 9,155.00 | 577.70 |
| RM6 | Fresh | 1,073 | 463 | 89 | 416 | 10,558.89 | 768.00 | 8,609.11 | 500.14 |
| RM50 | Original | 920 | 616 | 0 | 628 | 9,330.50 | 6,371.69 | 4,233.81 | 0.95 |
| RM50 | Fresh | 986 | 550 | 74 | 664 | 9,726.90 | 6,370.39 | 3,838.71 | 0.95 |

At RM6, original rejections split into 128 closures, 224 unavailable selections including stale requests, and 189 offers too large. After reconsideration they split into 128, 246 and 89. Unmet need fell in 72 of 128 paired sequences, tied in 55 and rose in one. Reversing arrival order changed aggregate unmet need in 43 of 64 original batches and 51 of 64 fresh-review batches. These are scenario counts without a sampling model.

At RM50 the mixed fresh-review runs used RM6,370.39 of RM6,400 available. They completed more cases than at RM6 but accepted fewer donors, because sponsored cases can fill early. With direct choices only at RM50, 814 offers settled, 469 requests completed and RM8,137.85 remained unmet. With all ten elective donors choosing pooled funding, 1,280 settled, 896 completed and RM288 remained unmet. This last result depends on widespread consent and sufficient total need. The full [18-cell aggregate file](results.json) reports all rejection types, sen totals and order sensitivity.

## A counterexample

Two open needs are RM7 and RM9. There is no sponsor. The first donor offers RM10 to the RM7 case only. The second offers RM10 to the pool and declines a smaller gift. If the first offer fails, the second fits and RM6 remains unmet. If the first donor explicitly approves RM7, only RM9 remains open. The second offer then fails and RM9 remains unmet. The number of accepted gifts is identical. A regression test checks both paths.

**Decision.** Preserve exact approval and donor choice. Test comprehension of the revised amount and sponsor share with consenting users before making any behavioral claim. These scenarios use gross earmarked amounts. Small payments may face minimum charges or fees, and overhead needs separate funding. No inference about actual net receipts, invoice verification, provider approval, sponsorship or a competition score follows.

## Reproduce

From the workspace root with Node 24.19.0, no packages or network needed.

~~~powershell
node --test experiments/funding-stress/stress.test.cjs
node experiments/funding-stress/stress.cjs
Get-FileHash experiments/funding-stress/results.json -Algorithm SHA256
~~~

Added [runner](stress.cjs), [seven checks](stress.test.cjs), this report and aggregate JSON. The suite initially failed because the module was absent, then passed 7/7. Two runs reproduced SHA-256 `7CE4C1BC88B3D54A425140D4E19FE769092205C66D93EE5358409FDA83E85FC1`. No change to the public application, finance assumptions, research data, model or submission.
