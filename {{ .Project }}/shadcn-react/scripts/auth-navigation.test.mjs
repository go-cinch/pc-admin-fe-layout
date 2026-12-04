import { emailRetryDeadline } from '../src/features/auth/email-cooldown.ts';
import assert from "node:assert/strict";
import {test} from "node:test";
import {canVisit, destination, requiredStep, resolveRequirements} from "../src/features/auth/navigation.ts";

const grants = {menus: ["/system/role", "/system/user"], navigation: [{children: [{menu_path: "/system/user"}]}]};
test("landing uses authorized tree order and falls back to profile", () => {
  assert.equal(destination(grants), "/system/user");
  assert.equal(destination({menus:[]}), "/profile");
  assert.equal(canVisit(grants, "/dashboard/overview"), false);
});
test("authorized local deep links preserve search and hash", () => {
  assert.equal(destination(grants, "/profile?from=login#security"), "/profile?from=login#security");
  for (const other of ["/system/developer","//elsewhere.org","/\\elsewhere.org","/auth/login"]) {
    assert.equal(destination(grants, other), "/system/user");
  }
});
const clear = {totp_enrollment_required: false, password_reset_required: false, email_binding_required: false};
test("requirements are processed in service order and fail closed on incomplete status", () => {
  assert.equal(requiredStep({...clear,totp_enrollment_required:true,password_reset_required:true}),"totp");
  assert.equal(requiredStep({...clear,password_reset_required:true,email_binding_required:true}),"password");
  assert.equal(requiredStep({...clear,email_binding_required:true}),"email");
  assert.throws(() => requiredStep({}));
});
test("only hidden optional gates are acknowledged, re-reading after each write", async () => {
  const status = [{...clear, totp_enrollment_required:true,totp_skip_allowed:true,totp_onboarding_hidden:true},
    {...clear, password_reset_required:true,password_reset_skip_allowed:true,password_reset_onboarding_hidden:true},
    {...clear, email_binding_required:true}];
  const skipped = [];
  const last = await resolveRequirements(async () => status.shift(), async step => skipped.push(step));
  assert.deepEqual(skipped, ["totp", "password"]);
  assert.equal(requiredStep(last),"email");
  const mandatory = {...clear,totp_enrollment_required:true,totp_onboarding_hidden:true};
  assert.equal(await resolveRequirements(async () => mandatory, assert.fail), mandatory);
});
test("a repeated unchanged hidden gate fails without a second mutation", async () => {
  let writes = 0;
  await assert.rejects(resolveRequirements(async () => ({...clear,totp_enrollment_required:true,totp_skip_allowed:true,totp_onboarding_hidden:true}), async () => { writes++; }));
  assert.equal(writes, 1);
});

test("optional email requires a visible gate, an unbound mailbox and an explicit grant", async () => {
  const {offerEmailBinding} = await import('../src/features/auth/navigation.ts');
  const permission = {profile_actions:['bind_email']};
  assert.equal(offerEmailBinding({permission}, {}, true), true);
  assert.equal(offerEmailBinding({permission}, {}, false), false);
  assert.equal(offerEmailBinding({permission}, {email_onboarding_hidden:true}, true), false);
  assert.equal(offerEmailBinding({permission:{}}, {}, true), false);
  assert.equal(offerEmailBinding({permission,email:'bound@example.test'}, {}, true), false);
  assert.equal(offerEmailBinding({permission,metadata:{email_binding_skipped:true}}, {}, true), false);
});

test("an account return is consumed once and another user cannot inherit its query", async () => {
  const {accountDestination, rememberReturn} = await import('../src/features/auth/navigation.ts');
  const data = new Map();
  const store = {getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
  const grants = {menus:['/system/user']};
  rememberReturn(store, 1, '/system/user?q=private#item');
  assert.equal(accountDestination(grants, 2, store, '/system/user?q=private#item'), '/system/user');
  rememberReturn(store, 1, '/system/user?q=private#item');
  assert.equal(accountDestination(grants, 1, store), '/system/user?q=private#item');
  assert.equal(accountDestination(grants, 1, store), '/system/user');
});

test('legacy nested return paths preserve authorized query and hash',()=>{
  const path='/system/user?name=old%2Fnew#details';
  assert.equal(destination(grants,'/auth/login?redirect='+encodeURIComponent(path)),path);
  assert.equal(destination(grants,encodeURIComponent(path)),path);
  assert.equal(destination(grants,'/auth/login?redirect=/profile&redirect=/system/user'),'/system/user');
});

test('an explicit later login URL is evaluated against current grants', async () => {
  const {accountDestination,rememberReturn}=await import('../src/features/auth/navigation.ts');
  const entries=new Map();
  const store={getItem:key=>entries.get(key),setItem:(key,value)=>entries.set(key,value),removeItem:key=>entries.delete(key)};
  rememberReturn(store,5,'/profile?private=filter');
  assert.equal(accountDestination({menus:['/dashboard/overview']},5,store,'https://example.invalid/profile'),'/dashboard/overview');
});

test('a recovery email cooldown uses the server interval even when the browser clock differs',()=>{
 assert.equal(emailRetryDeadline({server_time:500,retry_at:3500},20000),23000);
 assert.equal(emailRetryDeadline({server_time:500,retry_at:490},20000),20000);
 assert.equal(emailRetryDeadline({},20000),undefined);
});
