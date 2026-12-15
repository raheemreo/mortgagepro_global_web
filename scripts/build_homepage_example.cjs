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
fs.writeFileSync(file,s);

