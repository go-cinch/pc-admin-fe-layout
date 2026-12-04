import assert from 'node:assert/strict';
import {test} from 'node:test';
import {client, freshEdits, overlay, footerLink} from '../src/features/preferences/model.ts';

test('shadcn patches preserve sibling preference fields', () => {
  assert.equal(client, 'shadcn_pc');
  const base={theme:{mode:'dark', builtin_type:'vercel'}, copyright:{enable:true}};
  assert.deepEqual(overlay(base,{theme:{mode:'light'}}),{theme:{mode:'light',builtin_type:'vercel'},copyright:{enable:true}});
  assert.equal(base.theme.mode,'dark');
});

test('only recent explicit anonymous changes follow login', () => {
  const now=90_000_000;
  assert.deepEqual(freshEdits({'theme.mode':{value:'dark',at:now},'theme.builtin_type':{value:'discord',at:0},
    'copyright.enable':{value:false,at:now-12}},now),{theme:{mode:'dark'},copyright:{enable:false}});
});

test('footer links allow ordinary web and local paths',()=>{
  assert.equal(footerLink('/company'),'/company');
  assert.equal(footerLink('https://example.com/company'),'https://example.com/company');
  for(const input of ['','//other.invalid','data:text/plain,invalid','https://name:password@example.invalid'])
    assert.equal(footerLink(input),undefined);
});
