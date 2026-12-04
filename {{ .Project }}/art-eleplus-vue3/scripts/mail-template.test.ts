import assert from 'node:assert/strict'
import test from 'node:test'
import {
  cleanContent,
  emptyContent,
  firstTranslationError,
  parameterNames,
  renderSubject,
  templateIDPattern
} from '../src/views/system/mail-template/content'
test('mail drafts isolate languages and retain only parameters used by that translation', () => {
  const content = emptyContent()
  content['zh-CN'].subject = '{{ name }} {{name}}'
  content['zh-CN'].preview_values = { name: '用户', old: 'obsolete' }
  assert.deepEqual(parameterNames(content['zh-CN'].subject), ['name'])
  assert.equal(renderSubject(content['zh-CN']), '用户 用户')
  assert.deepEqual(cleanContent(content)['zh-CN'].preview_values, { name: '用户' })
  assert.deepEqual(content['en-US'].preview_values, {})
  assert.equal(templateIDPattern.test('order.payment'), true)
})

test('drafts allow unfinished translations and publication identifies the missing field', () => {
  const content = emptyContent()
  assert.equal(firstTranslationError(content, false), undefined)
  assert.deepEqual(firstTranslationError(content, true), {
    locale: 'zh-CN',
    field: 'subject',
    message: 'subjectRequired'
  })
  Object.assign(content['zh-CN'], { subject: '{{ name }}', html: '<p>订单</p>' })
  content['en-US'].subject = 'Order'
  assert.deepEqual(firstTranslationError(content, true), {
    locale: 'en-US',
    field: 'html',
    message: 'htmlRequired'
  })
  content['en-US'].html = '<p>Order</p>'
  assert.equal(firstTranslationError(content, true), undefined)
  content['en-US'].text = 'Hi {{name}} {{ unfinished'
  assert.deepEqual(firstTranslationError(content, false), {
    locale: 'en-US',
    field: 'text',
    message: 'parameterInvalid'
  })
})
