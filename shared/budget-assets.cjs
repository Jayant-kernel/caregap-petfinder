'use strict'
// Convert the generated offline calculator to external scripts for the runtime's
// existing Content Security Policy. The input is a checked-in generated asset.
function budgetAssets(html) {
  const assets=new Map()
  let count=0
  const page=html.replace(/<script>([\s\S]*?)<\/script>/g,(_,body)=>{
    const name='/funding/script-'+(++count)+'.js'
    assets.set(name,body)
    return '<script src="'+name+'"></script>'
  })
  if(count!==3)throw Error('Unexpected budget lab script count')
  assets.set('/funding/index.html',page)
  return assets
}
module.exports={budgetAssets}
