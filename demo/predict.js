/* Classic script for offline use. Load model.js first. */
(() => {
  "use strict";
  const model = globalThis.careGapModel;
  if (model?.schema !== 1) throw new Error("Unsupported CareGap model");
  globalThis.forecast = pet => {
    const features = [];
    for (const [name, min, max] of model.fields) {
      const value = pet?.[name];
      if (!Number.isInteger(value) || value < min || value > max) {
        throw new RangeError(name + " must be an integer from " + min + " to " + max);
      }
      const scale = model.scale[name];
      if (scale) features.push((value - scale[0]) / scale[1]);
      else for (const category of model.categories[name]) features.push(+(value === category));
    }
    let score = model.intercept;
    for (const tree of model.trees) {
      let node = tree[0];
      while (node.length > 1) {
        const [feature, threshold, left, right] = node;
        node = tree[features[feature] <= threshold ? left : right];
      }
      score += node[0];
    }
    const band = model.cuts.filter(cut => pet.Age >= cut).length;
    return {probability: 1 / (1 + Math.exp(-score)), baseline: model.rule[pet.Type][band]};
  };
})();
