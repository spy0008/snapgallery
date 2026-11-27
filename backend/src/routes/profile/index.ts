import { Hono } from 'hono'
import { z } from 'zod'
import type { AppEnv } from '../../types/env'
import { authMiddleware } from '../../middleware/auth'
import { createUserSupabase } from '../../lib/supabase'
import { successResponse, errorResponse } from '../../utils/response'

const profile = new Hono<AppEnv>()

profile.use('*', authMiddleware)

// GET /api/profile
profile.get('/', async (c) => {
  const supabase = createUserSupabase(
    c.env,
    c.get('accessToken')
  )

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_url, created_at, updated_at')
    .eq('id', c.get('userId'))
    .single()

  if (error || !data) {
    return errorResponse(
      c,
      'PROFILE_NOT_FOUND',
      'Photographer profile not found',
      404
    )
  }

  return successResponse(c, data, 'Profile retrieved successfully')
})

// PATCH /api/profile
const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(100).optional(),
  avatar_url: z.string().url().nullable().optional(),
}).strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'At least one field is required' }
)

profile.patch('/', async (c) => {
  const body = await c.req.json().catch(() => null)
  const validation = updateProfileSchema.safeParse(body)

  if (!validation.success) {
    return errorResponse(
      c,
      'VALIDATION_ERROR',
      'Please provide valid profile details',
      422
    )
  }

  const supabase = createUserSupabase(
    c.env,
    c.get('accessToken')
  )

  const { data, error } = await supabase
    .from('profiles')
    .update({
      ...validation.data,
      updated_at: new Date().toISOString(),
    })
    .eq('id', c.get('userId'))
    .select('id, full_name, avatar_url, created_at, updated_at')
    .single()

  if (error || !data) {
    console.error('Profile update failed:', error)

    return errorResponse(
      c,
      'PROFILE_UPDATE_FAILED',
      'Unable to update profile',
      400
    )
  }

  return successResponse(c, data, 'Profile updated successfully')
})

export default profile