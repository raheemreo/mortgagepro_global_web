/* Editorial publication layer; models and form behavior are deliberately unchanged. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),redirects=require('../data/tool-redirects.json'),editorial=require('../contents/Tools/mortgage-editorial.json');
const countries={usa:['us','United States','USD'],canada:['canada','Canada','CAD'],uk:['uk','United Kingdom','GBP'],australia:['australia','Australia','AUD'],newzealand:['newzealand','New Zealand','NZD'],india:['india','India','INR'],europe:['europe','Europe','EUR']};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reading=require('../contents/Tools/reading-results.json');
const revisions=require('../data/document-revisions.json');
const revisionFor=key=>revisions['tools/'+key]||'2026-12-15';
const checks=require('../contents/Tools/document-checks.json');
// Distinguish calculators that share an arithmetic model but use different documents.
const summaries={
 'usa/homeowner-insurance':'Budget a home policy renewal using the annual premium and the deductible on the declarations page.',
 'usa/ho6':'Budget your condo unit policy separately from the association’s master policy and check the deductible.',
 'usa/flood':'Convert a flood insurance quote to monthly cost and identify the deductible for the coverage you are checking.',
 'usa/hurricane':'Translate the wind deductible on your policy into a dollar amount and budget the quoted storm premium.',
 'uk/sdlt':'Check residential Stamp Duty Land Tax in England and Northern Ireland using the purchase price and applicable buyer category.',
 'uk/lbtt':'Estimate Scottish residential Land and Buildings Transaction Tax using the applicable buyer category, including additional dwellings.',
 'uk/ltt':'Compare Welsh residential Land Transaction Tax bands with the category on your completion statement.',
 'india/section-80c':'Measure the effect of eligible housing principal within the remaining old-regime deduction limit, including rebate effects.',
 'india/section-24b':'Check how a confirmed eligible home loan interest deduction changes old-regime tax, including the effect of the rebate.'
};
const assets='<link rel="stylesheet" href="/css/compare-results.css">\n<script src="/js/compare-results.js" defer></script>\n</head>';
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
   const revised=reviewed?revisionFor(country+'/'+c.id):editorial.reviewedOn;

   s=s.replace(/<meta name="robots" content="[^"]*">\s*/g,'');
   if(!reviewed)s=s.replace('</head>','<meta name="robots" content="noindex,follow">\n</head>');
   s=s.replace(/(<link rel="canonical" href=")[^"]*(">)/,(_,a,b)=>a+'https://mortgageproglobal.com/tools/'+country+'/'+(alias||c.id)+b);
   const localTitle=/^(?:USA?|UK|United States|United Kingdom|Canada|Canadian|Australia|Australian|India|Indian|New Zealand|NZ|Europe|European)\b/.test(c.title)?c.title:label+' '+c.title;
   const summary=summaries[country+'/'+c.id]||c.description;
   s=s.replace(/<p class="tool-intro">.*?<\/p>/,'<p class="tool-intro">'+esc(summary)+'</p>');
   const description=localTitle+'. '+summary;
   s=s.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,(all,json)=>{const d=JSON.parse(json);if(d['@type']==='WebApplication'){d.description=description;d.dateModified=revised;}return '<script type="application/ld+json">'+JSON.stringify(d)+'</script>';});
   s=s.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*(">)/g,(_,a,b)=>a+esc(description)+b);
   s=s.replace(/(<title>)[\s\S]*?(<\/title>)/,(_,a,b)=>a+esc(localTitle)+' | MortgagePro Global'+b);
   const byline=`<p class="tool-byline">Published by <a href="/about">REO Technologies</a> · Publisher contact: <a href="/authors/abdul-raheem">Abdul Raheem</a>. Guide updated ${revised}. Check each source for its effective date. No licensed financial review is claimed.</p>`;
   s=s.replace(/(<h1>[\s\S]*?<\/h1>)/,'$1\n'+byline);
   s=s.replace(/Rules reviewed /g,'Reference scope documented ').replace(/Updated October 2[56], 2026 · /g,'');
   s=s.replace(/(<p class="tool-meta">)Rounded display amounts/,`<p class="tool-notice" data-result-notice>Educational estimate, not financial advice. <a href="/disclaimer">Disclaimer</a> · <a href="/methodology">Methodology</a> · <a href="/corrections-policy">Corrections</a>.</p>$1Rounded display amounts`);
   s=s.replaceAll('Reset example','Reset inputs').replace(/<p class="tool-notice">(?:Published mortgage reference:|Reference scope documented )[\s\S]*?<\/p>/g,'');
   s=s.replaceAll(' Enter your current figure or quote; zero explicitly excludes this cost where allowed.','')
    .replaceAll('Budget settings are editable.', 'Where a cost field permits zero, entering zero omits that cost.')
    .replaceAll('Inputs stay in this tab and are not saved or sent by the calculator.', 'The calculator processes inputs in this tab.');
   // Remove generic repeated hints together with their aria reference. Preserve field-specific guidance.
   s=s.replace(/(<input\b[^>]*?) aria-describedby="([^"]+)"([^>]*>)<small id="\2">(.*?)<\/small>/g,(all,before,id,after,help)=>{
    const detail=help.replace(/(?:^| )Enter your current figure(?: or quote)?; zero (?:explicitly )?excludes (?:an optional cost|this cost where allowed)\.$/,'').trim();
    if(!detail||/^(?:Match the contract or select a clearly labeled planning scenario|Planning setting; (?:change to match your situation|match the contract or scenario))\.$/.test(detail))return before+after;
    return all.replace(help,detail);
   });
   s=s.replace(assets,'</head>');
   if(!reviewed){fs.writeFileSync(p,s);continue;}
   s=s.replace('</head>',assets);
   const key=country+'/'+c.id;
   const [tip,href,link]=checks[key];
   const sections=primary?editorial[country].sections:[reading[key]];
   const written=sections.map(([q,a])=>'<h2>'+esc(q)+'</h2><p>'+esc(a)+'</p>').join('');
   const faq=primary?'<section aria-labelledby="tool-faq-heading"><h2 id="tool-faq-heading">Questions about this '+esc(label)+' mortgage estimate</h2>'+editorial[country].faqs.map(([q,a])=>'<details><summary>'+esc(q)+'</summary><p>'+esc(a)+'</p></details>').join('')+'</section>':'';
   const context='<aside class="document-check"><h2>Check against your paperwork</h2><p>'+esc(tip)+'</p><a href="'+esc(href)+'">'+esc(link)+'</a></aside>';
   const content='<!-- EDITORIAL CONTENT --><section class="tool-explanation">'+written+'</section>'+context+faq+'<!-- END EDITORIAL CONTENT -->\n';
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
  s=s.replace(/<nav aria-label="Related calculators"[\s\S]*?<\/nav>/g,nav=>{const seen=new Set(['/'+path.relative(root,p).split(path.sep).join('/').replace(/\.html$/,'')]);return nav.replace(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g,(a,u)=>seen.has(u)?'':(seen.add(u),a));});
  fs.writeFileSync(p,s);
 }
 const worker=path.join(root,'_worker.js');let w=fs.readFileSync(worker,'utf8');
 const block='// TOOL REDIRECTS START\nconst TOOL_REDIRECTS = '+JSON.stringify(flat,null,2)+';\n// TOOL REDIRECTS END\n';
 w=/\/\/ TOOL REDIRECTS START/.test(w)?w.replace(/\/\/ TOOL REDIRECTS START[\s\S]*?\/\/ TOOL REDIRECTS END\n/,block):block+w;fs.writeFileSync(worker,w);
 const sitemap=path.join(root,'sitemap.xml');let sm=fs.readFileSync(sitemap,'utf8');
 sm=sm.replace(/\s*<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g,(all,url)=>{const u=new URL(url),relative=u.pathname.replace(/^\//,'');const p=path.join(root,relative?(relative.endsWith('/')?relative+'index.html':relative+'.html'):'index.html');if(flat[u.pathname])return '';if(fs.existsSync(p)&&/name="robots" content="noindex,follow"/.test(fs.readFileSync(p,'utf8')))return '';return all;});
 sm=sm.replace(/(<url><loc>https:\/\/mortgageproglobal.com\/tools\/([^<]+)<\/loc><lastmod>)[^<]+(<\/lastmod>)/g,(_,a,key,b)=>a+revisionFor(key)+b);
 fs.writeFileSync(sitemap,sm);
 console.log('Published calculator explanations and comparisons. Consolidated '+Object.keys(flat).length+' proven aliases.');
}
if(require.main===module)build();module.exports={build};
