'use strict';
// The one-animal demo uses the existing browser model's field coding.
(() => {
  const bounds = Object.freeze({
    Age:[0,360], Gender:[1,3], MaturitySize:[1,4], FurLength:[1,3],
    Vaccinated:[1,3], Dewormed:[1,3], Sterilized:[1,3], Health:[1,3]
  });
  function validate(raw, Type) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || ![1,2].includes(Type)) {
      throw Error('Enter valid intake fields for one animal.');
    }
    const record = {Type,Quantity:1};
    for (const [field,[min,max]] of Object.entries(bounds)) {
      if (!Number.isInteger(raw[field]) || raw[field]<min || raw[field]>max) {
        throw Error('Enter valid intake fields for one animal.');
      }
      record[field]=raw[field];
    }
    return record;
  }
  function plan(cases, weekly, model, predict) {
    if (!Number.isSafeInteger(weekly)||weekly<0||weekly>99999999) throw Error('Enter a valid weekly care cost.');
    const included=[];
    let missing=0;
    for (const c of cases) {
      if (c.closed || c.ageDays>7) continue;
      if (!c.intake) {missing++;continue;}
      // Validate the stored values again. A malformed stored record cannot be forecast.
      const profile=validate(c.intake,c.Type);
      if (c.intake.Type!==profile.Type || c.intake.Quantity!==1) throw Error('Stored intake does not match the request.');
      const result=predict(profile);
      if (![result.probability,result.baseline].every(p=>Number.isFinite(p)&&p>=0&&p<=1)) {
        throw Error('The forecast is invalid.');
      }
      included.push({id:c.id,name:c.name,...result});
    }
    const count=included.reduce((sum,c)=>sum+(model?c.probability:c.baseline),0);
    const estimate=Math.round(weekly*count);
    const complete=missing===0 && included.length>0;
    return {included,missing,count,estimate,cap:complete?Math.floor(estimate/2):null,complete};
  }
  const api=Object.freeze({bounds,validate,plan});
  if (typeof module!=='undefined') module.exports=api;
  else globalThis.RoomIntake=api;
})();
