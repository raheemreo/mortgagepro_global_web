'use strict';
// A dated observation for teaching rate spreads, independent of the live feed.
const fs=require('node:fs'),path=require('node:path');
const survey=require('../data/homepage-example.json');
const fields={
  observed:new Date(survey.observed+'T00:00:00Z').toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}),
  fixed30:survey.fixed30.toFixed(2)+'%',
  fixed15:survey.fixed15.toFixed(2)+'%',
  spread:Math.round((survey.fixed30-survey.fixed15)*100)+' basis points'
};
const file=path.join(__dirname,'../index.html');
let s=fs.readFileSync(file,'utf8');
for(const [key,value] of Object.entries(fields)){
 const field=new RegExp('(<[^>]+data-survey="'+key+'"[^>]*>)[^<]*(<\\/[^>]+>)');
 if(!field.test(s))throw Error('Missing survey field '+key);
 s=s.replace(field,(_,a,b)=>a+value+b);
}
if(!s.includes('href="'+survey.source+'"'))throw Error('Survey citation missing');
// Count the published, canonical guides. The directory and aliases are not articles.
const xml=fs.readFileSync(path.join(__dirname,'../sitemap.xml'),'utf8');
const articles=new Set(Array.from(xml.matchAll(/<loc>https:\/\/mortgageproglobal\.com\/blog\/([a-z0-9-]+)<\/loc>/g),m=>m[1]));
if(!articles.size||!s.includes('data-guide-count>'))throw Error('Missing canonical guide count or homepage field');
s=s.replace(/data-guide-count>[^<]*/, 'data-guide-count>'+articles.size+' guides');
fs.writeFileSync(file,s);

