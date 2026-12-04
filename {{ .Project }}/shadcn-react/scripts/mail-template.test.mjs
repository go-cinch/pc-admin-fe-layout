import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cleanContent,emptyContent,escapeHTML,parameterNames,renderSubject} from '../src/features/mail-template/content.ts';
test('localized draft parameter values are isolated and removed when unused',()=>{
 const c=emptyContent();c['zh-CN'].subject='收据 {{ amount }}';c['zh-CN'].preview_values={amount:'10',old:'deleted'};
 assert.deepEqual(cleanContent(c)['zh-CN'].preview_values,{amount:'10'});
 assert.equal(renderSubject(c['zh-CN']),'收据 10');assert.equal(c['en-US'].subject,'');
 assert.deepEqual(parameterNames('{{a}} {{a}} {{ b }}'),['a','b']);
 assert.equal(escapeHTML('A < B & C'),'A &lt; B &amp; C');
});

test('bilingual insertion keeps the same slot across translated paragraphs', async () => {
  const { correspondingRange }=await import('../src/features/mail-template/content.ts');
  const zh='<p>你好</p>', en='<p>Hello</p>';
  assert.deepEqual(correspondingRange(zh,en,5,5),{start:8,end:8});
  assert.equal(correspondingRange(zh,'<ul><li>Hello</li></ul>',5,5),undefined);
});

test('version comparison aligns unchanged lines and retains both sides of replacements', async () => {
  const {compareLines}=await import('../src/features/mail-template/comparison.ts');
  const rows=compareLines('first\nold\nlast','first\nnew\nlast');
  assert.deepEqual(rows.filter(row=>!row.changed).map(row=>row.before.text),['first','last']);
  assert.deepEqual(rows.flatMap(row=>row.before?[row.before.text]:[]),['first','old','last']);
  assert.deepEqual(rows.flatMap(row=>row.after?[row.after.text]:[]),['first','new','last']);
});

test('drafts can be incomplete, while publication validates both translations', async()=>{
  const {validateTemplate}=await import('../src/features/mail-template/content.ts');
  const draft={name:'Receipt',template_id:'order.receipt',content:emptyContent()};
  assert.equal(validateTemplate(draft,false),undefined);
  assert.deepEqual(validateTemplate(draft,true),{key:'subjectRequired',locale:'zh-CN',field:'subject'});
  draft.content['zh-CN'].subject='订单';draft.content['zh-CN'].html='<p>订单</p>';
  assert.equal(validateTemplate(draft,true).locale,'en-US');
  draft.content['en-US'].subject='Order';draft.content['en-US'].html='<p>{{customer}}</p>';
  assert.equal(validateTemplate(draft,true),undefined);
  draft.content['en-US'].html='<p>{{missing</p>';
  assert.equal(validateTemplate(draft,false).key,'parameterInvalid');
});
