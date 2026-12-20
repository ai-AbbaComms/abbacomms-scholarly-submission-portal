const path = require('path');
const fs = require('fs');
const cp = require('child_process');
const npm = path.join(process.env.APPDATA,'npm','node_modules','npm','node_modules');
const cacheLib = require(path.join(npm,'cacache'));
const semver = require(path.join(npm,'semver'));
const cache = path.join(process.env.LOCALAPPDATA,'npm-cache','_cacache');
const root = process.cwd();
async function main() {
 const entries = Object.keys(await cacheLib.ls(cache));
 const installed = new Map();
 async function install(name, range, parent=root, optional=false) {
  const base='make-fetch-happen:request-cache:https://registry.npmjs.org/'+name+'/-/'+name.split('/').pop()+'-';
  const choices=entries.filter(k=>k.startsWith(base)&&k.endsWith('.tgz')).map(k=>({key:k,version:k.slice(base.length,-4)})).filter(x=>semver.valid(x.version)&&semver.satisfies(x.version,range,{includePrerelease:true})).sort((a,b)=>semver.rcompare(a.version,b.version));
  if (!choices.length) {if(optional){console.log('Optional unavailable:',name,range);return;} throw Error('Not cached: '+name+' '+range)}
  const chosen=choices[0];
  let target=path.join(root,'node_modules',name);
  if(installed.has(target)&&installed.get(target)!==chosen.version) target=path.join(parent,'node_modules',name);
  if(installed.has(target)) return;
  installed.set(target,chosen.version);
  const data=await cacheLib.get(cache,chosen.key);
  const temp=path.join(root,'.cache-extract.tgz');
  fs.writeFileSync(temp,data.data); fs.mkdirSync(target,{recursive:true});
  cp.execFileSync('tar.exe',['-xzf',temp,'-C',target,'--strip-components=1'],{stdio:'pipe'});
  fs.unlinkSync(temp);
  const manifest=JSON.parse(fs.readFileSync(path.join(target,'package.json'),'utf8'));
  console.log(name,chosen.version);
  for(const [dep,ver] of Object.entries(manifest.dependencies||{})) await install(dep,ver,target);
 }
 const pkg=JSON.parse(fs.readFileSync('package.json','utf8').replace(/^\uFEFF/,''));
 for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies})) await install(name,version);
 await install('@next/swc-win32-x64-msvc','15.5.24');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
