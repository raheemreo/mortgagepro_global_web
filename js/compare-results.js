/* One optional comparison per calculator, held in this page's memory only. */
(() => {
  'use strict';
  for (const host of document.querySelectorAll('.tool-workspace,[data-us-calculator],[data-global-calculator]')) {
    const form = host.querySelector('form');
    const results = host.querySelector('[data-results]');
    if (!form || !results) continue;
    const node = (tag, text) => {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      return el;
    };
    const box = node('section');
    box.className = 'compare-results';
    box.setAttribute('aria-label','Compare your calculations');
    const title = node('h2','Compare your figures');
    const status = node('p','Enter figures from your documents and calculate. You can keep a result here while you check another set of figures.');
    status.setAttribute('role','status');
    const keep = node('button','Keep for comparison');
    const forget = node('button','Clear comparison');
    keep.type = forget.type = 'button';
    keep.hidden = forget.hidden = true;
    const view = node('div');
    view.className = 'compare-scroll';
    box.append(title,status,keep,forget,view);
    host.after(box);
    let saved = null;
    const capture = () => {
      const metrics = new Map();
      for (const dt of results.querySelectorAll('dl dt')) {
        const dd = dt.nextElementSibling;
        if (dd && dd.tagName==='DD') metrics.set(dt.textContent.trim(), dd.textContent.trim());
      }
      const fields = new Map();
      for (const input of form.querySelectorAll('input[name],select[name]')) {
        const label = input.labels?.[0];
        const text = label ? Array.from(label.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim() : '';
        fields.set(input.name,{label:text||input.name,value:input.selectedOptions?.[0]?.textContent || input.value});
      }
      return metrics.size ? {metrics,fields} : null;
    };
    function update(current) {
      keep.hidden = !current || !!saved;
      forget.hidden = !saved;
      view.replaceChildren();
      view.removeAttribute('tabindex');
      if (!saved) {
        status.textContent = current ? 'Keep this result in this tab, then calculate with a second set of documented figures. Reset clears both.' : 'Run a calculation to compare two sets of figures. The comparison stays in this tab until you reset or leave.';
        return;
      }
      status.textContent = current ? 'Check that both columns cover the same time period and include the same costs.' : 'First result kept. Enter the next figures above and calculate again. Reset clears both.';
      const table = node('table');
      table.append(node('caption','Figures from your calculations'));
      const heading = table.createTHead().insertRow();
      for (const cell of current?['Item','Kept','Latest']:['Item','Kept']) {
        const th = node('th',cell); th.scope='col'; heading.append(th);
      }
      const body = table.createTBody();
      function row(label,a,b) {
        const tr = body.insertRow(), th = node('th',label);
        th.scope='row'; tr.append(th,node('td',a || '—'));
        if (current) tr.append(node('td',b || '—'));
      }
      for (const [key,f] of saved.fields) {
        const next = current?.fields.get(key);
        if (next && next.value!==f.value) row('Changed input · '+f.label,f.value,next.value);
      }
      for (const label of new Set([...saved.metrics.keys(),...(current?.metrics.keys()||[])])) {
        row(label,saved.metrics.get(label),current?.metrics.get(label));
      }
      view.tabIndex=0;
      view.append(table);
    }
    keep.addEventListener('click',()=>{
      saved=capture();
      update(null);
      if (saved) forget.focus({preventScroll:true});
    });
    forget.addEventListener('click',()=>{saved=null; update(capture()); if (!keep.hidden) keep.focus({preventScroll:true});});
    function clear() {saved=null;update(null);}
    form.addEventListener('reset',clear);
    window.addEventListener('pagehide',clear);
    form.addEventListener('input',()=>update(null));
    host.addEventListener('change',()=>update(null));
    // Read after the form's synchronous calculator, regardless of script order.
    host.addEventListener('submit',event=>{if(event.target===form) update(capture());});
  }
})();
