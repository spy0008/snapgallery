
import { createMiddleware } from 'hono/factory'
import { createUserSupabase } from '../lib/supabase'
import type { AppEnv } from '../types/env'

export const authMiddleware = createMiddleware<AppEnv>(
  async (c, next) => {
    const authorization = c.req.header('Authorization')

    if (!authorization?.startsWith('Bearer ')) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication token is required',
        },
      }, 401)
    }

    const accessToken = authorization.slice(7).trim()

    if (!accessToken) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid authentication token',
        },
      }, 401)
    }

    try {
      const supabase = createUserSupabase(c.env, accessToken)

      const { data, error } = await supabase.auth.getUser(accessToken)

      if (error || !data.user) {
        return c.json({
          success: false,
          error: {
            code: 'INVALID_TOKEN',
            message: 'Your session is invalid or expired',
          },
        }, 401)
      }

      c.set('userId', data.user.id)
      c.set('accessToken', accessToken)
      c.set('user', data.user)

      await next()
    } catch (error) {
      console.error('Authentication verification failed:', error)

      return c.json({
        success: false,
        error: {
          code: 'AUTHENTICATION_ERROR',
          message: 'Unable to verify your session',
        },
      }, 401)
    }
  }
)
