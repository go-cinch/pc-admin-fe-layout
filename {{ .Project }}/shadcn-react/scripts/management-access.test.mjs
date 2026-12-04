import {normalizeFilterDraft} from '../src/features/system/config.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {adminFilterChips, selectedGroupNames} from '../src/features/admin/model.ts';
import {hasManagementControl,groupMemberAccess} from '../src/features/system/management-access.ts';
import {auditListFields,auditDetailFields} from '../src/features/admin/field-selectors.ts';

function actor(resource,buttons){
 const path='/system/'+resource;
 return {scope:'admin',permission:{menus:[path],entries:[{menu_path:path,btns:buttons.map(b=>'admin:btn:system:'+resource+':'+b)}]}};
}
test('the granted page and its own buttons determine delegated management controls',()=>{
 const delegated=actor('action',['create','create-group']);
 assert.equal(hasManagementControl(delegated,'action','create'),true);
 assert.equal(hasManagementControl(delegated,'action','delete'),false);
 assert.equal(hasManagementControl({...delegated,scope:'mobile'},'action','create'),false);
 assert.equal(hasManagementControl(delegated,'role','create'),false);
});
test('group membership additions and removals have independent controls',()=>{
 assert.deepEqual(groupMemberAccess(actor('user-group',['view-members','add-members'])),{view:true,add:true,remove:false});
 assert.deepEqual(groupMemberAccess(null),{view:false,add:false,remove:false});
});
test('login list requests outcome only alongside displayed status and detail projects actor ID',()=>{
 assert.equal(auditListFields('login',['occurred_at','username','status','ip','user_agent']),'id,occurred_at,operation,username,status,ip,user_agent,outcome');
 assert.equal(auditListFields('login',['username']),'id,occurred_at,operation,username');
 assert.ok(auditDetailFields.operation.includes('step_up_verified_at'));
 assert.ok(!auditListFields('operation',['username']).includes('request_params'));
});

test('removing one exact group filter preserves the other selected groups', () => {
  const value = JSON.stringify(['admin:ops', 'admin:reports', 'admin:ops']);
  assert.deepEqual(selectedGroupNames(value), ['admin:ops', 'admin:reports']);
  const chips = adminFilterChips({groups_exact:value}, 'UTC', (_, args) => args.name);
  assert.deepEqual(chips.map(chip => chip.clear), [
    {groups_exact:JSON.stringify(['admin:reports'])},
    {groups_exact:JSON.stringify(['admin:ops'])}
  ]);
  assert.deepEqual(selectedGroupNames('broken'), []);
  assert.deepEqual(selectedGroupNames('{"admin":true}'), []);
});

test('status and date drill-down preserve committed multi-value account filters', () => {
  const draft={username:' user ',code:'a,b,a,',status:'1',created_from:'1234',unused:' '};
  assert.deepEqual(normalizeFilterDraft('user',draft),{username:'user',code:'A,B',status:'1',created_from:'1234'});
  assert.equal(draft.code,'a,b,a,');
});
