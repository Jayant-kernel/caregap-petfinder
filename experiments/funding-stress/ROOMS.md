# RM6 room replay

**Synthetic local result.** All six SQLite rows matched the [saved browser engine results](results.json) across 768 isolated rooms. Each of 6,318 simulated confirmations returned the same receipt on retry. After reopening each database, refunding every receipt and retrying each refund restored all opening balances and the RM6 allowance. The [room totals](rooms.json) were measured before this reversal check.

## Same offers, two review choices

The [original design](REPORT.md) supplies 64 fictional batches, seeds 194–257. Each runs twice with the ten elective offers in opposite orders. Every sequence also includes a request closed during review and one already eight days old. This gives 1,536 attempts and RM19,936 of eligible need per row. The sequences reuse decisions and are dependent. Every row used the full RM768 available across 128 rooms.

Direct, mixed and pooled mean zero, five or ten of the elective donors choose the pool. Five of ten are willing to review a smaller amount when an offer exceeds a positive gap. Fresh review keeps the same destination and requires a new quote. The original arm declines oversize offers.

| Destination | Review | Settled | Fully funded requests | Donor RM | Unmet RM | Urgent unmet RM |
|---|---|---:|---:|---:|---:|---:|
| Direct | Original | 768 | 82 | 7,100.50 | 12,067.50 | 4,537.25 |
| Direct | Fresh | 922 | 259 | 8,180.45 | 10,987.55 | 4,106.10 |
| Mixed | Original | 995 | 349 | 10,013.00 | 9,155.00 | 577.70 |
| Mixed | Fresh | 1,073 | 416 | 10,558.89 | 8,609.11 | 500.14 |
| Pooled | Original | 1,280 | 550 | 13,248.00 | 5,920.00 | 0 |
| Pooled | Fresh | 1,280 | 550 | 13,248.00 | 5,920.00 | 0 |

In the mixed comparison, unmet need fell in 72 sequences, stayed level in 55 and rose in one. An earlier small payment can leave too little room for a later offer. The pooled runs had enough total need to accept all elective offers at their original amounts.

## Projected incremental costs

Following the [monthly assumptions](../economics.json), allow RM1.35 per additional settlement and RM15 per extra staff hour. All other costs stay equal. The figures below compare fresh with original over 128 sequences. The last column divides the after-fee difference by 128 and then by RM0.25 per minute. Include time spent on unsuccessful reviews when testing these thresholds with operators.

| Destination | Extra settlements | Added support RM | Extra fees RM | After fees RM | Extra minutes per sequence to erase gain |
|---|---:|---:|---:|---:|---:|
| Direct | 154 | 1,079.95 | 207.90 | 872.05 | 27.25 |
| Mixed | 78 | 545.89 | 105.30 | 440.59 | 13.77 |
| Pooled | 0 | 0 | 0 | 0 | 0 |

The ledger credits gross allocations. Operating costs need separate funding. The fee and time estimates do not establish payment eligibility, actual staff workload, donor behavior or fundraising impact. A sequence represents 12 offers, with no assumed monthly conversion rate.

## Reproduce locally

Run from the workspace root with Node 24.19.0. The first command checks the saved files without rewriting them. The second regenerates only `rooms.json` after comparison succeeds.

```powershell
node --test experiments/funding-stress/rooms.test.cjs experiments/funding-stress/stress.test.cjs
node experiments/funding-stress/rooms.cjs
```

The [adapter](rooms.cjs) starts each room through [openRooms](../../shared/rooms.cjs) in a temporary SQLite file. It injects only the fictional case list, including prior support and verification timestamps. Reviews, owner closures, gifts, retries, reads and refunds use the real room interface. A [focused test](rooms.test.cjs) also expires a review at ten minutes before reopening the database and checking that confirmation fails without movement.

The adapter checks quote destinations, purposes, allocations and sponsor shares against a parallel engine run, then compares each sequence with the existing stress runner. It rebuilds donor and sponsor totals from the shelter view. The room imports the same allocation engine, so agreement checks storage and transaction behavior. This serial run excludes linked budgets, concurrent writes, HTTP, browsers, live providers and the RM0 and RM50 engine scenarios.
