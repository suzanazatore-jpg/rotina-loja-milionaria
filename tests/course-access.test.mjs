import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { canOpenCourse, isRegularCourse, loadPlanMentorshipPrograms, mentorshipPrograms } from '../src/lib/courseAccess.js'

const evs = { id: 'evs-course', is_published: true, is_mentorship: true, mentorship_type: 'evs' }
const cvm = { id: 'cvm-course', is_published: true, is_mentorship: true, mentorship_type: 'cvm' }
const mapa = { id: 'mapa-course', is_published: true, is_mentorship: false }

function database({ enrollments = [], plans = [] } = {}) {
  const client = createClient('https://test.supabase.co', 'test-key', {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      async fetch(input) {
        const { pathname, searchParams } = new URL(input)
        let rows
        if (pathname.endsWith('/enrollments')) {
          const expiration = searchParams.get('or').match(/^\(expires_at\.is\.null,expires_at\.gt\.(.+)\)$/)[1]
          rows = enrollments.filter(row => searchParams.get('profile_id') === `eq.${row.profile_id}`
            && searchParams.get('course_id') === `eq.${row.course_id}`
            && searchParams.get('status') === `eq.${row.status}`
            && (!row.expires_at || row.expires_at > expiration))
        } else if (pathname.endsWith('/profile_plans')) {
          rows = plans.filter(row => searchParams.get('profile_id') === `eq.${row.profile_id}`)
        } else if (pathname.endsWith('/plan_mentorships')) {
          const planIds = searchParams.get('plan_id').slice(4, -1).split(',')
          const type = searchParams.get('mentorship_type')
          rows = plans.filter(row => planIds.includes(row.plan_id) && (!type || type === `eq.${row.mentorship_type}`))
        } else {
          assert.fail(`Unexpected table: ${pathname}`)
        }
        return Response.json(rows)
      },
    },
  })
  return client
}

test('an active individual EVS enrollment opens the course and appears alongside plan mentorships', async () => {
  const supabase = database({
    enrollments: [{ id: 'grant', profile_id: 'student', course_id: evs.id, status: 'active', expires_at: '2099-03-16T23:59:59.000Z' }],
    plans: [{ profile_id: 'student', plan_id: 'annual', mentorship_type: 'cvm' }],
  })
  const planPrograms = await loadPlanMentorshipPrograms(supabase, {
    profile: { status: 'active', mentoria_aplicada: true },
    planIds: ['annual'],
    legacyProfile: { tipo_acesso: 'rotina' },
  })
  assert.deepEqual(planPrograms, ['cvm'])
  assert.deepEqual(mentorshipPrograms(planPrograms, [evs, cvm, mapa]), ['cvm', 'evs'])
  assert.equal(await canOpenCourse(supabase, 'student', evs), true)
  assert.equal(await canOpenCourse(supabase, 'student', cvm), true)
})

test('expired, revoked and other profiles’ enrollments do not grant mentorship access', async () => {
  const supabase = database({ enrollments: [
    { id: 'expired', profile_id: 'student', course_id: evs.id, status: 'active', expires_at: '2000-01-01T00:00:00.000Z' },
    { id: 'revoked', profile_id: 'student', course_id: evs.id, status: 'revoked', expires_at: null },
    { id: 'other', profile_id: 'other-student', course_id: evs.id, status: 'active', expires_at: null },
  ] })
  assert.equal(await canOpenCourse(supabase, 'student', evs), false)
  assert.deepEqual(mentorshipPrograms([], [{ ...evs, is_published: false }]), [])
})

test('a published individual course is shown in Meus Cursos and opens with a current enrollment', async () => {
  const supabase = database({ enrollments: [
    { id: 'grant', profile_id: 'student', course_id: mapa.id, status: 'active', expires_at: null },
  ] })
  assert.deepEqual([mapa, evs, { ...mapa, protocol_enabled: true }, { ...mapa, is_published: false }].filter(isRegularCourse), [mapa])
  assert.equal(await canOpenCourse(supabase, 'student', mapa), true)
})
