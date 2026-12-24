# CareGap simulated settlement checks

## Settlement rules

Money is integer sen. Quotes reserve no money. The target must be a single case or the explicitly selected pool. Closed cases, cases verified more than 7 days ago, and cases already covered get zero. A match is capped by gift, remaining sponsor budget, and the residual gap. Any change in funding terms before confirmation invalidates the quote. A refund reverses the entire receipt exactly once, including its sponsor portion, even after closure. The donor and sponsor share each allocation in proportion to their contributions. Fractional sponsor sen go to the largest remainders in allocation order for ties. For a RM60 gift plus RM6 matched, allocations of RM50, RM8 and RM8 include sponsor shares of RM4.54, RM0.73 and RM0.73. This browser demo assumes one trusted in-memory operator. No real payment, persistence or concurrent settlement is involved.

For a verified request with RM20 needed and RM8 previously covered, these are independent scenarios.

| Sponsor available | Donor | Event | Resulting funded | Remaining sponsor |
|---:|---:|---|---:|---:|
| 6 | 10 | Confirm, even with duplicate callback | 20 | 4 |
| 6 | 10 | Failed checkout or closure before confirming | 8 | 6 |
| 6 | 10 | Successful checkout then two refund callbacks | 8 | 6 |
| 0 | 10 | Donor alone | 18 | 0 |
| 6 | 1 | Small gift | 10 | 5 |
| 2 | 3 | Sponsor exhausted | 13 | 0 |
| 6 | 13 | Exceeds gap, reject | 8 | 6 |
| 6 | 0 | Empty gift, reject | 8 | 6 |

An overfunded request keeps its existing balance and receives no additional allocation. A closed request is never silently rerouted.

## Comparison plan

Use deterministic synthetic cases, identical arrivals and identical sponsor and donor budgets across policies. Compare first come, equal with redistribution, largest gap first, long-stay probability first, urgent-smallest first and urgent-equal with redistribution. The last is the demo rule. Use registration order for ties. Probability is a synthetic proxy, never a clinical judgment. All policies are allowed partial funding. Exclude stale and closed needs.

Count total residual and urgent unmet sen, cases completely covered and untouched, largest share of money, and the fraction of urgent cases skipped repeatedly. Report coverage denominators. Total residual must be identical if all distribute the same total to the same cases. This synthetic comparison cannot establish improved real-world fundraising, reliable shelter urgency labels or donor comprehension.

## Results from the simulator

Run `node --test tests/funds.test.js` and `node experiments/policy.js` at the project root with Node 24. The second command writes [results](policy-results.json) in integer sen. No external packages or data are needed. The funding tests include 5,000 comparisons to an independent round-robin reference. The first implementation gave 1, 4, 3, 2 sen on a ten-sen pool with gaps 1, 1200, 1200, 1200. A regression test now requires 1, 3, 3, 3 by rebalancing before spare sen are awarded.

With seed 194, 256 synthetic scenarios each have 20 simultaneous requests and four sequential gift offers. Each request needs RM10 to RM100 and starts with a uniformly selected covered amount below its need. Each has a 25% chance of urgency, 10% chance of closure and verification age from 0 to 9 days. The long-stay score is random and independent of urgency. Each gift is RM5 to RM40, capped at verified remaining need. Half the scenarios have RM60 matching capacity and half have none. No new cases or changes in status occur within a scenario. All pools are explicitly unrestricted.

| Policy | Urgent unmet RM | Urgent skipped twice | Fully covered | Untouched | Mean largest share |
|---|---:|---:|---:|---:|---:|
| First come | 17,531.25 | 725 | 1,096 | 2,360 | 45.80% |
| Largest gap first | 18,080.84 | 919 | 153 | 2,755 | 43.82% |
| Long-stay score first | 16,891.82 | 728 | 1,050 | 2,406 | 46.00% |
| Urgent then smallest | 5,189.70 | 153 | 1,651 | 1,805 | 35.95% |
| Equal across all | 16,989.21 | 0 | 908 | 0 | 8.52% |
| Urgent then equal (demo) | 5,189.70 | 0 | 1,013 | 912 | 29.98% |

Each policy spent RM30,307.74 and left RM70,449.54 unmet across all scenarios. Of 3,712 eligible cases, 949 were urgent. A skip means an urgent case still needed funds and received zero on two consecutive gift allocations, counted once per case. Largest share averages the fraction of each scenario's distributed money received by its largest recipient. Being allocated one sen is enough to avoid a skip. Gift sizes in this simulation always exceed the number of cases in sen. No zero-skip guarantee holds for arbitrary inputs.

The demo chooses equal sharing within the urgent tier when partial support has value. The smallest-first rule closed 638 more requests at the same urgent shortfall and could be preferable for indivisible bills. Equal sharing across all cases reached everyone with a higher urgent shortfall. Strict urgency priority can leave routine needs waiting indefinitely. A shelter pilot should test executable care thresholds, verification workload and fairness over time. This experiment does not evaluate trained model accuracy or demonstrate increased gifts.
