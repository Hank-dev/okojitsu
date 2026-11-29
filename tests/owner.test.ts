import test from 'node:test'
import assert from 'node:assert/strict'
import { canManageAdministrators, configureOwner, isOwnerEmail } from '../src/server/owner.ts'

const admin = { id: 'a', name: 'A', email: ' Owner@Example.test ', role: 'admin' as const, status: 'active' as const }

test('owner comes from OWNER_EMAIL, normalized', () => {
  configureOwner({ OWNER_EMAIL: ' OWNER@example.TEST ' })
  assert.equal(isOwnerEmail('owner@example.test'), true)
  assert.equal(canManageAdministrators(admin), true)
  assert.equal(canManageAdministrators({ ...admin, status: 'disabled' }), false)
  assert.equal(canManageAdministrators({ ...admin, role: 'coach' }), false)
})

test('unset OWNER_EMAIL means nobody is owner', () => {
  configureOwner({})
  assert.equal(isOwnerEmail(''), false)
  assert.equal(isOwnerEmail('owner@example.test'), false)
  assert.equal(canManageAdministrators(admin), false)
})
