/* Editorial publication layer; models and form behavior are deliberately unchanged. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),redirects=require('../data/tool-redirects.json'),editorial=require('../contents/Tools/mortgage-editorial.json');
const fixture={usa:require('../tests/fixtures/us-tools-inputs.json'),canada:require('../tests/fixtures/canada-tools-inputs.json'),...require('../tests/fixtures/country-tools-inputs.json')};
const countries={usa:['us','United States','USD'],canada:['canada','Canada','CAD'],uk:['uk','United Kingdom','GBP'],australia:['australia','Australia','AUD'],newzealand:['newzealand','New Zealand','NZD'],india:['india','India','INR'],europe:['europe','Europe','EUR']};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reading=require('../contents/Tools/reading-results.json');
const update='2026-12-15';
const guides={india:'india-emi-reset',europe:'europe-mortgage-offer',newzealand:'nz-mortgage-calculator',usa:'usa-down-payment-calculator',uk:'uk-mortgage-calculator',canada:'canada-mortgage-calculator',australia:'australia-mortgage-calculator'};
const guideLabels={usa:'US down payment examples',india:'How a rate reset changes your EMI',europe:'How to compare two EU mortgage offers'};
function extraDate(c,reviewed){
 return reviewed&&c.id!=='mortgage'?update:editorial.reviewedOn;
}
function scenarios(country,c){
 const key=country+'/'+c.id;
 const input={...fixture[country][c.id]};
 // Explicit assumptions for illustrations only. Never prefill personal fields.
 if(key==='usa/tax-deduction')Object.assign(input,{saltLimit:40000,standard:15750});
 if(key==='india/tds')input.confirmed='yes';
 if(key==='australia/lmi-rate')input.down=70000;
 if(key==='australia/lmi')input.down=105000;
 return input;
}
function metricLabel(c,m){
 return c.id==='pmay-screen'&&['numeric','confirmed'].includes(m.key)?m.label+' (1 = yes, 0 = no)':m.label;
}
function interpretation(country,c){
 const [file,label,currency]=countries[country],key=country+'/'+c.id;
 const C=require('../js/'+file+'-tools-catalog'),M=require('../js/'+file+'-tools-models');
 const [question,answer,field,next]=reading[key];
 const original=scenarios(country,c), alternative={...original,[field]:next};
 const fieldLabel=c.fields.find(f=>f.key===field).label;
 const run=x=>M.calculate(c.id,C.validate(c.id,x)).metrics;
 const first=run(original), second=run(alternative);
 const format=(x,u)=>x.toLocaleString('en-US',u==='money'?{style:'currency',currency}:{maximumFractionDigits:6})+(u==='percent'?'%':'');
 const changes=[];
 for(const m of first){
  const b=second.find(t=>t.label===m.label && t.unit===m.unit);
  if(!b || !Number.isFinite(m.value)|| !Number.isFinite(b.value))continue;
  if(format(m.value,m.unit)===format(b.value,b.unit))continue;
  changes.push('<tr><th scope="row">'+esc(metricLabel(c,m))+'</th><td>'+format(m.value,m.unit)+'</td><td>'+format(b.value,b.unit)+'</td></tr>');
 }
 if(!changes.length)throw Error('No observable change in '+key);
 const table='<div class="tool-table-scroll" tabindex="0" role="region" aria-label="Alternative calculation"><table><thead><tr><th scope="col">Comparison</th><th scope="col">Original</th><th scope="col">Alternative</th></tr></thead><tbody><tr><th scope="row">'+esc(fieldLabel)+'</th><td>'+format(original[field])+'</td><td>'+format(next)+'</td></tr>'+changes.slice(0,6).join('')+'</tbody></table></div>';
 const refs=c.refs.filter(r=>typeof r==='string'&&r.startsWith('https://'));
 if(key==='usa/tax-deduction')refs.push('https://www.irs.gov/publications/p530','https://www.irs.gov/publications/p501');
 const links=[...new Set(refs)].map(r=>{const u=new URL(r);return '<a href="'+esc(r)+'">'+esc(u.hostname.replace(/^www\./,'')+(u.hostname.endsWith('irs.gov')?' '+u.pathname.split('/').pop():''))+'</a>';}).join(' · ');
 if(!links)throw Error('Missing source '+key);
 const faq=[
  [esc(question),esc(answer)],
  ['How do I reproduce the alternative?', 'Start with the worked inputs above. Change “'+esc(fieldLabel)+'” from '+format(original[field])+' to '+format(next)+' and calculate again. Keep all other entries fixed. The comparison shows selected changes, with amounts in '+currency+'.'],
  ['Where can I check the assumptions?', 'Check the date and scope of the original guidance at '+links+'. Use the terms and figures on your own documents for a personal estimate.']
 ];
 return {written:'<h2>Changing one assumption</h2>'+table,faq:faq.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')};
}
function examples(country,c){
 const [file,label,currency]=countries[country],C=require('../js/'+file+'-tools-catalog'),M=require('../js/'+file+'-tools-models');
 const input=scenarios(country,c);
 if(c.fields.some(f=>input[f.key]===''||input[f.key]===undefined))throw Error('Incomplete worked example '+country+'/'+c.id);
 const result=M.calculate(c.id,C.validate(c.id,input));
 const value=(v,type)=>typeof v!=='number'?esc(v):type==='money'?new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:2}).format(v):new Intl.NumberFormat('en-US',{maximumFractionDigits:6}).format(v)+(type==='percent'?'%':'');
 const entries=c.fields.map(f=>`<tr><th scope="row">${esc(f.label)}</th><td>${f.type==='select'?esc((f.options.find(o=>o[0]===String(input[f.key]))||[])[1]||input[f.key]):value(input[f.key])}</td></tr>`).join('');
 const metrics=result.metrics.slice(0,6).map(m=>`<tr><th scope="row">${esc(metricLabel(c,m))}</th><td>${m.value===null?'Not defined for this scenario':value(m.value,m.unit)}</td></tr>`).join('');
 return `<section class="worked-example" aria-labelledby="example-heading"><h2 id="example-heading">Worked ${esc(label)} example</h2><p>This is a hypothetical arithmetic example in ${currency}, not a current lender quote, market observation or borrower record. The same calculator model produces the figures below. Its input assumptions are shown so that you can reproduce or change the scenario.</p><div class="tool-table-scroll" tabindex="0" role="region" aria-label="Illustrative input assumptions"><table><thead><tr><th scope="col">Assumed input</th><th scope="col">Illustration value</th></tr></thead><tbody>${entries}</tbody></table></div><div class="tool-table-scroll" tabindex="0" role="region" aria-label="Worked calculator output"><table><thead><tr><th scope="col">Calculated measure</th><th scope="col">Result</th></tr></thead><tbody>${metrics}</tbody></table></div><p>${country==='canada'&&c.id==='land-transfer-tax'?'Tax calculations apply statutory rounding where stated, including whole-dollar rounding for New Brunswick. Other displayed amounts are rounded for readability.':'Amounts use unrounded intermediate arithmetic and are rounded only for display.'} Selecting different costs, rates, payment dates or terms can change the result. No illustration value is prefilled into your personal financial fields.</p></section>`;
}
function build(options={}){
 for(const[country,[file,label]]of Object.entries(countries)){
  if(options.country&&options.country!==country)continue;
  const C=require('../js/'+file+'-tools-catalog');
  for(const c of C.catalog){
   const p=path.join(root,'tools',country,c.id+'.html');if(!fs.existsSync(p))continue;
   let s=fs.readFileSync(p,'utf8');
   s=s.replace(/<!-- EDITORIAL CONTENT -->[\s\S]*?<!-- END EDITORIAL CONTENT -->\s*/g,'').replace(/<p class="tool-byline">[\s\S]*?<\/p>\s*/g,'');
   s=s.replace(/<p class="tool-notice"(?: data-result-notice)?>Educational estimate, not financial advice\.[\s\S]*?<\/p>/g,'');
   const alias=redirects[country]?.[c.id],primary=c.id==='mortgage',reviewed=!alias&&(primary||Object.hasOwn(reading,country+'/'+c.id));
   const revised=extraDate(c,reviewed);
   const extra=reviewed&&!primary?interpretation(country,c):null;
   s=s.replace(/<meta name="robots" content="[^"]*">\s*/g,'');
   if(!reviewed)s=s.replace('</head>','<meta name="robots" content="noindex,follow">\n</head>');
   s=s.replace(/(<link rel="canonical" href=")[^"]*(">)/,(_,a,b)=>a+'https://mortgageproglobal.com/tools/'+country+'/'+(alias||c.id)+b);
   const localTitle=/^(?:USA?|UK|United States|United Kingdom|Canada|Canadian|Australia|Australian|India|Indian|New Zealand|NZ|Europe|European)\b/.test(c.title)?c.title:label+' '+c.title;
   const description=localTitle+'. '+c.description;
   s=s.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,(all,json)=>{const d=JSON.parse(json);if(d['@type']==='WebApplication'){d.description=description;d.dateModified=revised;}return '<script type="application/ld+json">'+JSON.stringify(d)+'</script>';});
   s=s.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*(">)/g,(_,a,b)=>a+esc(description)+b);
   s=s.replace(/(<title>)[\s\S]*?(<\/title>)/,(_,a,b)=>a+esc(localTitle)+' | MortgagePro Global'+b);
   const byline=`<p class="tool-byline">Published by <a href="/about">REO Technologies</a> · Publisher contact: <a href="/authors/abdul-raheem">Abdul Raheem</a>. Explanation and example arithmetic revised ${revised}. source-specific dates are stated separately. No licensed financial review is claimed.</p>`;
   s=s.replace(/(<h1>[\s\S]*?<\/h1>)/,'$1\n'+byline);
   s=s.replace(/Rules reviewed /g,'Reference scope documented ').replace(/Updated October 25, 2026 · /g,'');
   s=s.replace(/(<p class="tool-meta">)Rounded display amounts/,`<p class="tool-notice" data-result-notice>Educational estimate, not financial advice. <a href="/disclaimer">Disclaimer</a> · <a href="/methodology">Methodology</a> · <a href="/corrections-policy">Corrections</a>.</p>$1Rounded display amounts`);
   const written=extra?extra.written:reviewed?editorial[country].sections.map(([h,t])=>'<h2>'+esc(h)+'</h2><p>'+esc(t)+'</p>').join(''):'';
   const faq=extra?'<section aria-labelledby="tool-faq-heading"><h2 id="tool-faq-heading">Reading the results</h2>'+extra.faq+'</section>':reviewed?'<section aria-labelledby="tool-faq-heading"><h2 id="tool-faq-heading">Questions about this '+esc(label)+' mortgage estimate</h2>'+editorial[country].faqs.map(([q,a])=>'<details><summary>'+esc(q)+'</summary><p>'+esc(a)+'</p></details>').join('')+'</section>':'';
   const section=reviewed?'<section class="tool-explanation">'+written+'</section>':'';
   const guide=primary?'<p class="tool-byline-link"><a href="/blog/'+guides[country]+'">'+esc(guideLabels[country]||label+' mortgage guide and worked scenarios')+'</a></p>':'';
   const content='<!-- EDITORIAL CONTENT -->'+(primary?section+guide+examples(country,c):examples(country,c)+section)+faq+'<!-- END EDITORIAL CONTENT -->\n';
   s=s.replace(/(?=<section aria-labelledby="related-heading">)/,content);
   fs.writeFileSync(p,s);
  }
 }
 const flat={};for(const[c,aliases]of Object.entries(redirects))for(const[from,to]of Object.entries(aliases))flat['/tools/'+c+'/'+from]='/tools/'+c+'/'+to;
 const files=[];function visit(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(['.git','Designs','node_modules','audit'].includes(e.name))continue;const p=path.join(dir,e.name);if(e.isDirectory())visit(p);else if(e.name.endsWith('.html'))files.push(p);}}visit(root);
 for(const p of files){let s=fs.readFileSync(p,'utf8');
  s=s.replace(/<a\b[^>]*href="(\/tools\/[^"?#]+)"[^>]*class="tc"[^>]*>[\s\S]*?<\/a>/g,(all,url)=>flat[url]?'':all);
  s=s.replace(/href="(\/tools\/[^"?#]+)([?#][^"]*)?"/g,(all,url,tail)=>flat[url]?'href="'+flat[url]+(tail||'')+'"':all);
  // Related lists can otherwise repeat the same survivor after alias resolution.
  s=s.replace(/<nav aria-label="Related calculators"[\s\S]*?<\/nav>/g,nav=>{const seen=new Set();return nav.replace(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g,(a,u)=>seen.has(u)?'':(seen.add(u),a));});
  fs.writeFileSync(p,s);
 }
 const worker=path.join(root,'_worker.js');let w=fs.readFileSync(worker,'utf8');
 const block='// TOOL REDIRECTS START\nconst TOOL_REDIRECTS = '+JSON.stringify(flat,null,2)+';\n// TOOL REDIRECTS END\n';
 w=/\/\/ TOOL REDIRECTS START/.test(w)?w.replace(/\/\/ TOOL REDIRECTS START[\s\S]*?\/\/ TOOL REDIRECTS END\n/,block):block+w;fs.writeFileSync(worker,w);
 const sitemap=path.join(root,'sitemap.xml');let sm=fs.readFileSync(sitemap,'utf8');
 sm=sm.replace(/\s*<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g,(all,url)=>{const u=new URL(url),relative=u.pathname.replace(/^\//,'');const p=path.join(root,relative?(relative.endsWith('/')?relative+'index.html':relative+'.html'):'index.html');if(flat[u.pathname])return '';if(fs.existsSync(p)&&/name="robots" content="noindex,follow"/.test(fs.readFileSync(p,'utf8')))return '';return all;});
 sm=sm.replace(/(<url><loc>https:\/\/mortgageproglobal.com\/tools\/[^<]+<\/loc><lastmod>)[^<]+(<\/lastmod>)/g,(_,a,b)=>a+update+b);
 fs.writeFileSync(sitemap,sm);
 console.log('Published calculator explanations and comparisons. Consolidated '+Object.keys(flat).length+' proven aliases.');
}
if(require.main===module)build();module.exports={build,examples};
