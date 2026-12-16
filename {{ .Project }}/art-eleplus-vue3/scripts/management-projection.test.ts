import assert from 'node:assert/strict'
import test from 'node:test'
import { managementListFields } from '../src/views/system/components/management-projection'
import { countMembers, permissionSummaries, previewMembers } from '../src/utils/admin/model'

const fields = (options: Partial<Parameters<typeof managementListFields>[0]>) =>
  managementListFields({
    resource: 'role',
    view: 'cards',
    columns: [],
    visible: [],
    canAssignPermissions: true,
    canDelete: true,
    canDeleteSelected: true,
    ...options
  }).split(',')

test('action matrices retain authorization config and derive business cells without raw rules', () => {
  assert.deepEqual(
    fields({ resource: 'action', view: 'matrix', visible: ['resource', 'menu', 'button'] }),
    ['id', 'name', 'word', 'config', 'manageable']
  )
  assert.deepEqual(
    fields({
      resource: 'action',
      view: 'table',
      columns: [{ key: 'code' }, { key: 'group' }, { key: 'resource' }],
      visible: ['code']
    }),
    ['id', 'name', 'word', 'config', 'manageable', 'code']
  )
})

test('user tables request only visible columns alongside the identification and status base', () => {
  assert.deepEqual(
    fields({
      resource: 'user',
      view: 'table',
      columns: [{ key: 'role', format: 'role' }, { key: 'action_codes' }, { key: 'login_count' }],
      visible: ['role', 'login_count']
    }),
    ['id', 'username', 'code', 'status', 'metadata', 'manageable', 'role_summary', 'login_count']
  )
  assert.ok(
    fields({
      resource: 'user',
      view: 'table',
      columns: [{ key: 'action_codes' }],
      visible: ['action_codes']
    }).includes('action_codes')
  )
})

test('role and group cards use lightweight summaries and bounded member previews', () => {
  assert.deepEqual(fields({}), [
    'id',
    'name',
    'word',
    'manageable',
    'action_summaries',
    'created_at',
    'updated_at'
  ])
  const group = fields({ resource: 'user-group' })
  assert.deepEqual(group, [
    'id',
    'name',
    'word',
    'manageable',
    'action_summaries',
    'member_count',
    'member_preview',
    'created_at',
    'updated_at'
  ])
  assert.ok(!group.includes('actions') && !group.includes('users'))
  assert.deepEqual(
    fields({
      resource: 'user-group',
      view: 'table',
      columns: [{ key: 'users', format: 'users' }, { key: 'action_codes' }],
      visible: ['users']
    }),
    ['id', 'name', 'word', 'manageable', 'member_count', 'member_preview']
  )
})

test('delete controls do not fetch private associations outside the visible list columns', () => {
  const selected = fields({
    resource: 'role',
    view: 'table',
    columns: [{ key: 'word' }],
    visible: ['word'],
    canAssignPermissions: false,
    canDelete: true,
    canDeleteSelected: true
  })
  assert.deepEqual(selected, ['id', 'name', 'word', 'manageable'])
})

test('dictionary cards keep their values while hidden table values are not fetched', () => {
  assert.deepEqual(fields({ resource: 'dictionary' }), [
    'id',
    'name',
    'key',
    'enabled',
    'description',
    'value',
    'created_at',
    'updated_at'
  ])
  assert.deepEqual(
    fields({
      resource: 'dictionary',
      view: 'table',
      columns: [{ key: 'enabled' }, { key: 'value' }],
      visible: ['enabled']
    }),
    ['id', 'name', 'key', 'enabled']
  )
})

test('summary projections honor explicit empty arrays and never require full action mappings', () => {
  const summaries = [
    { code: 'A', name: 'Read', group: 'People' },
    { code: 'B', name: 'Write', group: 'People' }
  ]
  assert.equal(permissionSummaries({ id: 1, action_summaries: summaries }).length, 2)
  assert.deepEqual(permissionSummaries({ id: 1, action_summaries: [], actions: summaries }), [])
  assert.deepEqual(permissionSummaries({ id: 1, actions: summaries }), summaries)
  assert.deepEqual(permissionSummaries({ id: 1 }), [])
  assert.equal(countMembers({ id: 1, member_count: 0, users: [{ id: 2 }] }), 0)
  assert.deepEqual(previewMembers({ id: 1, member_preview: [], users: [{ id: 2 }] }), [])
})
