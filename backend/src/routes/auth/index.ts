
import { Hono } from 'hono'
import type { AppEnv } from '../../types/env'
import { authMiddleware } from '../../middleware/auth'
import { successResponse } from '../../utils/response'

const auth = new Hono<AppEnv>()

auth.get('/me', authMiddleware, (c) => {
  const user = c.get('user')

  return successResponse(
    c,
    {
      id: user.id,
      email: user.email,
      emailVerified: Boolean(user.email_confirmed_at),
      createdAt: user.created_at,
    },
    'Authenticated user retrieved successfully'
  )
})

export default auth
