# CareGap

[Open the simulated shelter fund](https://jayant-kernel.github.io/caregap-petfinder/) · [Inspect the notebook](notebook/CareGap.ipynb) · [See the evaluation](experiments/build-notebook/holdout.json)

Milo needs RM12 more for food. If a donor offers RM10 and a sponsor has RM6 left, only RM2 of the sponsor budget should be used. CareGap shows where each sen goes and lets a shelter plan ahead for animals still waiting after 30 days.

## Try it in a minute

1. Review the default RM10 gift. Confirm it, open the receipt and refund it. Check that RM6 is available to match again.
2. In the shared fund, enter RM60. The sponsor adds RM6. The three requests receive RM50, RM8 and RM8. Inspect each source before confirming. Sponsor shares are proportional to those totals. Leftover sen go to the largest fractional remainders, breaking ties in allocation order.
3. In the shelter planner, switch between the age and species rule and the tree model. Add a one-listing buffer and compare the proposals at RM40 per listing. Save the draft to see what a sponsor would be asked to commit.

All requests are fictional. Payments, sponsor commitments and verification are simulated. No card data, account or API key is needed. The page holds changes in memory until reset or reload. Use fictional details only. Open `docs/index.html` locally to run offline. The seven runtime files require no build step.

## Evidence and limits

The [evaluation plan](experiments/FREEZE.md) fixes the model and comparator. Grouping by rescuer avoids putting the same rescuer in training and evaluation. On 2,634 historical listings from 1,119 reserved rescuers, average absolute error in the count waiting past day 30 fell from 0.72728 to 0.69736 listings per rescuer. Brier loss improved, while ten-bin calibration error increased. The data can include profiles updated after intake and listings from different dates. These are proxies for planning. We have no measured increase in donations.

Staff set urgency independently. See the [simulated policy comparison](experiments/policy.md) for the tradeoff between reaching urgent cases and finishing requests. The [monthly scenarios](experiments/economics.json) use integer sen per 1,000 active users. Ten RM10 gifts and a RM50 match less RM33 assumed costs leave RM117. With three gifts, no sponsor and RM50 hosting, the projected loss is RM50.90. These are assumptions.

## Reproduce the analysis

Attach the [PetFinder.my AI Fur Good starter data](https://www.kaggle.com/competitions/petfinder-ai-fur-good/data) to the notebook in Kaggle. Run all cells with CPU and internet disabled. For local use, place the authorized Adoption Prediction training CSV under `private-data/petfinder-adoption-prediction/train/train.csv` and run from the repository or notebook folder. The reference environment used Python 3.12, scikit-learn 1.9.1, NumPy 2.5.3 and pandas 3.0.5. The notebook contains the training, validation, export and fixed evaluation code.

The refit produces `model.js` and synthetic checks for that run. Library versions can change the refit. The frozen evaluation uses the embedded browser weights, exported as `browser-model.js`, and 361 separate synthetic examples. Compare that file with `docs/model.js`. The notebook checks the training file digest before using reserved outcomes. The [development summary](experiments/build/validation.json) is separate from the reserved results. Repeated evaluation of these groups provides no new independent evidence.

## Check the demo

From the repository root with Node 24, run the following checks. The first three use Node alone. The last three use the locked test dependencies and locally installed Google Chrome. Browser tests generate local evidence. The site check binds only to loopback for the duration of the test.

```sh
node --test tests/funds.test.js
node experiments/parity.cjs
node experiments/policy.js
npm ci --prefix tests --ignore-scripts
node tests/browser.cjs
node tests/accessibility.cjs
node tests/site.cjs
```

For production use, a verified shelter would need an authenticated server, timestamped evidence, a payment provider, a transactional ledger and reconciliation of signed payment events. Only confirmed matches should settle. Repeated events must have no effect and refunds must reverse the original match. The browser cannot authorize payouts.

## Attribution and license

CareGap by Jayant-kernel. Original code, notebook code and model weights are under the [MIT License](LICENSE). Written documentation, including notebook prose, is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit Jayant-kernel, link to this repository and the license, and indicate changes. The underlying PetFinder.my data belongs to its respective rights holders, is governed by the competition terms and is excluded from this repository. Dependencies retain their own licenses.
