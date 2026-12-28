'use strict'
const esbuild = require('esbuild')
const {join} = require('node:path')
const {writeFileSync} = require('node:fs')
async function build() {
  const result = await esbuild.build({
    nodePaths:(process.env.NODE_PATH || '').split(require('node:path').delimiter).filter(Boolean),
    entryPoints:[join(__dirname,'worker.mjs')],bundle:true,format:'esm',write:false,
    loader:{'.html':'text','.css':'text','.js':'js'},
    external:['node:sqlite','cloudflare:workers'],
    plugins:[{name:'static-js',setup(build) {
      build.onLoad({filter:/\.js$/},args=>args.suffix==='?text'
        ? {loader:'text',contents:require('node:fs').readFileSync(args.path,'utf8')} : undefined)
    }}]
  })
  return result.outputFiles[0].text
}
if (require.main===module) build().then(text=>writeFileSync(join(__dirname,'bundle.mjs'),text))
module.exports = {build}
